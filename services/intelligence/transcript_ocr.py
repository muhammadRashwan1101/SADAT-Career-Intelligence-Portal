"""
Transcript extraction (English + Arabic Sadat grade transcripts).

Why this differs from certificates: on a phone photo the transcript is ~70 tiny
table cells per page. Tesseract found only 3 of ~70 letter grades on the sample, so
a vision model (or PaddleOCR / Azure / Google Document AI) reads the table, and the
real accuracy comes from the arithmetic checks in validate_transcript(): the document
carries its own checksums (points/credits = GPA), so wrong cells are caught.

Column meaning in the Arabic sample (right -> left): course name | mark (د) |
letter grade (ت) | quality points (ط) | credit hours (س.م).
"""
import base64
import json
import os
import re

import certificate_ocr as co

SCHEMA_HINT = """{
 "student": {"name": str, "specialization": str|null, "graduation": str|null,
             "cumulative_gpa": float|null, "overall_grade": str|null},
 "years": [{"label": str,                      // e.g. "Year 1 (Semesters 1-2)"
            "sections": [{"type": "required"|"elective",
                          "courses": [{"name": str, "credits": int, "points": float,
                                       "letter": str, "mark": int}]}],
            "total": {"credits": int|null, "points": float|null,
                      "letter": str|null, "mark": int|null, "gpa": float|null}}],
 "stage_gpas": [{"label": str, "gpa": float}],
 "overall": {"credits": int|null, "points": float|null, "gpa": float|null}
}"""


def extract_with_llm(image_bytes, doc_type):
    import anthropic
    client = anthropic.Anthropic()                     # reads ANTHROPIC_API_KEY
    lang = "Arabic" if doc_type.startswith("arabic") else "English"
    msg = client.messages.create(
        model=os.getenv("LLM_MODEL", "claude-sonnet-5-5"),
        max_tokens=8000,
        messages=[{"role": "user", "content": [
            {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg",
                                         "data": base64.b64encode(image_bytes).decode()}},
            {"type": "text", "text": (
                f"This is a photographed {lang} university grade transcript (the photo may be "
                "rotated). Extract EVERY course row from every year block, keeping the printed "
                "values exactly. Convert Arabic digits to 0-9 and decimal commas to dots. "
                "Return ONLY JSON matching this schema, with null where unreadable. "
                "Never guess or compute a value that is not printed:\n" + SCHEMA_HINT)}]}])
    return json.loads(re.sub(r"```json|```", "", msg.content[0].text).strip())


def validate_transcript(t, tol=0.01):
    """Self-consistency checks. Returns a list of issue strings."""
    issues, ratios = [], {}                            # letter -> [points/credits]
    for y in t.get("years", []):
        sc = sp = 0
        for sec in y.get("sections", []):
            for c in sec.get("courses", []):
                try:
                    cr, pt, lt, mk = c["credits"], c["points"], c["letter"], c["mark"]
                    sc += cr
                    sp += pt
                    ratios.setdefault(lt, []).append((round(pt / cr, 2), c["name"]))
                    if not 0 <= mk <= 100:
                        issues.append(f"mark_out_of_range:{c['name']}")
                except (KeyError, TypeError, ZeroDivisionError):
                    issues.append(f"bad_row:{c.get('name')}")
        tot = y.get("total") or {}
        if tot.get("credits") is not None and tot["credits"] != sc:
            issues.append(f"credits_mismatch:{y['label']} (rows={sc}, printed={tot['credits']})")
        if tot.get("points") is not None and abs(tot["points"] - sp) > 0.15:
            issues.append(f"points_mismatch:{y['label']} (rows={sp:.1f}, printed={tot['points']})")
        if tot.get("gpa") is not None and tot.get("credits"):
            if abs(tot["points"] / tot["credits"] - tot["gpa"]) > tol:
                issues.append(f"gpa_mismatch:{y['label']}")
    # Same letter must always carry the same grade-point value, whatever scale Sadat uses.
    for lt, vals in ratios.items():
        common = max({v for v, _ in vals}, key=[v for v, _ in vals].count)
        for v, name in vals:
            if abs(v - common) > 0.06:
                issues.append(f"letter_points_inconsistent:{name} ({lt}={v}, expected {common})")
    ov = t.get("overall") or {}
    if ov.get("credits") and ov.get("points") and ov.get("gpa"):
        if abs(ov["points"] / ov["credits"] - ov["gpa"]) > tol:
            issues.append("overall_gpa_mismatch")
    return issues


def process_transcript(image_bytes, doc_type, fallback_ocr=True):
    lang = co.LANGS.get(doc_type, "ara+eng") if doc_type in co.LANGS else (
        "ara+eng" if doc_type.startswith("arabic") else "eng")
    is_pdf = image_bytes.lstrip().startswith(b"%PDF")
    llm_image_bytes = image_bytes
    pdf_text = ""
    pdf_source = "pdf_text"

    if is_pdf:
        pdf_text, pdf_source, first_img = co.extract_text_from_pdf(image_bytes, lang)
        llm_image_bytes = first_img

    if llm_image_bytes:
        try:
            data, source = extract_with_llm(llm_image_bytes, doc_type), "llm"
            issues = validate_transcript(data)
            return {"doc_type": doc_type, "source": source, "data": data,
                    "needs_review": bool(issues), "issues": issues}
        except Exception as e:                             # no key / network / bad JSON
            if not fallback_ocr:
                raise
            text = pdf_text if is_pdf else co.ocr_text(co.preprocess(image_bytes, lang), lang)
            return {"doc_type": doc_type, "source": pdf_source if is_pdf else "tesseract_header_only", "data": None,
                    "needs_review": True, "issues": [f"llm_unavailable:{e}"], "raw_text": text}

    return {"doc_type": doc_type, "source": pdf_source, "data": None,
            "needs_review": True,
            "issues": ["pdf_extracted_raw_text_review_required"] if pdf_text else ["pdf_no_extractable_text_or_images"],
            "raw_text": pdf_text}
