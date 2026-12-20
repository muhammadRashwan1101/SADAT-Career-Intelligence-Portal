/**
 * Python Intelligence Service Bridge
 * Dispatches RPC calls to the internal Python execution layer on http://127.0.0.1:8000
 * with graceful in-process CLI fallback if the HTTP daemon is starting.
 */

const { execFileSync } = require('node:child_process');
const path = require('node:path');
const config = require('./config');

const PYTHON_SERVICE_URL = config.PYTHON_SERVICE_URL;

async function checkHealth() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/health`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    // Return offline status
  }
  return { status: 'offline', message: 'Python service not reachable on ' + PYTHON_SERVICE_URL };
}

async function evaluateStudent(payload) {
  const enrichedPayload = { ...payload };
  if (!enrichedPayload.custom_grades && enrichedPayload.student_id) {
    // Supply SQLite grades for SSO/external students not present in the CSV cohort
    if (!/^SAD2026\d{4}$/.test(String(enrichedPayload.student_id))) {
      const db = require('./db');
      const rows = db
        .prepare('SELECT course_id as Course_ID, mark as M_Mark FROM student_grades WHERE student_id = ?')
        .all(enrichedPayload.student_id);
      if (rows.length > 0) {
        enrichedPayload.custom_grades = rows;
      }
    }
  }

  // 1. Try internal HTTP RPC service
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/evaluate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Token': config.INTERNAL_API_SECRET
      },
      body: JSON.stringify(enrichedPayload),
      signal: AbortSignal.timeout(6000)
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (httpErr) {
    // Fall back to direct CLI execution via Orange Python
  }

  // 2. Direct Python CLI execution fallback
  try {
    const script = `
import sys, json
import numpy as np
sys.path.insert(0, r"${path.join(config.ROOT_DIR, 'services', 'intelligence')}")
from matcher import evaluate_student

def default_json(o):
    if isinstance(o, (np.bool_, bool)):
        return bool(o)
    if isinstance(o, (np.integer, int)):
        return int(o)
    if isinstance(o, (np.floating, float)):
        return float(o)
    return str(o)

payload = json.loads(sys.stdin.read())
res = evaluate_student(
    student_id=payload.get("student_id"),
    custom_grades=payload.get("custom_grades"),
    experience=payload.get("experience"),
    test_scores=payload.get("test_scores"),
    certificates=payload.get("certificates")
)
print(json.dumps(res, default=default_json, ensure_ascii=False))
`;
    const output = execFileSync(
      config.PYTHON_EXECUTABLE,
      ['-c', script],
      {
        input: JSON.stringify(enrichedPayload),
        encoding: 'utf-8',
        maxBuffer: 20 * 1024 * 1024
      }
    );
    return JSON.parse(output.trim());
  } catch (cliErr) {
    console.error('[PythonBridge Error]:', cliErr.message);
    throw new Error('Failed to execute matching intelligence: ' + cliErr.message);
  }
}

async function getMissingSkills() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/missing-skills`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) return await res.json();
  } catch (_) {}

  // Fallback
  const script = `
import sys, json
sys.path.insert(0, r"${path.join(config.ROOT_DIR, 'services', 'intelligence')}")
from engine import MISSING_SKILLS_14
print(json.dumps(MISSING_SKILLS_14, ensure_ascii=False))
`;
  const output = execFileSync(config.PYTHON_EXECUTABLE, ['-c', script], { encoding: 'utf-8' });
  return JSON.parse(output.trim());
}

async function getCertificates() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/certificates`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) return await res.json();
  } catch (_) {}

  const script = `
import sys, json
sys.path.insert(0, r"${path.join(config.ROOT_DIR, 'services', 'intelligence')}")
from engine import CERTIFICATES
certs = [{"name": c[0], "provider": c[1], "skills": c[3]} for c in CERTIFICATES]
print(json.dumps(certs, ensure_ascii=False))
`;
  const output = execFileSync(config.PYTHON_EXECUTABLE, ['-c', script], { encoding: 'utf-8' });
  return JSON.parse(output.trim());
}

module.exports = {
  checkHealth,
  evaluateStudent,
  getMissingSkills,
  getCertificates,
  getCvFormSpec,
  buildCv,
  suggestCvSkills,
  getOcrStatus,
  extractDocumentOcr
};

async function getCvFormSpec() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/cv/spec`, { signal: AbortSignal.timeout(2500) });
    if (res.ok) return await res.json();
  } catch (_) {}

  const script = `
import sys, json
sys.path.insert(0, r"${path.join(config.ROOT_DIR, 'services', 'intelligence')}")
import cv_builder
print(json.dumps({
  "form_spec": cv_builder.FORM_SPEC,
  "templates": cv_builder.TEMPLATES,
  "template_names": cv_builder.TEMPLATE_NAMES,
  "layouts": cv_builder.LAYOUTS,
  "cefr": cv_builder.CEFR,
  "section_titles": cv_builder.SECTION_TITLES,
  "default_order": cv_builder.DEFAULT_ORDER
}, ensure_ascii=False))
`;
  const output = execFileSync(config.PYTHON_EXECUTABLE, ['-c', script], { encoding: 'utf-8' });
  return JSON.parse(output.trim());
}

async function buildCv(payload) {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/cv/build`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': config.INTERNAL_API_SECRET },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || 'CV build failed');
      err.statusCode = res.status;
      err.problems = data.problems;
      throw err;
    }
    return data;
  } catch (httpErr) {
    if (httpErr.statusCode === 422) throw httpErr;
  }

  const script = `
import sys, json
sys.path.insert(0, r"${path.join(config.ROOT_DIR, 'services', 'intelligence')}")
import cv_builder
payload = json.loads(sys.stdin.read())
try:
  res = cv_builder.build_cv(
    payload.get("cv") or {},
    out_dir=payload.get("out_dir") or "cv_out",
    job_skills=payload.get("job_skills"),
    formats=tuple(payload.get("formats") or ("pdf", "docx")),
    template=payload.get("template")
  )
  print(json.dumps({"ok": True, "result": res}, ensure_ascii=False))
except cv_builder.CVValidationError as ve:
  print(json.dumps({"ok": False, "status": 422, "error": "CV validation failed", "problems": ve.problems}, ensure_ascii=False))
`;
  const output = execFileSync(config.PYTHON_EXECUTABLE, ['-c', script], {
    input: JSON.stringify(payload),
    encoding: 'utf-8',
    maxBuffer: 20 * 1024 * 1024
  });
  const parsed = JSON.parse(output.trim());
  if (!parsed.ok) {
    const err = new Error(parsed.error || 'CV validation failed');
    err.statusCode = parsed.status || 422;
    err.problems = parsed.problems;
    throw err;
  }
  return parsed.result;
}

async function suggestCvSkills(job, minLevel = 50) {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/cv/suggest-skills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': config.INTERNAL_API_SECRET },
      body: JSON.stringify({ job, min_level: minLevel }),
      signal: AbortSignal.timeout(3000)
    });
    if (res.ok) return await res.json();
  } catch (_) {}

  const sk = job?.skills || [];
  const matched = sk.filter(s => (s.level_pct || 0) >= minLevel).sort((a, b) => (b.level_pct || 0) - (a.level_pct || 0)).map(s => s.skill);
  const gaps = sk.filter(s => (s.level_pct || 0) < minLevel).map(s => s.skill);
  return { matched, gaps };
}

async function getOcrStatus() {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/ocr/status`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) return await res.json();
  } catch (_) {}
  return {
    tesseract_available: false,
    llm_configured: Boolean(process.env.ANTHROPIC_API_KEY),
    supported_categories: ['english_certificate', 'arabic_certificate', 'arabic_transcript', 'english_transcript']
  };
}

async function extractDocumentOcr(payload) {
  try {
    const res = await fetch(`${PYTHON_SERVICE_URL}/internal/ocr/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': config.INTERNAL_API_SECRET },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(30000)
    });
    if (res.ok) return await res.json();
  } catch (_) {}

  return {
    doc_type: payload.doc_type,
    source: 'manual_review_fallback',
    fields: {},
    data: null,
    needs_review: true,
    issues: ['ocr_service_offline'],
    raw_text: '',
    ocr_diagnostics: await getOcrStatus()
  };
}
