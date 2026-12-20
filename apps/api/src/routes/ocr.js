/**
 * OCR Certificate & Transcript Reader Routes (/api/v1/ocr)
 * Strictly preserves separation between OCR-extracted data, student-confirmed data,
 * and institutionally verified academic records.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const db = require('../db');
const { getSessionUser } = require('./auth');
const pythonBridge = require('../pythonBridge');

const OCR_DIR = path.join(config.STORAGE_DIR, 'ocr');
if (!fs.existsSync(OCR_DIR)) {
  fs.mkdirSync(OCR_DIR, { recursive: true });
}

const ALLOWED_DOC_TYPES = new Set([
  'english_certificate',
  'arabic_certificate',
  'arabic_transcript',
  'english_transcript',
]);

const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/jpg']);
const MAX_OCR_BYTES = 10 * 1024 * 1024; // 10MB

function safeJsonParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch (_) {
    return fallback;
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function mapScanRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    studentId: row.student_id,
    docType: row.doc_type,
    originalFilename: row.original_filename,
    mimeType: row.mime_type,
    fileSize: row.file_size,
    extractionSource: row.extraction_source,
    rawExtracted: safeJsonParse(row.raw_extracted_json, null),
    correctedData: safeJsonParse(row.corrected_data_json, null),
    issues: safeJsonParse(row.issues_json, []),
    reviewStatus: row.review_status,
    verifiedByInstitution: Boolean(row.verified_by_institution),
    rawText: row.raw_text || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function handleOcrRoutes(req, res, pathStr, method, body) {
  const user = getSessionUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Unauthenticated' });
    return true;
  }

  if (pathStr === '/api/v1/ocr/status' && method === 'GET') {
    const diag = await pythonBridge.getOcrStatus();
    sendJson(res, 200, diag);
    return true;
  }

  if (pathStr === '/api/v1/ocr/scans' && method === 'GET') {
    const rows = db
      .prepare('SELECT * FROM ocr_scans WHERE student_id = ? ORDER BY created_at DESC')
      .all(user.studentId);
    sendJson(res, 200, { scans: rows.map(mapScanRow) });
    return true;
  }

  if (pathStr === '/api/v1/ocr/extract' && method === 'POST') {
    const payload = body || {};
    const docType = String(payload.docType || '').trim();
    const originalFilename = String(payload.filename || 'document.jpg').trim();
    const mimeType = String(payload.mimeType || 'image/jpeg').toLowerCase().trim();
    const fileBase64 = String(payload.fileBase64 || '').trim();
    const useLlmFallback = payload.useLlmFallback !== false;

    if (!ALLOWED_DOC_TYPES.has(docType)) {
      sendJson(res, 400, { error: 'Unsupported document category.' });
      return true;
    }
    if (!ALLOWED_MIMES.has(mimeType)) {
      sendJson(res, 400, { error: 'Unsupported file type. Please upload a JPG, PNG, or WEBP image.' });
      return true;
    }
    if (!fileBase64) {
      sendJson(res, 400, { error: 'Missing uploaded image data.' });
      return true;
    }

    const cleanB64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanB64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_OCR_BYTES) {
      sendJson(res, 400, { error: 'Image size must be between 1 byte and 10 MB.' });
      return true;
    }

    const scanId = crypto.randomUUID();
    const ext = mimeType.includes('png') ? '.png' : mimeType.includes('webp') ? '.webp' : '.jpg';
    const storedPath = path.join(OCR_DIR, `ocr_${user.studentId.replace(/[^a-zA-Z0-9_-]/g, '_')}_${scanId}${ext}`);
    fs.writeFileSync(storedPath, buffer);

    const ocrResult = await pythonBridge.extractDocumentOcr({
      doc_type: docType,
      image_base64: cleanB64,
      use_llm_fallback: useLlmFallback,
    });

    const rawExtracted = docType.includes('transcript') ? ocrResult.data || {} : ocrResult.fields || {};
    const issues = Array.isArray(ocrResult.issues) ? ocrResult.issues : [];
    const reviewStatus = ocrResult.needs_review || issues.length > 0 ? 'needs_review' : 'extracted';

    db.prepare(`
      INSERT INTO ocr_scans
      (id, student_id, doc_type, original_filename, stored_path, mime_type, file_size, extraction_source, raw_extracted_json, corrected_data_json, issues_json, review_status, verified_by_institution, raw_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(
      scanId,
      user.studentId,
      docType,
      originalFilename,
      storedPath,
      mimeType,
      buffer.length,
      ocrResult.source || 'ocr',
      JSON.stringify(rawExtracted),
      JSON.stringify(rawExtracted),
      JSON.stringify(issues),
      reviewStatus,
      ocrResult.raw_text || ''
    );

    db.prepare('INSERT INTO audit_logs (event, student_id, details) VALUES (?, ?, ?)').run(
      'OCR_DOCUMENT_SCANNED',
      user.studentId,
      JSON.stringify({ scanId, docType, source: ocrResult.source, reviewStatus })
    );

    const saved = db.prepare('SELECT * FROM ocr_scans WHERE id = ?').get(scanId);
    sendJson(res, 201, {
      success: true,
      scan: mapScanRow(saved),
      ocrDiagnostics: ocrResult.ocr_diagnostics || null,
    });
    return true;
  }

  const scanMatch = pathStr.match(/^\/api\/v1\/ocr\/scans\/([^/]+)$/);
  if (scanMatch) {
    const scanId = scanMatch[1];
    const row = db.prepare('SELECT * FROM ocr_scans WHERE id = ? AND student_id = ?').get(scanId, user.studentId);
    if (!row) {
      sendJson(res, 404, { error: 'OCR scan record not found' });
      return true;
    }

    if (method === 'PATCH') {
      const payload = body || {};
      const correctedData = payload.correctedData || safeJsonParse(row.corrected_data_json, {});
      const requestedStatus = payload.reviewStatus === 'confirmed' ? 'confirmed' : 'student_corrected';

      db.prepare(`
        UPDATE ocr_scans
        SET corrected_data_json = ?, review_status = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND student_id = ?
      `).run(JSON.stringify(correctedData), requestedStatus, scanId, user.studentId);

      db.prepare('INSERT INTO audit_logs (event, student_id, details) VALUES (?, ?, ?)').run(
        'OCR_SCAN_REVIEWED',
        user.studentId,
        JSON.stringify({ scanId, reviewStatus: requestedStatus })
      );

      const updated = db.prepare('SELECT * FROM ocr_scans WHERE id = ?').get(scanId);
      sendJson(res, 200, { success: true, scan: mapScanRow(updated) });
      return true;
    }

    if (method === 'DELETE') {
      if (row.stored_path && fs.existsSync(row.stored_path)) {
        try {
          fs.unlinkSync(row.stored_path);
        } catch (_) {}
      }
      db.prepare('DELETE FROM ocr_scans WHERE id = ? AND student_id = ?').run(scanId, user.studentId);
      sendJson(res, 200, { success: true });
      return true;
    }
  }

  return false;
}

module.exports = { handleOcrRoutes };
