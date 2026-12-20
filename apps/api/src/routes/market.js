/**
 * Job Market & Cohort Intelligence Routes (/api/v1/market)
 */

const fs = require('node:fs');
const nodePath = require('node:path');
const db = require('../db');
const config = require('../config');

function quantile(sorted, q) {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function markToBand(mark) {
  const m = Number(mark) || 0;
  if (m >= 85) return 'A';
  if (m >= 75) return 'B';
  if (m >= 65) return 'C';
  if (m >= 50) return 'D';
  return 'F';
}

function loadGenderMap() {
  const map = new Map();
  try {
    const csvPath = nodePath.join(config.DATA_DIR, 'students_info.csv');
    if (fs.existsSync(csvPath)) {
      const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/);
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;
        const cols = line.split(',');
        if (cols[0] && cols[2]) map.set(cols[0].trim(), cols[2].trim());
      }
    }
  } catch (_) {}
  return map;
}

function handleMarketRoutes(req, res, path, method, query) {
  if (path === '/api/v1/market/overview' && method === 'GET') {
    const totalJobs = db.prepare('SELECT COUNT(*) as cnt FROM jobs').get().cnt;
    const totalStudents = db.prepare('SELECT COUNT(*) as cnt FROM students').get().cnt;
    const topGapSkills = db.prepare('SELECT * FROM market_insights ORDER BY gap_score DESC LIMIT 5').all();
    const topRoles = db.prepare('SELECT * FROM role_summaries ORDER BY cohort_mean_match DESC LIMIT 3').all();

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      totalJobs,
      totalStudentsCohort: totalStudents,
      topGapSkills,
      topRoles
    }));
    return true;
  }

  if (path === '/api/v1/market/skills' && method === 'GET') {
    const skills = db.prepare('SELECT * FROM market_insights ORDER BY gap_score DESC').all();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      total: skills.length,
      skills
    }));
    return true;
  }

  if (path === '/api/v1/market/roles' && method === 'GET') {
    const roles = db.prepare('SELECT * FROM role_summaries ORDER BY cohort_mean_match DESC').all();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      total: roles.length,
      roles
    }));
    return true;
  }

  if (path === '/api/v1/market/analytics' && method === 'GET') {
    const skills = db.prepare('SELECT * FROM market_insights ORDER BY gap_score DESC').all().map((s) => ({
      ...s,
      in_curriculum: Number(s.curriculum_evidence) > 0,
    }));
    const roles = db.prepare('SELECT * FROM role_summaries ORDER BY cohort_mean_match DESC').all();
    const roleSkills = [];
    for (const r of roles) {
      const str = String(r.core_skills || '');
      const re = /([^,%()]+?)\s*\(?(\d+(?:\.\d+)?)%\)?/g;
      let m;
      while ((m = re.exec(str)) !== null) {
        roleSkills.push({ role: r.role, skill: m[1].trim(), share: parseFloat(m[2]) });
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ skills, roles, roleSkills }));
    return true;
  }

  if (path === '/api/v1/market/grades-analytics' && method === 'GET') {
    const genderMap = loadGenderMap();
    const studentsRows = db.prepare('SELECT student_id, full_name, gpa, grade_label FROM students ORDER BY student_id ASC').all();
    const courseRows = db.prepare('SELECT course_id, year, course_name, credit_hours FROM courses ORDER BY year ASC, course_id ASC').all();
    const courseYearMap = new Map(courseRows.map((c) => [c.course_id, c.year]));

    const gradeRows = db.prepare(`
      SELECT sg.student_id, sg.course_id, sg.course_name, sg.mark, sg.credit_hours, c.year
      FROM student_grades sg
      LEFT JOIN courses c ON c.course_id = sg.course_id
    `).all();

    const byStudent = new Map();
    const byCourse = new Map();
    const yearBands = {
      1: { A: 0, B: 0, C: 0, D: 0, F: 0, total: 0 },
      2: { A: 0, B: 0, C: 0, D: 0, F: 0, total: 0 },
      3: { A: 0, B: 0, C: 0, D: 0, F: 0, total: 0 },
      4: { A: 0, B: 0, C: 0, D: 0, F: 0, total: 0 },
    };

    for (const gr of gradeRows) {
      const yr = gr.year || courseYearMap.get(gr.course_id) || 1;
      const mark = Number(gr.mark) || 0;
      const ch = Number(gr.credit_hours) || 3;
      const failed = mark < 50;
      const band = markToBand(mark);

      if (yearBands[yr]) {
        yearBands[yr][band] += 1;
        yearBands[yr].total += 1;
      }

      if (!byStudent.has(gr.student_id)) {
        byStudent.set(gr.student_id, { failed: 0, total: 0, years: {}, marks: [] });
      }
      const st = byStudent.get(gr.student_id);
      st.total += 1;
      if (failed) st.failed += 1;
      st.marks.push({ courseId: gr.course_id, courseName: gr.course_name, mark, year: yr });
      if (!st.years[yr]) st.years[yr] = { pts: 0, ch: 0 };
      const gp = mark >= 85 ? 4.0 : mark >= 80 ? 3.7 : mark >= 75 ? 3.3 : mark >= 70 ? 3.0 : mark >= 65 ? 2.7 : mark >= 60 ? 2.4 : mark >= 55 ? 2.0 : mark >= 50 ? 1.7 : 0;
      st.years[yr].pts += gp * ch;
      st.years[yr].ch += ch;

      if (!byCourse.has(gr.course_id)) {
        byCourse.set(gr.course_id, { courseId: gr.course_id, courseName: gr.course_name, year: yr, marks: [], failed: 0 });
      }
      const cs = byCourse.get(gr.course_id);
      cs.marks.push(mark);
      if (failed) cs.failed += 1;
    }

    const studentsSummary = studentsRows.map((s) => {
      const st = byStudent.get(s.student_id) || { failed: 0, total: 0, years: {}, marks: [] };
      const yGpa = {};
      for (const y of [1, 2, 3, 4]) {
        const yd = st.years[y];
        yGpa[y] = yd && yd.ch > 0 ? Number((yd.pts / yd.ch).toFixed(2)) : null;
      }
      const weakest = [...st.marks].sort((a, b) => a.mark - b.mark).slice(0, 3).map((m) => m.courseName);
      const y1 = yGpa[1];
      const y4 = yGpa[4];
      return {
        studentId: s.student_id,
        gpa: Number(s.gpa) || 0,
        gradeLabel: s.grade_label,
        gender: genderMap.get(s.student_id) || 'Unknown',
        failedCount: st.failed,
        coursesCount: st.total,
        gpaY1: y1,
        gpaY2: yGpa[2],
        gpaY3: yGpa[3],
        gpaY4: y4,
        gpaChange: y1 !== null && y4 !== null ? Number((y4 - y1).toFixed(2)) : null,
        weakestCourses: weakest,
      };
    });

    const yearlyGpa = [1, 2, 3, 4].map((y) => {
      const vals = studentsSummary.map((s) => s[`gpaY${y}`]).filter((v) => v !== null).sort((a, b) => a - b);
      const mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
      return {
        year: y,
        mean: Number(mean.toFixed(2)),
        p25: Number(quantile(vals, 0.25).toFixed(2)),
        p75: Number(quantile(vals, 0.75).toFixed(2)),
      };
    });

    const gradeBandsByYear = [1, 2, 3, 4].map((y) => {
      const b = yearBands[y];
      const tot = b.total || 1;
      return {
        year: y,
        A: Number(((b.A / tot) * 100).toFixed(1)),
        B: Number(((b.B / tot) * 100).toFixed(1)),
        C: Number(((b.C / tot) * 100).toFixed(1)),
        D: Number(((b.D / tot) * 100).toFixed(1)),
        F: Number(((b.F / tot) * 100).toFixed(1)),
      };
    });

    const coursesSummary = [];
    for (const cs of byCourse.values()) {
      if (cs.marks.length < 5) continue; // privacy suppression SMALL_CELL = 5
      const sorted = [...cs.marks].sort((a, b) => a - b);
      const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      const median = quantile(sorted, 0.5);
      const failPct = (cs.failed / sorted.length) * 100;
      coursesSummary.push({
        courseId: cs.courseId,
        courseName: cs.courseName,
        year: cs.year,
        n: sorted.length,
        meanMark: Number(mean.toFixed(1)),
        medianMark: Number(median.toFixed(1)),
        failRatePct: Number(failPct.toFixed(1)),
      });
    }
    coursesSummary.sort((a, b) => a.year - b.year || a.courseId.localeCompare(b.courseId));

    const totalGradesCount = gradeRows.length || 1;
    const totalFailedGrades = gradeRows.filter((gr) => Number(gr.mark) < 50).length;
    const passRatePct = Number((((totalGradesCount - totalFailedGrades) / totalGradesCount) * 100).toFixed(1));

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      passRatePct,
      students: studentsSummary,
      yearlyGpa,
      gradeBandsByYear,
      courses: coursesSummary,
    }));
    return true;
  }

  if (path === '/api/v1/market/grades-analytics/student' && method === 'GET') {
    const sid = String(query?.studentId || 'SAD20260001').trim();
    const student = db.prepare('SELECT student_id, gpa, grade_label FROM students WHERE student_id = ?').get(sid);
    if (!student) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Student not found' }));
      return true;
    }

    const allGpas = db.prepare('SELECT gpa FROM students').all().map((r) => Number(r.gpa) || 0);
    const belowCount = allGpas.filter((g) => g < Number(student.gpa)).length;
    const pct = allGpas.length ? (belowCount / allGpas.length) * 100 : 0;
    const topPct = Math.max(1, Math.round(100 - pct));

    const cohortMeans = new Map(
      db.prepare('SELECT course_id, AVG(mark) as avg_mark FROM student_grades GROUP BY course_id')
        .all()
        .map((r) => [r.course_id, Number(Number(r.avg_mark).toFixed(1))])
    );

    const courses = db.prepare(`
      SELECT sg.course_id, sg.course_name, sg.mark, sg.credit_hours, c.year
      FROM student_grades sg
      LEFT JOIN courses c ON c.course_id = sg.course_id
      WHERE sg.student_id = ?
      ORDER BY c.year ASC, sg.course_id ASC
    `).all(sid).map((r) => ({
      courseId: r.course_id,
      courseName: r.course_name,
      year: r.year || 1,
      mark: Number(r.mark) || 0,
      cohortAvg: cohortMeans.get(r.course_id) ?? 0,
    }));

    const failedCount = courses.filter((c) => c.mark < 50).length;

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      studentId: sid,
      gpa: Number(student.gpa) || 0,
      gradeLabel: student.grade_label,
      topPct,
      failedCount,
      courses,
    }));
    return true;
  }

  if (path === '/api/v1/market/jobs' && method === 'GET') {
    let sql = 'SELECT * FROM jobs WHERE 1=1';
    const params = [];

    if (query?.specialization) {
      sql += ' AND specialization = ?';
      params.push(query.specialization);
    }
    if (query?.work_mode) {
      sql += ' AND work_mode = ?';
      params.push(query.work_mode);
    }
    if (query?.level) {
      sql += ' AND level = ?';
      params.push(query.level);
    }

    sql += ' ORDER BY job_id ASC LIMIT 100';
    const jobs = db.prepare(sql).all(...params);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      total: jobs.length,
      jobs
    }));
    return true;
  }

  return false;
}

module.exports = { handleMarketRoutes };
