/**
 * Optional Self-Reported Reflections for Educational Assessments (/api/v1/self-assessments)
 * Supports Mensa IQ Challenge & Sakinorva Cognitive Preferences reflections.
 * Results are strictly optional, marked unverified, and never used for ranking or employability.
 */

const crypto = require('node:crypto');
const db = require('../db');
const { getSessionUser } = require('./auth');

const ALLOWED_TYPES = new Set(['mensa_iq', 'sakinorva_cognitive', 'efset_english']);

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function handleSelfAssessmentRoutes(req, res, pathStr, method, body) {
  const user = getSessionUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Unauthenticated' });
    return true;
  }

  if (pathStr === '/api/v1/self-assessments' && method === 'GET') {
    const rows = db
      .prepare('SELECT id, student_id, assessment_type, self_reported_result, reflection_notes, verified, created_at, updated_at FROM self_assessments WHERE student_id = ? ORDER BY updated_at DESC')
      .all(user.studentId)
      .map((r) => ({
        id: r.id,
        studentId: r.student_id,
        assessmentType: r.assessment_type,
        selfReportedResult: r.self_reported_result,
        reflectionNotes: r.reflection_notes,
        verified: false, // Strictly unverified self-reported reflection
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }));
    sendJson(res, 200, { assessments: rows });
    return true;
  }

  if (pathStr === '/api/v1/self-assessments' && method === 'POST') {
    const p = body || {};
    const assessmentType = String(p.assessmentType || '').trim();
    if (!ALLOWED_TYPES.has(assessmentType)) {
      sendJson(res, 400, { error: 'Invalid assessment type.' });
      return true;
    }

    const id = crypto.randomUUID();
    const selfReportedResult = String(p.selfReportedResult || '').trim().slice(0, 200);
    const reflectionNotes = String(p.reflectionNotes || '').trim().slice(0, 2000);

    db.prepare(`
      INSERT INTO self_assessments (id, student_id, assessment_type, self_reported_result, reflection_notes, verified)
      VALUES (?, ?, ?, ?, ?, 0)
    `).run(id, user.studentId, assessmentType, selfReportedResult, reflectionNotes);

    const created = db.prepare('SELECT * FROM self_assessments WHERE id = ?').get(id);
    sendJson(res, 201, {
      success: true,
      assessment: {
        id: created.id,
        studentId: created.student_id,
        assessmentType: created.assessment_type,
        selfReportedResult: created.self_reported_result,
        reflectionNotes: created.reflection_notes,
        verified: false,
        createdAt: created.created_at,
      },
    });
    return true;
  }

  const delMatch = pathStr.match(/^\/api\/v1\/self-assessments\/([^/]+)$/);
  if (delMatch && method === 'DELETE') {
    const id = delMatch[1];
    db.prepare('DELETE FROM self_assessments WHERE id = ? AND student_id = ?').run(id, user.studentId);
    sendJson(res, 200, { success: true });
    return true;
  }

  return false;
}

module.exports = { handleSelfAssessmentRoutes };
