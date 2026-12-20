/**
 * Reference Letters & Recommendations Service (/api/v1/reference-letters)
 * Controlled internal workflow with role-based review, private notes, audit trail, and document delivery.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const db = require('../db');
const { getSessionUser } = require('./auth');

const LETTERS_DIR = path.join(config.STORAGE_DIR, 'reference_letters');
if (!fs.existsSync(LETTERS_DIR)) {
  fs.mkdirSync(LETTERS_DIR, { recursive: true });
}

const VALID_CATEGORIES = new Set([
  'academic',
  'postgraduate',
  'scholarship',
  'employment',
  'internship',
  'character',
  'general',
  'other',
]);

const VALID_STATUSES = new Set([
  'submitted',
  'under_review',
  'awaiting_info',
  'author_assignment_pending',
  'assigned_to_author',
  'in_preparation',
  'awaiting_authorization',
  'approved',
  'rejected',
  'completed',
  'cancelled',
]);

const REVIEWER_ROLES = new Set(['admin', 'advisor', 'faculty', 'department_reviewer']);

const FACULTY_AUTHORS = [
  { id: 'prof-1', name: 'Prof. Dr. Mohamed Abdelmoneim', department: 'Management Sciences', title: 'Dean & Graduates Affairs Director' },
  { id: 'prof-2', name: 'Prof. Dr. Hala El-Sayed', department: 'Computers & Information', title: 'Professor of AI & Data Science' },
  { id: 'prof-3', name: 'Dr. Tarek Abdelaziz', department: 'Management Information Systems', title: 'Associate Professor' },
  { id: 'prof-4', name: 'Dr. Mona El-Sherif', department: 'Cybersecurity & Networks', title: 'Assistant Professor' },
];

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

function mapLetterRow(row, includeInternal) {
  if (!row) return null;
  const base = {
    id: row.id,
    referenceCode: row.reference_code,
    studentId: row.student_id,
    category: row.category,
    requestedAuthorName: row.requested_author_name,
    requestedAuthorDepartment: row.requested_author_department,
    requestedAuthorCustom: row.requested_author_custom,
    authorReason: row.author_reason,
    assignedAuthorName: row.assigned_author_name,
    recipientOrg: row.recipient_org,
    recipientName: row.recipient_name,
    recipientCountry: row.recipient_country,
    recipientDepartment: row.recipient_department,
    recipientEmail: row.recipient_email,
    opportunityTitle: row.opportunity_title,
    applicationPurpose: row.application_purpose,
    achievements: row.achievements,
    projectsSummary: row.projects_summary,
    experienceSummary: row.experience_summary,
    skillsToHighlight: row.skills_to_highlight,
    additionalInstructions: row.additional_instructions,
    preferredLanguage: row.preferred_language,
    requestedCompletionDate: row.requested_completion_date,
    attachedCvId: row.attached_cv_id,
    attachments: safeJsonParse(row.attachments_json, []),
    accuracyConfirmed: Boolean(row.accuracy_confirmed),
    status: row.status,
    studentAdditionalInfo: row.student_additional_info,
    hasCompletedLetter: Boolean(row.completed_letter_path && fs.existsSync(row.completed_letter_path)),
    completedLetterFilename: row.completed_letter_filename,
    authorizedBy: row.authorized_by,
    authorizedAt: row.authorized_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeInternal) {
    base.internalNotes = row.internal_notes || '';
  }
  return base;
}

function recordLetterEvent(letterId, actorId, actorRole, eventType, fromStatus, toStatus, note, isInternal = false) {
  db.prepare(`
    INSERT INTO reference_letter_events (letter_id, actor_id, actor_role, event_type, from_status, to_status, note, is_internal)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(letterId, actorId, actorRole, eventType, fromStatus || null, toStatus || null, note || null, isInternal ? 1 : 0);

  db.prepare('INSERT INTO audit_logs (event, student_id, details) VALUES (?, ?, ?)').run(
    `REF_LETTER_${eventType}`,
    actorId,
    JSON.stringify({ letterId, actorRole, fromStatus, toStatus, isInternal })
  );
}

function handleReferenceLetterRoutes(req, res, pathStr, method, body) {
  const user = getSessionUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Unauthenticated' });
    return true;
  }

  const isReviewer = REVIEWER_ROLES.has(String(user.role || '').toLowerCase());

  if (pathStr === '/api/v1/reference-letters/authors' && method === 'GET') {
    sendJson(res, 200, { authors: FACULTY_AUTHORS });
    return true;
  }

  if (pathStr === '/api/v1/reference-letters' && method === 'GET') {
    const rows = isReviewer
      ? db.prepare('SELECT * FROM reference_letters ORDER BY created_at DESC').all()
      : db.prepare('SELECT * FROM reference_letters WHERE student_id = ? ORDER BY created_at DESC').all(user.studentId);

    sendJson(res, 200, {
      requests: rows.map((r) => mapLetterRow(r, isReviewer)),
      isReviewer,
    });
    return true;
  }

  if (pathStr === '/api/v1/reference-letters' && method === 'POST') {
    const p = body || {};
    const category = String(p.category || '').trim();
    const recipientOrg = String(p.recipientOrg || '').trim();
    const opportunityTitle = String(p.opportunityTitle || '').trim();
    const applicationPurpose = String(p.applicationPurpose || '').trim();

    if (!VALID_CATEGORIES.has(category)) {
      sendJson(res, 400, { error: 'Please select a valid letter category.' });
      return true;
    }
    if (!recipientOrg || !opportunityTitle || !applicationPurpose) {
      sendJson(res, 400, { error: 'Recipient organization, opportunity title, and application purpose are required.' });
      return true;
    }
    if (!p.accuracyConfirmed) {
      sendJson(res, 400, { error: 'You must confirm accuracy and acknowledge that submission does not guarantee approval.' });
      return true;
    }

    const id = crypto.randomUUID();
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = String(Math.floor(1000 + Math.random() * 9000));
    const referenceCode = `REF-${datePart}-${randPart}`;

    const attachments = Array.isArray(p.attachments) ? p.attachments.slice(0, 5) : [];
    const preferredLanguage = p.preferredLanguage === 'ar' ? 'ar' : 'en';

    db.prepare(`
      INSERT INTO reference_letters (
        id, reference_code, student_id, category,
        requested_author_name, requested_author_department, requested_author_custom, author_reason,
        recipient_org, recipient_name, recipient_country, recipient_department, recipient_email,
        opportunity_title, application_purpose, achievements, projects_summary, experience_summary,
        skills_to_highlight, additional_instructions, preferred_language, requested_completion_date,
        attached_cv_id, attachments_json, accuracy_confirmed, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'submitted')
    `).run(
      id,
      referenceCode,
      user.studentId,
      category,
      p.requestedAuthorName || null,
      p.requestedAuthorDepartment || null,
      p.requestedAuthorCustom || null,
      p.authorReason || null,
      recipientOrg,
      p.recipientName || null,
      p.recipientCountry || null,
      p.recipientDepartment || null,
      p.recipientEmail || null,
      opportunityTitle,
      applicationPurpose,
      p.achievements || null,
      p.projectsSummary || null,
      p.experienceSummary || null,
      p.skillsToHighlight || null,
      p.additionalInstructions || null,
      preferredLanguage,
      p.requestedCompletionDate || null,
      p.attachedCvId || null,
      JSON.stringify(attachments)
    );

    recordLetterEvent(id, user.studentId, user.role || 'student', 'SUBMITTED', null, 'submitted', 'Request submitted by graduate');
    const created = db.prepare('SELECT * FROM reference_letters WHERE id = ?').get(id);
    sendJson(res, 201, { success: true, request: mapLetterRow(created, isReviewer) });
    return true;
  }

  const matchId = pathStr.match(/^\/api\/v1\/reference-letters\/([^/]+)(?:\/(student-action|admin-action|download))?$/);
  if (matchId) {
    const letterId = matchId[1];
    const action = matchId[2];
    const row = db.prepare('SELECT * FROM reference_letters WHERE id = ?').get(letterId);
    if (!row) {
      sendJson(res, 404, { error: 'Reference letter request not found.' });
      return true;
    }

    const isOwner = row.student_id === user.studentId;
    if (!isOwner && !isReviewer) {
      sendJson(res, 403, { error: 'Forbidden: you do not have access to this request.' });
      return true;
    }

    if (!action && method === 'GET') {
      const events = isReviewer
        ? db.prepare('SELECT * FROM reference_letter_events WHERE letter_id = ? ORDER BY id ASC').all(letterId)
        : db.prepare('SELECT * FROM reference_letter_events WHERE letter_id = ? AND is_internal = 0 ORDER BY id ASC').all(letterId);
      sendJson(res, 200, {
        request: mapLetterRow(row, isReviewer),
        events,
      });
      return true;
    }

    if (action === 'student-action' && method === 'PATCH') {
      if (!isOwner) {
        sendJson(res, 403, { error: 'Only the owning student can perform this action.' });
        return true;
      }
      const p = body || {};
      if (p.action === 'cancel') {
        if (['completed', 'rejected', 'cancelled'].includes(row.status)) {
          sendJson(res, 400, { error: 'Cannot cancel a finalized request.' });
          return true;
        }
        db.prepare(`UPDATE reference_letters SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(letterId);
        recordLetterEvent(letterId, user.studentId, 'student', 'CANCELLED', row.status, 'cancelled', p.note || 'Cancelled by student');
      } else if (p.action === 'provide_info') {
        const info = String(p.additionalInfo || '').trim();
        if (!info) {
          sendJson(res, 400, { error: 'Please enter the additional information requested.' });
          return true;
        }
        db.prepare(`
          UPDATE reference_letters
          SET student_additional_info = ?, status = 'under_review', updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(info, letterId);
        recordLetterEvent(letterId, user.studentId, 'student', 'INFO_PROVIDED', row.status, 'under_review', info);
      } else {
        sendJson(res, 400, { error: 'Unsupported student action.' });
        return true;
      }

      const updated = db.prepare('SELECT * FROM reference_letters WHERE id = ?').get(letterId);
      sendJson(res, 200, { success: true, request: mapLetterRow(updated, isReviewer) });
      return true;
    }

    if (action === 'admin-action' && method === 'PATCH') {
      if (!isReviewer) {
        sendJson(res, 403, { error: 'Forbidden: authorized academic/admin personnel required.' });
        return true;
      }
      const p = body || {};
      const nextStatus = p.status ? String(p.status).trim() : row.status;
      if (!VALID_STATUSES.has(nextStatus)) {
        sendJson(res, 400, { error: 'Invalid workflow status.' });
        return true;
      }

      const assignedAuthor = p.assignedAuthorName !== undefined ? p.assignedAuthorName : row.assigned_author_name;
      const internalNotes = p.internalNotes !== undefined ? p.internalNotes : row.internal_notes;
      let letterPath = row.completed_letter_path;
      let letterFilename = row.completed_letter_filename;
      let authorizedBy = row.authorized_by;
      let authorizedAt = row.authorized_at;

      if (p.completedLetterBase64) {
        const cleanB64 = String(p.completedLetterBase64).replace(/^data:[^;]+;base64,/, '');
        const buf = Buffer.from(cleanB64, 'base64');
        if (buf.length > 10 * 1024 * 1024) {
          sendJson(res, 400, { error: 'Letter file exceeds 10 MB limit.' });
          return true;
        }
        const safeName = String(p.completedLetterFilename || `${row.reference_code}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '_');
        letterFilename = safeName;
        letterPath = path.join(LETTERS_DIR, `${letterId}_${safeName}`);
        fs.writeFileSync(letterPath, buf);
      }

      if (nextStatus === 'approved' || nextStatus === 'completed') {
        authorizedBy = p.authorizedBy || user.fullName || user.studentId;
        authorizedAt = new Date().toISOString();
      }

      db.prepare(`
        UPDATE reference_letters
        SET status = ?, assigned_author_name = ?, internal_notes = ?, completed_letter_path = ?, completed_letter_filename = ?,
            authorized_by = ?, authorized_at = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(nextStatus, assignedAuthor, internalNotes, letterPath, letterFilename, authorizedBy, authorizedAt, letterId);

      recordLetterEvent(
        letterId,
        user.studentId,
        user.role,
        'STATUS_UPDATED',
        row.status,
        nextStatus,
        p.publicNote || `Status updated to ${nextStatus}`,
        false
      );
      if (p.internalNotes && p.internalNotes !== row.internal_notes) {
        recordLetterEvent(letterId, user.studentId, user.role, 'INTERNAL_NOTE', row.status, nextStatus, p.internalNotes, true);
      }

      const updated = db.prepare('SELECT * FROM reference_letters WHERE id = ?').get(letterId);
      sendJson(res, 200, { success: true, request: mapLetterRow(updated, true) });
      return true;
    }

    if (action === 'download' && method === 'GET') {
      if (!row.completed_letter_path || !fs.existsSync(row.completed_letter_path)) {
        sendJson(res, 404, { error: 'Completed reference letter file is not available yet.' });
        return true;
      }
      if (!isReviewer && !['approved', 'completed'].includes(row.status)) {
        sendJson(res, 403, { error: 'Letter is not yet authorized for graduate download.' });
        return true;
      }
      const filename = row.completed_letter_filename || `${row.reference_code}.pdf`;
      const isDocx = filename.toLowerCase().endsWith('.docx');
      res.writeHead(200, {
        'Content-Type': isDocx
          ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
          : 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
      });
      fs.createReadStream(row.completed_letter_path).pipe(res);
      return true;
    }
  }

  return false;
}

module.exports = { handleReferenceLetterRoutes };
