"""
Certificate OCR starter (English + Arabic Sadat certificates).

Install:
    pip install opencv-python-headless pytesseract numpy fastapi uvicorn python-multipart anthropic
    # plus the Tesseract binary with Arabic data:
    #   Ubuntu: sudo apt install tesseract-ocr tesseract-ocr-ara
    #   Windows: install from UB-Mannheim and tick "Arabic"

Run API:
    uvicorn certificate_ocr:app --reload
    POST /extract  (form: doc_type=english_certificate | arabic_certificate, file=image)
"""
import base64
import json
import os
import re
from datetime import datetime

import os
import shutil
import cv2
import numpy as np
import pytesseract

def _configure_tesseract_cmd():
    tess = shutil.which("tesseract")
    if not tess:
        for candidate in (
            r"C:\Program Files\Tesseract-OCR\tesseract.exe",
            r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
            os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Programs\Tesseract-OCR\tesseract.exe"),
        ):
            if candidate and os.path.exists(candidate):
                tess = candidate
                break
    if tess:
        pytesseract.pytesseract.tesseract_cmd = tess
    return tess

TESSERACT_CMD = _configure_tesseract_cmd()

# --------------------------------------------------------------------------
# 1. Preprocessing
# --------------------------------------------------------------------------
AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")


def decode(image_bytes: bytes) -> np.ndarray:
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Could not decode image")
    return img


def _score(img, lang):
    """Rotation score = total confidence of reasonably long words."""
    small = img if max(img.shape[:2]) <= 1400 else cv2.resize(
        img, None, fx=1400 / max(img.shape[:2]), fy=1400 / max(img.shape[:2]))
    d = pytesseract.image_to_data(small, lang=lang, config="--psm 6",
                                  output_type=pytesseract.Output.DICT)
    return sum(float(c) for c, t in zip(d["conf"], d["text"])
               if float(c) > 60 and len(t.strip()) >= 3)


def auto_rotate(img, lang):
    """Try 0/90/180/270 and keep the orientation Tesseract reads best."""
    rots = {0: img,
            90: cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE),
            180: cv2.rotate(img, cv2.ROTATE_180),
            270: cv2.rotate(img, cv2.ROTATE_90_COUNTERCLOCKWISE)}
    best = max(rots, key=lambda a: _score(rots[a], lang))
    return rots[best]


def crop_page(img):
    """Find the paper outline and warp it flat. Falls back to the original."""
    h, w = img.shape[:2]
    scale = 800 / max(h, w)
    small = cv2.resize(img, None, fx=scale, fy=scale)
    gray = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), (5, 5), 0)
    edges = cv2.dilate(cv2.Canny(gray, 50, 150), np.ones((3, 3), np.uint8))
    cnts, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:5]:
        approx = cv2.approxPolyDP(c, 0.02 * cv2.arcLength(c, True), True)
        if len(approx) == 4 and cv2.contourArea(approx) > 0.3 * small.shape[0] * small.shape[1]:
            pts = (approx.reshape(4, 2) / scale).astype("float32")
            s, d = pts.sum(1), np.diff(pts, axis=1).ravel()
            tl, br = pts[np.argmin(s)], pts[np.argmax(s)]
            tr, bl = pts[np.argmin(d)], pts[np.argmax(d)]
            W = int(max(np.linalg.norm(br - bl), np.linalg.norm(tr - tl)))
            H = int(max(np.linalg.norm(tr - br), np.linalg.norm(tl - bl)))
            M = cv2.getPerspectiveTransform(np.array([tl, tr, br, bl], "float32"),
                                            np.array([[0, 0], [W, 0], [W, H], [0, H]], "float32"))
            return cv2.warpPerspective(img, M, (W, H))
    return img


def remove_colored_ink(img):
    """Printed text is black (low saturation). Stamps, signatures, gold border are
    coloured, so paint high-saturation pixels white."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    mask = (hsv[..., 1] > 70) & (hsv[..., 2] > 60)
    out = img.copy()
    out[mask] = (255, 255, 255)
    return out


def enhance(img):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if max(gray.shape) < 2000:                       # upscale small photos
        gray = cv2.resize(gray, None, fx=1.5, fy=1.5, interpolation=cv2.INTER_CUBIC)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)
    return cv2.fastNlMeansDenoising(gray, None, 10)


def preprocess(image_bytes, lang):
    img = decode(image_bytes)
    img = auto_rotate(img, lang)
    img = crop_page(img)
    img = remove_colored_ink(img)
    return enhance(img)


# --------------------------------------------------------------------------
# 2. OCR
# --------------------------------------------------------------------------
LANGS = {"english_certificate": "eng", "arabic_certificate": "ara+eng"}


def ocr_text(img, lang):
    text = pytesseract.image_to_string(img, lang=lang, config="--oem 1 --psm 6")
    text = text.translate(AR_DIGITS)                  # normalise digits early
    return re.sub(r"(\d)[,٫](\d)", r"\1.\2", text)     # decimal comma -> dot


# --------------------------------------------------------------------------
# 3. Field extraction (regex anchored on labels)
# --------------------------------------------------------------------------
BIDI = re.compile(r"[\u200e\u200f\u202a-\u202e\u2066-\u2069]")


def _find(pattern, text, flags=re.I):
    m = re.search(pattern, text, flags)
    if not m:
        return None
    v = next((g for g in m.groups() if g), None)      # works with "a|b" patterns
    if v is None:
        return None
    v = BIDI.sub("", v)
    v = re.split(r"\s{2,}|[|=_~]", v)[0]               # cut trailing OCR junk
    return v.strip(" :.-\n") or None


def extract_english(t):
    return {
        "name": _find(r"certify that\s*(?:Ms|Mr)?\.?:?\s*(.+)", t),
        "birth_date": _find(r"Birth\s*Date\s*:?\s*(\d{1,2}/\d{1,2}/\d{4})", t),
        "birth_place": _find(r"Birth\s*Place\s*:?\s*([A-Za-z ]+?)(?:\s+Nationality|\n|$)", t),
        "nationality": _find(r"Nationality\s*:?\s*([A-Za-z]+)", t),
        "degree": _find(r"awarded an?\s*(.+?)\s+in\s+(.+)", t),
        "faculty_program": _find(r"awarded an?\s*.+?\s+in\s+(.+)", t),
        "major": _find(r"Major\s*:?\s*(.+)", t),
        "academic_year": _find(r"Academic\s*Year\s*:?\s*(.+)", t),
        "grade": _find(r"Grade\s*:?\s*([A-Za-z ]+)", t),
        "gpa": _find(r"GPA\s*:?\s*(\d\.\d{1,3})", t),
        "ratified_on": _find(r"ratified.*?on\s*:?\s*(\d{1,2}/\d{1,2}/\d{4})", t),
        "issue_date": _find(r"Date\s*of\s*Issue\s*:?\s*(\d{1,2}/\d{1,2}/\d{4})", t),
        "receipt_number": _find(r"Receipt\s*Number\s*:?\s*(\d+)", t),
    }


def extract_arabic(t):
    # Tesseract can put the value before or after the label on RTL lines,
    # so most patterns allow either order. Tune these on your real samples.
    return {
        "name": _find(r"الطالب\s*[:：]?\s*(.+)", t),
        "birth_date": _find(r"(\d{1,4}/\d{1,2}/\d{1,4})\s*مواليد|مواليد\s*[:：]?\s*(\d{1,4}/\d{1,2}/\d{1,4})", t),
        "birth_place": _find(r"جهة\s*الميلاد\s*[:：]?\s*(\S+)", t),
        "gpa": _find(r"(\d\.\d{1,3})\s*المعدل|المعدل\s*التراكمي\s*[:：]?\s*(\d\.\d{1,3})", t),
        "major": _find(r"تخصص\s*[:：]?\s*(.+)", t),
        "academic_year": _find(r"العام\s*الجامعي\s*[:：]?\s*(.+)", t),
        "grade": _find(r"بتقدير\s*عام\s*[:：]?\s*(\S+)", t),
        "serial_number": _find(r"\b(\d{5,7})\b", t),
    }


EXTRACTORS = {"english_certificate": extract_english, "arabic_certificate": extract_arabic}


# --------------------------------------------------------------------------
# 4. Validation -> flags that send a document to human review
# --------------------------------------------------------------------------
def _date_ok(s):
    for fmt in ("%d/%m/%Y", "%Y/%m/%d"):
        try:
            datetime.strptime(s, fmt)
            return True
        except (ValueError, TypeError):
            pass
    return False


REQUIRED = {
    "english_certificate": ("name", "gpa", "major", "grade", "birth_date",
                            "ratified_on", "issue_date", "receipt_number"),
    "arabic_certificate": ("name", "gpa", "major", "grade", "birth_date"),
}


def validate(fields, doc_type="arabic_certificate"):
    issues = []
    for k in REQUIRED[doc_type]:
        if not fields.get(k):
            issues.append(f"missing:{k}")
    try:
        if not 0 <= float(fields["gpa"]) <= 4:
            issues.append("gpa_out_of_range")
    except (TypeError, ValueError):
        pass
    for k in ("birth_date", "ratified_on", "issue_date"):
        if fields.get(k) and not _date_ok(fields[k]):
            issues.append(f"bad_date:{k}")
    # NOTE: don't hard-code GPA->grade ranges. In your samples GPA 3.079 = "Good"
    # and 2.8 = "جيد", so Sadat's scale differs from the usual one. Build the
    # mapping from labelled data, then add a check here.
    return issues


# --------------------------------------------------------------------------
# 5. Optional: vision-LLM extraction as fallback / cross-check
# --------------------------------------------------------------------------
def extract_with_llm(image_bytes, doc_type):
    import anthropic
    client = anthropic.Anthropic()                    # reads ANTHROPIC_API_KEY
    schema = list(EXTRACTORS[doc_type](""))           # reuse the same field names
    msg = client.messages.create(
        model=os.getenv("LLM_MODEL", "claude-sonnet-5-5"),
        max_tokens=1000,
        messages=[{"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                         "data": base64.b64encode(image_bytes).decode()}},
            {"type": "text", "text": f"This is a {doc_type.replace('_', ' ')}. Return ONLY a JSON "
                                     f"object with keys {schema}. Use null if a field is unreadable. "
                                     "Convert Arabic digits to 0-9. Do not guess."}]}])
    return json.loads(re.sub(r"```json|```", "", msg.content[0].text).strip())


# --------------------------------------------------------------------------
# 6. Orchestration
# --------------------------------------------------------------------------
def extract_text_from_pdf(pdf_bytes: bytes, lang: str):
    """Extract embedded text and/or OCR embedded images from a PDF using pypdf."""
    import io
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(pdf_bytes))
    embedded_parts = []
    ocr_parts = []
    first_img_bytes = None

    for page in reader.pages:
        txt = (page.extract_text() or "").strip()
        if txt:
            embedded_parts.append(txt)
        try:
            for img_file in getattr(page, "images", []) or []:
                data = getattr(img_file, "data", None)
                if not data:
                    continue
                if first_img_bytes is None:
                    first_img_bytes = data
                try:
                    img = preprocess(data, lang)
                    img_txt = ocr_text(img, lang).strip()
                    if img_txt:
                        ocr_parts.append(img_txt)
                except Exception:
                    pass
        except Exception:
            pass

    combined = "\n".join(embedded_parts + ocr_parts).strip()
    source = "pdf_text" if embedded_parts else ("pdf_ocr" if ocr_parts else "pdf_empty")
    return combined, source, first_img_bytes


def process(image_bytes, doc_type, use_llm_fallback=False):
    if doc_type not in EXTRACTORS:
        raise ValueError(f"Unsupported doc_type: {doc_type}")
    lang = LANGS[doc_type]
    is_pdf = image_bytes.lstrip().startswith(b"%PDF")
    llm_image_bytes = image_bytes

    if is_pdf:
        text, source, first_img = extract_text_from_pdf(image_bytes, lang)
        llm_image_bytes = first_img
    else:
        img = preprocess(image_bytes, lang)
        text = ocr_text(img, lang)
        source = "ocr"

    fields = EXTRACTORS[doc_type](text)
    issues = validate(fields, doc_type)
    if is_pdf and not text:
        issues.append("pdf_no_extractable_text_or_images")
    if issues and use_llm_fallback and llm_image_bytes:
        try:
            fields, source = extract_with_llm(llm_image_bytes, doc_type), "llm"
            issues = validate(fields, doc_type)
        except Exception as e:                         # keep OCR result if LLM fails
            issues.append(f"llm_failed:{e}")
    return {"doc_type": doc_type, "source": source, "fields": fields,
            "needs_review": bool(issues), "issues": issues, "raw_text": text}


# --------------------------------------------------------------------------
# 7. API for the website
# --------------------------------------------------------------------------
try:
    from fastapi import FastAPI, File, Form, HTTPException, UploadFile
    app = FastAPI()

    @app.post("/extract")
    async def extract(doc_type: str = Form(...), file: UploadFile = File(...),
                      use_llm_fallback: bool = Form(False)):
        try:
            return process(await file.read(), doc_type, use_llm_fallback)
        except ValueError as e:
            raise HTTPException(400, str(e))
except ImportError:
    pass

if __name__ == "__main__":
    import sys
    path, dtype = sys.argv[1], sys.argv[2]
    print(json.dumps(process(open(path, "rb").read(), dtype), ensure_ascii=False, indent=2))
