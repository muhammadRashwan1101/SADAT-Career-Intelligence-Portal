/**
 * AI-Assisted CV Builder Routes (/api/v1/cv)
 * Integrates cv_builder.py with Graduate profile, Career Intelligence tracks, and SQLite versioning.
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');
const db = require('../db');
const { getSessionUser } = require('./auth');
const pythonBridge = require('../pythonBridge');

const CVS_DIR = path.join(config.STORAGE_DIR, 'cvs');
if (!fs.existsSync(CVS_DIR)) {
  fs.mkdirSync(CVS_DIR, { recursive: true });
}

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

function mapCvRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    studentId: row.student_id,
    title: row.title,
    template: row.template,
    layout: row.layout,
    language: row.language,
    targetJobId: row.target_job_id,
    targetRole: row.target_role,
    cvData: safeJsonParse(row.cv_data_json, {}),
    atsReport: safeJsonParse(row.ats_report_json, null),
    hasPdf: Boolean(row.last_pdf_path && fs.existsSync(row.last_pdf_path)),
    hasDocx: Boolean(row.last_docx_path && fs.existsSync(row.last_docx_path)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function buildGroundedPrefill(user) {
  const grades = db
    .prepare(
      `SELECT sg.course_id, sg.course_name, c.year, sg.mark, sg.credit_hours
       FROM student_grades sg
       LEFT JOIN courses c ON sg.course_id = c.course_id
       WHERE sg.student_id = ?
       ORDER BY sg.mark DESC`
    )
    .all(user.studentId);

  const topCourses = grades.slice(0, 6).map((g) => g.course_name).filter(Boolean);
  const qRow = db.prepare('SELECT * FROM questionnaire_responses WHERE student_id = ?').get(user.studentId);
  const certs = qRow ? safeJsonParse(qRow.certificates_json, []) : [];
  const confirmedScans = db
    .prepare(
      `SELECT id, doc_type, corrected_data_json, raw_extracted_json, review_status, updated_at
       FROM ocr_scans
       WHERE student_id = ? AND review_status IN ('confirmed', 'institutionally_verified')
       ORDER BY updated_at DESC`
    )
    .all(user.studentId);

  const experienceList = [];
  if (qRow && qRow.has_experience) {
    experienceList.push({
      title: qRow.experience_role || 'Intern / Junior Specialist',
      company: 'Documented Experience',
      location: 'Egypt',
      type: 'Internship',
      start: '',
      end: '',
      current: false,
      bullets: [
        `Completed ${qRow.experience_months || 0} months of practical experience in ${qRow.experience_role || 'relevant track'}.`,
      ],
    });
  }

  const certificationsList = (Array.isArray(certs) ? certs : []).map((c) => ({
    name: typeof c === 'string' ? c : c.name || '',
    issuer: typeof c === 'object' ? c.provider || '' : '',
    date: '',
    credential: '',
    link: '',
  })).filter((c) => c.name);

  const prefilledCv = {
    personal: {
      full_name: user.fullName || '',
      email: user.email || `${user.studentId.toLowerCase()}@sadat.edu.eg`,
      phone: '',
      city: 'Cairo',
      country: 'Egypt',
      linkedin: '',
      github: '',
      portfolio: '',
      nationality: 'Egyptian',
    },
    headline: qRow?.experience_role || 'Sadat Academy Graduate',
    summary: '',
    education: [
      {
        institution: 'Sadat Academy for Management Sciences',
        degree: 'BSc',
        field: 'Computers and Information / Management Sciences',
        location: 'Cairo, Egypt',
        start: `${(user.cohortYear || 2026) - 4}-09`,
        end: `${user.cohortYear || 2026}-06`,
        expected: (user.cohortYear || 2026) >= 2026,
        gpa: user.gpa ? `${Number(user.gpa).toFixed(2)}/4.0` : '',
        details: topCourses.length ? [`Relevant courses: ${topCourses.join(', ')}`] : [],
      },
    ],
    experience: experienceList,
    projects: [],
    skills: [],
    certifications: certificationsList,
    mother_tongue: 'Arabic',
    languages: [{ language: 'English', overall: 'B2' }],
    custom_sections: [],
    options: {
      template: 'modern',
      layout: 'graduate',
      include_photo: false,
      show_link_urls: false,
    },
  };

  return {
    prefilledCv,
    provenance: {
      verifiedAcademic: {
        studentId: user.studentId,
        fullName: user.fullName,
        email: user.email,
        gpa: user.gpa,
        gradeLabel: user.gradeLabel,
        cohortYear: user.cohortYear,
        totalCourses: grades.length,
        topCourses,
      },
      studentEntered: {
        hasExperience: Boolean(qRow?.has_experience),
        experienceMonths: qRow?.experience_months || 0,
        experienceRole: qRow?.experience_role || '',
        experienceVerified: Boolean(qRow?.experience_verified),
        certificationsCount: certificationsList.length,
      },
      ocrConfirmedCount: confirmedScans.length,
      ocrConfirmedScans: confirmedScans.map((s) => ({
        id: s.id,
        docType: s.doc_type,
        reviewStatus: s.review_status,
        data: safeJsonParse(s.corrected_data_json, safeJsonParse(s.raw_extracted_json, {})),
      })),
    },
  };
}

function generateGroundedAiSuggestion(action, cvData, targetJob, verifiedEvaluation) {
  const personal = cvData?.personal || {};
  const edu = (cvData?.education && cvData.education[0]) || {};
  const degree = [edu.degree, edu.field].filter(Boolean).join(' in ');
  const inst = edu.institution || 'Sadat Academy for Management Sciences';
  const gpaText = edu.gpa ? ` (GPA: ${edu.gpa})` : '';
  const verifiedSkills = (verifiedEvaluation?.skills_summary || [])
    .filter((s) => s.level_pct >= 50)
    .map((s) => s.skill);

  const jobSkillsList = (targetJob?.skills_detail || []).map((s) => s.skill);
  const truthfulMatchedSkills = jobSkillsList.filter((sk) =>
    verifiedSkills.some((vs) => vs.toLowerCase() === sk.toLowerCase())
  );
  const missingJobSkills = jobSkillsList.filter(
    (sk) => !verifiedSkills.some((vs) => vs.toLowerCase() === sk.toLowerCase())
  );

  if (action === 'summary') {
    const focusSkills = (truthfulMatchedSkills.length ? truthfulMatchedSkills : verifiedSkills).slice(0, 5);
    const targetTitle = targetJob?.title || cvData?.headline || 'entry-level technology and management roles';
    const skillsClause = focusSkills.length
      ? ` Demonstrated strengths in ${focusSkills.join(', ')}.`
      : '';
    const expCount = (cvData?.experience || []).length;
    const projCount = (cvData?.projects || []).length;
    const expClause = expCount
      ? ` Brings hands-on practical experience across ${expCount} role(s).`
      : projCount
      ? ` Completed ${projCount} academic/applied project(s).`
      : '';
    return {
      suggestion: `${degree || 'Graduate'} from ${inst}${gpaText}.${skillsClause}${expClause} Seeking ${targetTitle} opportunities to contribute analytical rigor and continuous growth.`.slice(0, 440),
      note: 'Generated strictly from your existing academic profile, verified skills, and CV entries. Edit before saving.',
    };
  }

  if (action === 'skills_organize') {
    const existingItems = new Set(
      (cvData?.skills || []).flatMap((g) => g.items || []).map((s) => String(s).toLowerCase())
    );
    const recommendedAdd = (truthfulMatchedSkills.length ? truthfulMatchedSkills : verifiedSkills.slice(0, 8))
      .filter((s) => !existingItems.has(s.toLowerCase()));
    return {
      truthfulMatchedSkills,
      recommendedToAdd: recommendedAdd,
      gapsDoNotClaim: missingJobSkills,
      note: 'Only skills supported by your transcript, tests, or verified experience are suggested. Gap skills are listed for awareness and must NOT be claimed.',
    };
  }

  if (action === 'bullet_improve') {
    const rawBullets = Array.isArray(cvData?.bullets) ? cvData.bullets : [];
    const improved = rawBullets
      .map((b) => String(b).trim())
      .filter(Boolean)
      .map((b) => {
        const clean = b.replace(/^[-•*]\s*/, '');
        const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1);
        return capitalized.endsWith('.') ? capitalized : `${capitalized}.`;
      });
    return {
      improvedBullets: improved,
      note: 'Refined grammar and punctuation of your existing bullets without adding unverified claims.',
    };
  }

  // Missing sections check
  const recommendations = [];
  if (!cvData?.summary || cvData.summary.trim().length < 20) {
    recommendations.push('Add a concise 2–3 sentence professional summary tailored to your target role.');
  }
  if (!cvData?.projects || cvData.projects.length === 0) {
    recommendations.push('Include your Sadat Academy graduation project or key academic projects with technologies used.');
  }
  if (!personal.linkedin && !personal.github) {
    recommendations.push('Add a LinkedIn or GitHub URL so technical recruiters can review your work.');
  }
  if (!cvData?.skills || cvData.skills.length === 0) {
    recommendations.push('Group your verified technical and analytical skills into clear categories.');
  }
  return {
    recommendations,
    truthfulMatchedSkills,
    gapsDoNotClaim: missingJobSkills,
  };
}

async function handleCvRoutes(req, res, pathStr, method, body) {
  const user = getSessionUser(req);
  if (!user) {
    sendJson(res, 401, { error: 'Unauthenticated' });
    return true;
  }

  if (pathStr === '/api/v1/cv/spec' && method === 'GET') {
    try {
      const spec = await pythonBridge.getCvFormSpec();
      sendJson(res, 200, spec);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return true;
  }

  if (pathStr === '/api/v1/cv/prefill' && method === 'GET') {
    try {
      const prefill = buildGroundedPrefill(user);
      let evaluation = null;
      try {
        evaluation = await pythonBridge.evaluateStudent({ student_id: user.studentId });
      } catch (_) {}

      if (evaluation?.skills_summary) {
        const readySkills = evaluation.skills_summary
          .filter((s) => s.level_pct >= 50)
          .slice(0, 10)
          .map((s) => s.skill);
        if (readySkills.length > 0) {
          prefill.prefilledCv.skills = [{ group: 'Verified Technical & Analytical Skills', items: readySkills }];
        }
        prefill.provenance.verifiedSkills = evaluation.skills_summary.filter((s) => s.level_pct >= 50);
        prefill.provenance.topJobs = evaluation.top_jobs || [];
        prefill.provenance.topRoles = evaluation.top_roles || [];
      }
      sendJson(res, 200, prefill);
    } catch (err) {
      sendJson(res, 500, { error: err.message });
    }
    return true;
  }

  if (pathStr === '/api/v1/cv' && method === 'GET') {
    const rows = db
      .prepare('SELECT * FROM cv_versions WHERE student_id = ? ORDER BY updated_at DESC')
      .all(user.studentId);
    sendJson(res, 200, { cvs: rows.map(mapCvRow) });
    return true;
  }

  if (pathStr === '/api/v1/cv' && method === 'POST') {
    const payload = body || {};
    const id = crypto.randomUUID();
    const title = String(payload.title || 'My Sadat CV').trim();
    const cvData = payload.cvData || {};
    const template = String(payload.template || cvData?.options?.template || 'modern');
    const layout = String(payload.layout || cvData?.options?.layout || 'graduate');
    const language = String(payload.language || 'en');
    const targetJobId = payload.targetJobId ? String(payload.targetJobId) : null;
    const targetRole = payload.targetRole ? String(payload.targetRole) : null;

    db.prepare(`
      INSERT INTO cv_versions (id, student_id, title, template, layout, language, target_job_id, target_role, cv_data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, user.studentId, title, template, layout, language, targetJobId, targetRole, JSON.stringify(cvData));

    db.prepare('INSERT INTO audit_logs (event, student_id, details) VALUES (?, ?, ?)').run(
      'CV_CREATED',
      user.studentId,
      JSON.stringify({ cvId: id, title, template })
    );

    const created = db.prepare('SELECT * FROM cv_versions WHERE id = ?').get(id);
    sendJson(res, 201, { success: true, cv: mapCvRow(created) });
    return true;
  }

  if (pathStr === '/api/v1/cv/ai-assist' && method === 'POST') {
    const payload = body || {};
    let evaluation = null;
    try {
      evaluation = await pythonBridge.evaluateStudent({ student_id: user.studentId });
    } catch (_) {}

    const targetJob = payload.targetJobId && evaluation?.top_jobs
      ? evaluation.top_jobs.find((j) => String(j.job_id) === String(payload.targetJobId))
      : payload.targetJob || null;

    const result = generateGroundedAiSuggestion(
      payload.action || 'recommendations',
      payload.cvData || {},
      targetJob,
      evaluation
    );
    sendJson(res, 200, result);
    return true;
  }

  // Routes with :id
  const matchId = pathStr.match(/^\/api\/v1\/cv\/([^/]+)(?:\/(export|download))?$/);
  if (matchId) {
    const cvId = matchId[1];
    const subAction = matchId[2];
    const row = db.prepare('SELECT * FROM cv_versions WHERE id = ? AND student_id = ?').get(cvId, user.studentId);
    if (!row) {
      sendJson(res, 404, { error: 'CV version not found' });
      return true;
    }

    if (!subAction && method === 'PUT') {
      const payload = body || {};
      const title = String(payload.title || row.title).trim();
      const cvData = payload.cvData || safeJsonParse(row.cv_data_json, {});
      const template = String(payload.template || cvData?.options?.template || row.template);
      const layout = String(payload.layout || cvData?.options?.layout || row.layout);
      const language = String(payload.language || row.language || 'en');
      const targetJobId = payload.targetJobId !== undefined ? payload.targetJobId : row.target_job_id;
      const targetRole = payload.targetRole !== undefined ? payload.targetRole : row.target_role;

      db.prepare(`
        UPDATE cv_versions
        SET title = ?, template = ?, layout = ?, language = ?, target_job_id = ?, target_role = ?, cv_data_json = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND student_id = ?
      `).run(title, template, layout, language, targetJobId, targetRole, JSON.stringify(cvData), cvId, user.studentId);

      const updated = db.prepare('SELECT * FROM cv_versions WHERE id = ?').get(cvId);
      sendJson(res, 200, { success: true, cv: mapCvRow(updated) });
      return true;
    }

    if (!subAction && method === 'DELETE') {
      db.prepare('DELETE FROM cv_versions WHERE id = ? AND student_id = ?').run(cvId, user.studentId);
      sendJson(res, 200, { success: true });
      return true;
    }

    if (subAction === 'export' && method === 'POST') {
      const cvData = body?.cvData || safeJsonParse(row.cv_data_json, {});
      const template = body?.template || row.template || 'modern';
      const jobSkills = Array.isArray(body?.jobSkills) ? body.jobSkills : null;
      const outDir = path.join(CVS_DIR, user.studentId.replace(/[^a-zA-Z0-9_-]/g, '_'), cvId);

      try {
        const buildRes = await pythonBridge.buildCv({
          cv: cvData,
          out_dir: outDir,
          job_skills: jobSkills,
          formats: ['pdf', 'docx'],
          template,
        });

        const pdfPath = (buildRes.files || []).find((f) => f.endsWith('.pdf') && !f.includes('_with_photo')) ||
          (buildRes.files || []).find((f) => f.endsWith('.pdf')) || null;
        const docxPath = (buildRes.files || []).find((f) => f.endsWith('.docx') && !f.includes('_with_photo')) ||
          (buildRes.files || []).find((f) => f.endsWith('.docx')) || null;

        db.prepare(`
          UPDATE cv_versions
          SET ats_report_json = ?, last_pdf_path = ?, last_docx_path = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ? AND student_id = ?
        `).run(JSON.stringify(buildRes), pdfPath, docxPath, cvId, user.studentId);

        db.prepare('INSERT INTO audit_logs (event, student_id, details) VALUES (?, ?, ?)').run(
          'CV_EXPORTED',
          user.studentId,
          JSON.stringify({ cvId, template, filesCount: (buildRes.files || []).length })
        );

        sendJson(res, 200, {
          success: true,
          warnings: buildRes.warnings || [],
          ats: buildRes.ats || {},
          hasPdf: Boolean(pdfPath),
          hasDocx: Boolean(docxPath),
        });
      } catch (err) {
        sendJson(res, err.statusCode || 500, {
          error: err.message,
          problems: err.problems || undefined,
        });
      }
      return true;
    }

    if (subAction === 'download' && method === 'GET') {
      const qs = (req.url || '').split('?')[1] || '';
      const params = new URLSearchParams(qs);
      const fmt = params.get('format') === 'docx' ? 'docx' : 'pdf';
      const cvData = safeJsonParse(row.cv_data_json, {});
      const requestedTemplate = String(params.get('template') || row.template || cvData?.options?.template || 'modern').trim();
      let targetPath = fmt === 'docx' ? row.last_docx_path : row.last_pdf_path;

      const templateMismatch = !targetPath || !path.basename(targetPath).includes(`_${requestedTemplate}.`);
      if (!targetPath || !fs.existsSync(targetPath) || templateMismatch) {
        try {
          const outDir = path.join(CVS_DIR, user.studentId.replace(/[^a-zA-Z0-9_-]/g, '_'), cvId);
          const buildRes = await pythonBridge.buildCv({
            cv: cvData,
            out_dir: outDir,
            formats: ['pdf', 'docx'],
            template: requestedTemplate,
          });
          const pdfPath = (buildRes.files || []).find((f) => f.endsWith('.pdf') && !f.includes('_with_photo')) ||
            (buildRes.files || []).find((f) => f.endsWith('.pdf')) || null;
          const docxPath = (buildRes.files || []).find((f) => f.endsWith('.docx') && !f.includes('_with_photo')) ||
            (buildRes.files || []).find((f) => f.endsWith('.docx')) || null;
          db.prepare(`
            UPDATE cv_versions
            SET template = ?, ats_report_json = ?, last_pdf_path = ?, last_docx_path = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND student_id = ?
          `).run(requestedTemplate, JSON.stringify(buildRes), pdfPath, docxPath, cvId, user.studentId);
          targetPath = fmt === 'docx' ? docxPath : pdfPath;
        } catch (err) {
          sendJson(res, err.statusCode || 500, { error: err.message, problems: err.problems || undefined });
          return true;
        }
      }

      if (!targetPath || !fs.existsSync(targetPath)) {
        sendJson(res, 404, { error: `No exported ${fmt.toUpperCase()} file found. Please export first.` });
        return true;
      }

      const safeFilename = `${row.title.replace(/[^a-zA-Z0-9_-]/g, '_') || 'CV'}_${requestedTemplate}.${fmt}`;
      res.writeHead(200, {
        'Content-Type':
          fmt === 'pdf'
            ? 'application/pdf'
            : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="${safeFilename}"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      });
      fs.createReadStream(targetPath).pipe(res);
      return true;
    }
  }

  return false;
}

module.exports = { handleCvRoutes };
