/**
 * SADAT Career Intelligence — Faculty & Cohort Analytics Dashboards
 * Implements both dashboards from sadat_repo/dashboards:
 *   1. Job Market Dashboard (Skills in Demand, Gap Analysis, Roles & Heatmap, Data Table + CSV)
 *   2. Student Grades Dashboard (Overview, Courses, Students at Risk + CSV, Student Lookup)
 */
(function () {
  const API_BASE = '/api/v1';

  const state = {
    activeDashboard: 'jobMarket', // 'jobMarket' | 'studentGrades'
    jmTab: 'demand',              // 'demand' | 'gaps' | 'roles' | 'table'
    sgTab: 'overview',            // 'overview' | 'courses' | 'atRisk' | 'lookup'

    // Job market data & filters
    marketData: null,
    jmBasis: 'entry',             // 'entry' | 'all'
    jmTopN: 15,
    jmMinDemand: 0,
    jmCoverage: 'all',            // 'all' | 'taught' | 'untaught'
    jmSearch: '',
    jmSelectedSkill: '',
    jmSelectedRole: '',

    // Student grades data & filters
    gradesData: null,
    sgYears: [1, 2, 3, 4],
    sgRiskThreshold: 2.0,
    sgSelectedCourse: '',
    sgLookupStudentId: 'SAD20260001',
    sgLookupData: null,
    error: null,
  };

  function isAr() {
    return window.I18N && window.I18N.currentLocale === 'ar';
  }
  function t(en, ar) {
    return isAr() ? ar : en;
  }
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function median(arr) {
    if (!arr.length) return 0;
    const s = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }
  function downloadCsv(filename, headers, rows) {
    const csvLines = [headers.join(',')].concat(
      rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    );
    const blob = new Blob(['\ufeff' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function ensureMarketData() {
    if (state.marketData) return;
    const res = await fetch(`${API_BASE}/market/analytics`);
    if (!res.ok) throw new Error('Failed to load job market analytics');
    state.marketData = await res.json();
    if (!state.jmSelectedSkill && state.marketData.skills?.length) {
      state.jmSelectedSkill = state.marketData.skills[0].skill;
    }
    if (!state.jmSelectedRole && state.marketData.roles?.length) {
      state.jmSelectedRole = state.marketData.roles[0].role;
    }
  }

  async function ensureGradesData() {
    if (state.gradesData) return;
    const res = await fetch(`${API_BASE}/market/grades-analytics`);
    if (!res.ok) throw new Error('Failed to load student grades analytics');
    state.gradesData = await res.json();
    if (!state.sgSelectedCourse && state.gradesData.courses?.length) {
      state.sgSelectedCourse = state.gradesData.courses[0].courseId;
    }
    if (!state.sgLookupStudentId && state.gradesData.students?.length) {
      state.sgLookupStudentId = state.gradesData.students[0].studentId;
    }
  }

  async function loadStudentLookup(sid) {
    state.sgLookupStudentId = sid;
    const res = await fetch(`${API_BASE}/market/grades-analytics/student?studentId=${encodeURIComponent(sid)}`);
    if (res.ok) {
      state.sgLookupData = await res.json();
    } else {
      state.sgLookupData = null;
    }
  }

  function renderJobMarket() {
    const md = state.marketData;
    if (!md) return '';
    const dcol = state.jmBasis === 'entry' ? 'demand_entry_pct' : 'demand_all_pct';
    const allSkills = md.skills || [];

    const filtered = allSkills
      .map((s) => ({ ...s, demand: Number(s[dcol]) || 0 }))
      .filter((s) => s.demand >= state.jmMinDemand)
      .filter((s) => {
        if (state.jmCoverage === 'taught') return s.in_curriculum;
        if (state.jmCoverage === 'untaught') return !s.in_curriculum;
        return true;
      })
      .filter((s) => !state.jmSearch || s.skill.toLowerCase().includes(state.jmSearch.toLowerCase()));

    const topByDemand = [...filtered].sort((a, b) => b.demand - a.demand);
    const topByGap = [...filtered].sort((a, b) => b.gap_score - a.gap_score);
    const topSkill = topByDemand[0];
    const topGap = topByGap[0];
    const untaughtCount = allSkills.filter((s) => (Number(s[dcol]) || 0) >= 10 && !s.in_curriculum).length;
    const top10 = [...allSkills].sort((a, b) => (Number(b[dcol]) || 0) - (Number(a[dcol]) || 0)).slice(0, 10);
    const top10ReadyAvg = top10.length
      ? top10.reduce((acc, s) => acc + (Number(s.cohort_ready_pct) || 0), 0) / top10.length
      : 0;

    const filterBar = `
      <div class="fd-filter-bar">
        <div class="fd-filter-item">
          <label>${t('Demand measured on', 'قياس الطلب على')}</label>
          <select class="form-control" onchange="window.FacultyDashboards.setJm('jmBasis', this.value)">
            <option value="entry" ${state.jmBasis === 'entry' ? 'selected' : ''}>${t('Entry-level ads', 'إعلانات حديثي التخرج')}</option>
            <option value="all" ${state.jmBasis === 'all' ? 'selected' : ''}>${t('All levels', 'جميع المستويات')}</option>
          </select>
        </div>
        <div class="fd-filter-item">
          <label>${t('Skills shown', 'عدد المهارات')}: <strong>${state.jmTopN}</strong></label>
          <input type="range" min="5" max="40" value="${state.jmTopN}" onchange="window.FacultyDashboards.setJm('jmTopN', Number(this.value))">
        </div>
        <div class="fd-filter-item">
          <label>${t('Min demand (%)', 'أقل طلب (%)')}: <strong>${state.jmMinDemand}%</strong></label>
          <input type="range" min="0" max="40" value="${state.jmMinDemand}" onchange="window.FacultyDashboards.setJm('jmMinDemand', Number(this.value))">
        </div>
        <div class="fd-filter-item">
          <label>${t('Curriculum coverage', 'التغطية الدراسية')}</label>
          <select class="form-control" onchange="window.FacultyDashboards.setJm('jmCoverage', this.value)">
            <option value="all" ${state.jmCoverage === 'all' ? 'selected' : ''}>${t('All (Taught & Not taught)', 'الكل')}</option>
            <option value="taught" ${state.jmCoverage === 'taught' ? 'selected' : ''}>${t('Taught in curriculum', 'مغطاة بالمناهج')}</option>
            <option value="untaught" ${state.jmCoverage === 'untaught' ? 'selected' : ''}>${t('Not taught', 'غير مغطاة')}</option>
          </select>
        </div>
        <div class="fd-filter-item">
          <label>${t('Search skill', 'بحث عن مهارة')}</label>
          <input type="text" class="form-control" value="${esc(state.jmSearch)}" placeholder="e.g. SQL" onchange="window.FacultyDashboards.setJm('jmSearch', this.value)">
        </div>
      </div>
    `;

    const kpis = `
      <div class="fd-kpi-grid">
        <div class="fd-kpi-card">
          <span class="fd-kpi-label">${t('Most requested skill', 'أكثر مهارة مطلوبة')}</span>
          <strong class="fd-kpi-val">${esc(topSkill?.skill || '--')}</strong>
          <span class="fd-kpi-sub">${topSkill ? `${topSkill.demand.toFixed(1)}% ${t('of ads', 'من الإعلانات')}` : '--'}</span>
        </div>
        <div class="fd-kpi-card">
          <span class="fd-kpi-label">${t('Biggest gap', 'أكبر فجوة')}</span>
          <strong class="fd-kpi-val">${esc(topGap?.skill || '--')}</strong>
          <span class="fd-kpi-sub">${topGap ? `${t('Gap score', 'درجة الفجوة')}: ${Number(topGap.gap_score).toFixed(1)}` : '--'}</span>
        </div>
        <div class="fd-kpi-card">
          <span class="fd-kpi-label">${t('In demand, not taught', 'مطلوبة وغير مغطاة')}</span>
          <strong class="fd-kpi-val">${untaughtCount} ${t('skills', 'مهارة')}</strong>
          <span class="fd-kpi-sub">${t('Mentioned in 10%+ of ads', 'مذكورة في 10%+ من الوظائف')}</span>
        </div>
        <div class="fd-kpi-card">
          <span class="fd-kpi-label">${t('Cohort ready (Top 10)', 'جاهزية الدفعة (أعلى 10)')}</span>
          <strong class="fd-kpi-val">${top10ReadyAvg.toFixed(0)}%</strong>
          <span class="fd-kpi-sub">${t('Students at 50%+ level', 'نسبة الطلاب بمستوى 50%+')}</span>
        </div>
      </div>
    `;

    const subTabs = `
      <div class="fd-subtabs">
        ${[
          { k: 'demand', lbl: t('Skills in Demand', 'المهارات المطلوبة') },
          { k: 'gaps', lbl: t('Gap Analysis', 'تحليل الفجوات') },
          { k: 'roles', lbl: t('Roles & Heatmap', 'المسارات الوظيفية') },
          { k: 'table', lbl: t('Data Table & CSV', 'جدول البيانات') },
        ]
          .map((tb) => `<button type="button" class="fd-subtab-btn ${state.jmTab === tb.k ? 'active' : ''}" onclick="window.FacultyDashboards.setJm('jmTab', '${tb.k}')">${tb.lbl}</button>`)
          .join('')}
      </div>
    `;

    let tabBody = '';
    if (!filtered.length) {
      tabBody = `<div class="gd-card"><p style="margin:0;color:var(--slate);">${t('No skill matches these filters.', 'لا توجد مهارات مطابقة للفلاتر.')}</p></div>`;
    } else if (state.jmTab === 'demand') {
      const rows = topByDemand.slice(0, state.jmTopN);
      tabBody = `
        <div class="gd-card">
          <div class="chart-header" style="margin-bottom:1rem;">
            <div>
              <h3>${t('Employer Demand vs Cohort Average Level', 'طلب السوق مقابل متوسط مستوى الدفعة')}</h3>
              <p>${t('Blue = Taught in curriculum • Orange = Not taught • Diamond = Cohort average level', 'أزرق = مغطاة بالمناهج • برتقالي = غير مغطاة • المعين = متوسط مستوى الدفعة')}</p>
            </div>
          </div>
          ${rows
            .map((s) => {
              const barColor = s.in_curriculum ? '#257de0' : '#f47230';
              const lvl = Math.min(100, Math.max(0, Number(s.cohort_mean_pct) || 0));
              const dem = Math.min(100, Math.max(0, s.demand));
              return `
                <div class="bar-row">
                  <span class="bar-label" title="${esc(s.skill)}">${esc(s.skill)}</span>
                  <div class="fd-bar-wrap">
                    <div class="fd-bar-fill" style="width:${dem}%;background:${barColor};" title="${t('Demand', 'الطلب')}: ${s.demand.toFixed(1)}%"></div>
                    <span class="fd-diamond" style="left:${lvl}%;" title="${t('Cohort avg level', 'متوسط الدفعة')}: ${lvl.toFixed(1)}%"></span>
                  </div>
                  <span class="bar-val">${s.demand.toFixed(1)}% / ${lvl.toFixed(0)}%</span>
                </div>`;
            })
            .join('')}
        </div>
      `;
    } else if (state.jmTab === 'gaps') {
      const gRows = topByGap.slice(0, Math.min(state.jmTopN, 12));
      const maxGap = Math.max(1, ...gRows.map((x) => Number(x.gap_score) || 0));
      const maxDem = Math.max(20, ...filtered.map((x) => x.demand));
      const pick = allSkills.find((s) => s.skill === state.jmSelectedSkill) || topByGap[0];

      const dots = filtered
        .map((s) => {
          const x = 40 + (s.demand / maxDem) * 420;
          const y = 240 - ((Number(s.cohort_ready_pct) || 0) / 100) * 210;
          const col = s.in_curriculum ? '#257de0' : '#f47230';
          return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="${col}" fill-opacity="0.88" stroke="#0F203C" stroke-width="1"><title>${esc(s.skill)} | Demand: ${s.demand.toFixed(1)}% | Ready: ${Number(s.cohort_ready_pct).toFixed(1)}% | Gap: ${Number(s.gap_score).toFixed(1)}</title></circle>`;
        })
        .join('');

      tabBody = `
        <div class="gd-grid-2">
          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.5rem;">${t('Demand vs Cohort Readiness (%)', 'الطلب مقابل جاهزية الطلاب (%)')}</h4>
            <svg viewBox="0 0 490 280" style="width:100%;height:auto;background:#F8FAFC;border-radius:10px;border:1px solid var(--border);">
              <line x1="40" y1="240" x2="470" y2="240" stroke="#CBD5E1" stroke-width="1"/>
              <line x1="40" y1="20" x2="40" y2="240" stroke="#CBD5E1" stroke-width="1"/>
              <text x="255" y="268" text-anchor="middle" font-size="11" fill="#475569">${t('Demand (% of ads)', 'نسبة الطلب (%)')}</text>
              <text x="14" y="130" text-anchor="middle" font-size="11" fill="#475569" transform="rotate(-90 14 130)">${t('Ready (%)', 'الجاهزية (%)')}</text>
              ${dots}
            </svg>
            <p style="font-size:0.76rem;color:var(--slate);margin-top:0.5rem;">${t('Bottom-right = high demand, few students ready (urgent curriculum/training priority).', 'الزاوية السفلية اليمنى = طلب مرتفع وجاهزية منخفضة (أولوية عاجلة).')}</p>
          </div>
          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Largest Skill Gaps', 'أكبر الفجوات المهارية')}</h4>
            ${gRows
              .map((s) => {
                const w = ((Number(s.gap_score) || 0) / maxGap) * 100;
                const col = s.in_curriculum ? '#257de0' : '#f47230';
                return `
                  <div class="bar-row">
                    <span class="bar-label" title="${esc(s.skill)}">${esc(s.skill)}</span>
                    <div class="bar-track"><div style="width:${w.toFixed(1)}%;height:100%;background:${col};border-radius:999px;"></div></div>
                    <span class="bar-val">${Number(s.gap_score).toFixed(1)}</span>
                  </div>`;
              })
              .join('')}
          </div>
        </div>
        <div class="gd-card">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;">
            <h4 style="color:var(--navy-deep);margin:0;">${t('Inspect Single Skill', 'تحليل مهارة محددة')}</h4>
            <select class="form-control" style="max-width:300px;" onchange="window.FacultyDashboards.setJm('jmSelectedSkill', this.value)">
              ${topByGap.map((s) => `<option value="${esc(s.skill)}" ${pick?.skill === s.skill ? 'selected' : ''}>${esc(s.skill)} (Gap ${Number(s.gap_score).toFixed(1)})</option>`).join('')}
            </select>
          </div>
          ${
            pick
              ? `<div class="fd-kpi-grid" style="margin-bottom:0;">
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Demand (entry level)', 'الطلب (حديثي التخرج)')}</span><strong class="fd-kpi-val">${Number(pick.demand_entry_pct).toFixed(1)}%</strong></div>
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Demand (all levels)', 'الطلب (كل المستويات)')}</span><strong class="fd-kpi-val">${Number(pick.demand_all_pct).toFixed(1)}%</strong></div>
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Cohort average level', 'متوسط مستوى الدفعة')}</span><strong class="fd-kpi-val">${Number(pick.cohort_mean_pct).toFixed(1)}%</strong></div>
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Students ready', 'نسبة الجاهزية')}</span><strong class="fd-kpi-val">${Number(pick.cohort_ready_pct).toFixed(1)}%</strong></div>
                </div>`
              : ''
          }
        </div>
      `;
    } else if (state.jmTab === 'roles') {
      const roles = md.roles || [];
      const roleSkills = md.roleSkills || [];
      const one = roles.find((r) => r.role === state.jmSelectedRole) || roles[0];
      const oneSkills = roleSkills.filter((rs) => rs.role === one?.role).sort((a, b) => b.share - a.share);

      // Heatmap top 14 skills across roles
      const skillSums = new Map();
      for (const rs of roleSkills) skillSums.set(rs.skill, (skillSums.get(rs.skill) || 0) + rs.share);
      const topHeatSkills = [...skillSums.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k]) => k);
      const shareLookup = new Map(roleSkills.map((rs) => [`${rs.role}::${rs.skill}`, rs.share]));

      tabBody = `
        <div class="gd-card">
          <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Role Alignment: Cohort Mean vs Best Student Match (%)', 'توافق الدفعة وأعلى طالب مع كل مسار وظيفي (%)')}</h4>
          ${roles
            .map((r) => {
              const mean = Math.min(100, Number(r.cohort_mean_match) || 0);
              const best = Math.min(100, Number(r.best_student_match) || 0);
              return `
                <div class="bar-row">
                  <span class="bar-label">${esc(r.role)}</span>
                  <div class="fd-bar-wrap">
                    <div class="fd-bar-fill" style="width:${mean}%;background:#257de0;" title="Cohort mean: ${mean.toFixed(1)}%"></div>
                    <span class="fd-diamond" style="left:${best}%;" title="Best student: ${best.toFixed(1)}%"></span>
                  </div>
                  <span class="bar-val">${mean.toFixed(1)}% / ${best.toFixed(0)}%</span>
                </div>`;
            })
            .join('')}
        </div>

        <div class="gd-card">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;">
            <h4 style="color:var(--navy-deep);margin:0;">${t('What Does This Role Ask For?', 'متطلبات المسار الوظيفي')}</h4>
            <select class="form-control" style="max-width:280px;" onchange="window.FacultyDashboards.setJm('jmSelectedRole', this.value)">
              ${roles.map((r) => `<option value="${esc(r.role)}" ${one?.role === r.role ? 'selected' : ''}>${esc(r.role)}</option>`).join('')}
            </select>
          </div>
          ${
            one
              ? `<div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-bottom:0.85rem;">
                  <span class="gd-badge gd-badge-verified">${t('Ads analysed', 'إعلانات محللة')}: ${one.ads_used} (${one.entry_level_ads} entry-level)</span>
                  <span class="gd-badge gd-badge-review">${t('Cohort mean match', 'متوسط التوافق')}: ${Number(one.cohort_mean_match).toFixed(1)}%</span>
                </div>`
              : ''
          }
          ${oneSkills
            .map(
              (s) => `
            <div class="bar-row">
              <span class="bar-label">${esc(s.skill)}</span>
              <div class="bar-track"><div style="width:${Math.min(100, s.share)}%;height:100%;background:#257de0;border-radius:999px;"></div></div>
              <span class="bar-val">${s.share.toFixed(0)}%</span>
            </div>`
            )
            .join('')}
        </div>

        <div class="gd-card" style="overflow-x:auto;">
          <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Roles × Core Skills Heatmap (%)', 'خريطة المهارات الأساسية عبر المسارات (%)')}</h4>
          <table class="fd-heatmap-table">
            <thead>
              <tr>
                <th>${t('Role', 'المسار')}</th>
                ${topHeatSkills.map((sk) => `<th>${esc(sk)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${roles
                .map(
                  (r) => `
                <tr>
                  <td style="font-weight:700;white-space:nowrap;">${esc(r.role)}</td>
                  ${topHeatSkills
                    .map((sk) => {
                      const val = shareLookup.get(`${r.role}::${sk}`);
                      if (val === undefined) return `<td style="color:#CBD5E1;text-align:center;">—</td>`;
                      const alpha = Math.max(0.12, Math.min(0.95, val / 100));
                      const txtColor = alpha > 0.55 ? '#ffffff' : '#0F203C';
                      return `<td style="background:rgba(27,100,190,${alpha.toFixed(2)});color:${txtColor};text-align:center;font-weight:700;">${val.toFixed(0)}%</td>`;
                    })
                    .join('')}
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      tabBody = `
        <div class="gd-card" style="overflow-x:auto;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
            <h4 style="color:var(--navy-deep);margin:0;">${t('Market vs Cohort Skills Table', 'جدول مقارنة مهارات السوق والدفعة')}</h4>
            <button type="button" class="btn btn-outline" onclick="window.FacultyDashboards.exportMarketCsv()"><i class="fas fa-download"></i> ${t('Download CSV', 'تحميل CSV')}</button>
          </div>
          <table class="fd-data-table">
            <thead>
              <tr>
                <th>${t('Skill', 'المهارة')}</th>
                <th>${t('Coverage', 'التغطية')}</th>
                <th>${t('Demand (Entry %)', 'الطلب (حديثي التخرج)')}</th>
                <th>${t('Demand (All %)', 'الطلب (الكل)')}</th>
                <th>${t('Cohort Avg %', 'متوسط الدفعة %')}</th>
                <th>${t('Students Ready %', 'الجاهزية %')}</th>
                <th>${t('Gap Score', 'درجة الفجوة')}</th>
              </tr>
            </thead>
            <tbody>
              ${topByGap
                .map(
                  (s) => `
                <tr>
                  <td><strong>${esc(s.skill)}</strong></td>
                  <td><span class="gd-badge ${s.in_curriculum ? 'gd-badge-verified' : 'gd-badge-review'}">${s.in_curriculum ? t('Taught', 'مغطاة') : t('Not taught', 'غير مغطاة')}</span></td>
                  <td>${Number(s.demand_entry_pct).toFixed(1)}%</td>
                  <td>${Number(s.demand_all_pct).toFixed(1)}%</td>
                  <td>${Number(s.cohort_mean_pct).toFixed(1)}%</td>
                  <td>${Number(s.cohort_ready_pct).toFixed(1)}%</td>
                  <td><strong>${Number(s.gap_score).toFixed(1)}</strong></td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    return filterBar + kpis + subTabs + tabBody;
  }

  function renderStudentGrades() {
    const gd = state.gradesData;
    if (!gd) return '';
    const students = gd.students || [];
    const courses = (gd.courses || []).filter((c) => state.sgYears.includes(Number(c.year)));
    const thr = Number(state.sgRiskThreshold) || 2.0;

    const gpas = students.map((s) => s.gpa);
    const avgGpa = gpas.length ? gpas.reduce((a, b) => a + b, 0) / gpas.length : 0;
    const medGpa = median(gpas);
    const failedAnyPct = students.length ? (students.filter((s) => s.failedCount > 0).length / students.length) * 100 : 0;
    const atRisk = students.filter((s) => s.gpa < thr).sort((a, b) => a.gpa - b.gpa);

    const filterBar = `
      <div class="fd-filter-bar">
        <div class="fd-filter-item">
          <label>${t('Academic Years (Course Views)', 'السنوات الدراسية')}</label>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;padding-top:0.2rem;">
            ${[1, 2, 3, 4]
              .map(
                (y) => `<label style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.8rem;cursor:pointer;">
                  <input type="checkbox" ${state.sgYears.includes(y) ? 'checked' : ''} onchange="window.FacultyDashboards.toggleYear(${y}, this.checked)"> Y${y}
                </label>`
              )
              .join('')}
          </div>
        </div>
        <div class="fd-filter-item">
          <label>${t('At-risk below GPA', 'حد الإنذار الأكاديمي')}: <strong>${thr.toFixed(1)}</strong></label>
          <input type="range" min="1.0" max="3.0" step="0.1" value="${thr}" onchange="window.FacultyDashboards.setSg('sgRiskThreshold', Number(this.value))">
        </div>
        <div class="fd-filter-item" style="justify-content:center;">
          <span class="gd-badge gd-badge-review"><i class="fas fa-user-shield"></i> ${t('Privacy: groups < 5 hidden; IDs only', 'الخصوصية: المجموعات أقل من 5 مخفية')}</span>
        </div>
      </div>
    `;

    const kpis = `
      <div class="fd-kpi-grid" style="grid-template-columns:repeat(auto-fit, minmax(160px, 1fr));">
        <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Students', 'عدد الطلاب')}</span><strong class="fd-kpi-val">${students.length.toLocaleString()}</strong></div>
        <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Average GPA', 'متوسط المعدل')}</span><strong class="fd-kpi-val">${avgGpa.toFixed(2)}</strong><span class="fd-kpi-sub">${t('Median', 'الوسيط')}: ${medGpa.toFixed(2)}</span></div>
        <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Course Pass Rate', 'نسبة النجاح بالمواد')}</span><strong class="fd-kpi-val">${gd.passRatePct}%</strong></div>
        <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Failed >= 1 Course', 'رسوب في مادة+')}</span><strong class="fd-kpi-val">${failedAnyPct.toFixed(0)}%</strong></div>
        <div class="fd-kpi-card"><span class="fd-kpi-label">${t(`Below ${thr.toFixed(1)} GPA`, `أقل من ${thr.toFixed(1)}`)}</span><strong class="fd-kpi-val">${atRisk.length}</strong><span class="fd-kpi-sub">${students.length ? ((atRisk.length / students.length) * 100).toFixed(1) : 0}%</span></div>
      </div>
    `;

    const subTabs = `
      <div class="fd-subtabs">
        ${[
          { k: 'overview', lbl: t('Overview', 'نظرة عامة') },
          { k: 'courses', lbl: t('Courses', 'المقررات الدراسية') },
          { k: 'atRisk', lbl: t('Students at Risk', 'الطلاب المتعثرون') },
          { k: 'lookup', lbl: t('Student Lookup', 'استعلام طالب') },
        ]
          .map((tb) => `<button type="button" class="fd-subtab-btn ${state.sgTab === tb.k ? 'active' : ''}" onclick="window.FacultyDashboards.setSg('sgTab', '${tb.k}')">${tb.lbl}</button>`)
          .join('')}
      </div>
    `;

    let tabBody = '';
    if (state.sgTab === 'overview') {
      // Cumulative GPA histogram (bins of 0.25 from 0..4)
      const bins = Array.from({ length: 16 }, (_, i) => ({ lo: i * 0.25, hi: (i + 1) * 0.25, count: 0 }));
      for (const g of gpas) {
        const idx = Math.min(15, Math.max(0, Math.floor(g / 0.25)));
        bins[idx].count += 1;
      }
      const maxBin = Math.max(1, ...bins.map((b) => b.count));

      const bandColors = { A: '#1b64be', B: '#6aabf1', C: '#b5b9c0', D: '#f4a3a4', F: '#dc3c3d' };

      tabBody = `
        <div class="gd-grid-2">
          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Cumulative GPA Distribution (0.0 – 4.0)', 'توزيع المعدل التراكمي')}</h4>
            <div style="display:flex;align-items:flex-end;gap:4px;height:180px;padding:0.5rem;background:#F8FAFC;border-radius:10px;border:1px solid var(--border);">
              ${bins
                .map((b) => {
                  const h = (b.count / maxBin) * 150;
                  const col = b.hi <= thr ? '#f47230' : '#257de0';
                  return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;" title="GPA ${b.lo.toFixed(2)}–${b.hi.toFixed(2)}: ${b.count} students">
                    <div style="width:100%;height:${h.toFixed(1)}px;background:${col};border-radius:3px 3px 0 0;"></div>
                    <span style="font-size:0.62rem;color:var(--slate);margin-top:3px;">${b.lo % 1 === 0 ? b.lo.toFixed(0) : ''}</span>
                  </div>`;
                })
                .join('')}
            </div>
            <p style="font-size:0.75rem;color:var(--slate);margin-top:0.4rem;">${t(`Orange = below ${thr.toFixed(1)} at-risk threshold • Blue = above threshold`, `برتقالي = أقل من حد الإنذار ${thr.toFixed(1)}`)}</p>
          </div>

          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('GPA by Academic Year (Mean, P25–P75)', 'المعدل حسب السنة الدراسية')}</h4>
            ${(gd.yearlyGpa || [])
              .map(
                (y) => `
              <div class="bar-row">
                <span class="bar-label">${t(`Year ${y.year}`, `السنة ${y.year}`)}</span>
                <div class="bar-track"><div style="width:${((y.mean / 4) * 100).toFixed(1)}%;height:100%;background:#257de0;border-radius:999px;"></div></div>
                <span class="bar-val">${y.mean.toFixed(2)} (${y.p25}–${y.p75})</span>
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="gd-card">
          <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Grade Bands by Year (% A / B / C / D / F)', 'توزيع التقديرات حسب السنة (%)')}</h4>
          ${(gd.gradeBandsByYear || [])
            .map(
              (yb) => `
            <div class="bar-row">
              <span class="bar-label">${t(`Year ${yb.year}`, `السنة ${yb.year}`)}</span>
              <div style="flex:1;height:20px;display:flex;border-radius:6px;overflow:hidden;border:1px solid var(--border);">
                ${['A', 'B', 'C', 'D', 'F']
                  .map((k) => `<div style="width:${yb[k]}%;background:${bandColors[k]};" title="Grade ${k}: ${yb[k]}%"></div>`)
                  .join('')}
              </div>
              <span class="bar-val" style="min-width:120px;font-size:0.72rem;">A:${yb.A}% F:${yb.F}%</span>
            </div>`
            )
            .join('')}
        </div>
      `;
    } else if (state.sgTab === 'courses') {
      const hardest = [...courses].sort((a, b) => b.failRatePct - a.failRatePct).slice(0, 12);
      const maxFail = Math.max(5, ...hardest.map((c) => c.failRatePct));
      const pick = courses.find((c) => c.courseId === state.sgSelectedCourse) || courses[0];

      tabBody = `
        <div class="gd-grid-2">
          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Hardest Courses (Failure Rate %)', 'أصعب المقررات (نسبة الرسوب %)')}</h4>
            ${hardest
              .map(
                (c) => `
              <div class="bar-row">
                <span class="bar-label" title="${esc(c.courseName)}">Y${c.year} · ${esc(c.courseName)}</span>
                <div class="bar-track"><div style="width:${((c.failRatePct / maxFail) * 100).toFixed(1)}%;height:100%;background:#f47230;border-radius:999px;"></div></div>
                <span class="bar-val">${c.failRatePct}%</span>
              </div>`
              )
              .join('')}
          </div>

          <div class="gd-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.85rem;">
              <h4 style="color:var(--navy-deep);margin:0;">${t('Course Detail', 'تفاصيل المقرر')}</h4>
              <select class="form-control" style="max-width:260px;" onchange="window.FacultyDashboards.setSg('sgSelectedCourse', this.value)">
                ${courses.map((c) => `<option value="${esc(c.courseId)}" ${pick?.courseId === c.courseId ? 'selected' : ''}>Y${c.year} · ${esc(c.courseName)}</option>`).join('')}
              </select>
            </div>
            ${
              pick
                ? `<div class="fd-kpi-grid" style="grid-template-columns:1fr 1fr 1fr;margin-bottom:0.75rem;">
                    <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Avg Mark', 'متوسط الدرجة')}</span><strong class="fd-kpi-val">${pick.meanMark}</strong></div>
                    <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Median', 'الوسيط')}</span><strong class="fd-kpi-val">${pick.medianMark}</strong></div>
                    <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Failed %', 'الرسوب %')}</span><strong class="fd-kpi-val">${pick.failRatePct}%</strong></div>
                  </div>
                  <p style="font-size:0.78rem;color:var(--slate);margin:0;">${t('Cohort records analysed', 'السجلات المحللة')}: <strong>${pick.n}</strong></p>`
                : ''
            }
          </div>
        </div>
      `;
    } else if (state.sgTab === 'atRisk') {
      const failBuckets = [0, 1, 2, 3].map((k) => ({
        lbl: k === 3 ? '3+' : String(k),
        cnt: students.filter((s) => (k === 3 ? s.failedCount >= 3 : s.failedCount === k)).length,
      }));
      const maxBucket = Math.max(1, ...failBuckets.map((b) => b.cnt));

      tabBody = `
        <div class="gd-grid-2">
          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Failed Courses per Student', 'عدد المواد الراسبة لكل طالب')}</h4>
            ${failBuckets
              .map(
                (b) => `
              <div class="bar-row">
                <span class="bar-label">${b.lbl} ${t('failed', 'راسبة')}</span>
                <div class="bar-track"><div style="width:${((b.cnt / maxBucket) * 100).toFixed(1)}%;height:100%;background:#257de0;border-radius:999px;"></div></div>
                <span class="bar-val">${b.cnt}</span>
              </div>`
              )
              .join('')}
          </div>

          <div class="gd-card" style="overflow-x:auto;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
              <h4 style="color:var(--navy-deep);margin:0;">${t(`${atRisk.length} Students Below ${thr.toFixed(1)} GPA`, `${atRisk.length} طالب أقل من ${thr.toFixed(1)}`)}</h4>
              <button type="button" class="btn btn-outline" onclick="window.FacultyDashboards.exportAtRiskCsv()"><i class="fas fa-download"></i> ${t('Download CSV', 'تحميل CSV')}</button>
            </div>
            ${
              atRisk.length === 0
                ? `<p style="color:var(--slate);font-size:0.84rem;">${t('No student is below this GPA threshold.', 'لا يوجد طلاب تحت هذا المعدل.')}</p>`
                : `<div style="max-height:320px;overflow-y:auto;">
                    <table class="fd-data-table">
                      <thead><tr><th>ID</th><th>GPA</th><th>${t('Failed', 'رسوب')}</th><th>${t('Y1→Y4', 'التغير')}</th><th>${t('Weakest Courses', 'أضعف المواد')}</th></tr></thead>
                      <tbody>
                        ${atRisk
                          .slice(0, 100)
                          .map(
                            (s) => `
                          <tr>
                            <td><strong>${esc(s.studentId)}</strong></td>
                            <td>${s.gpa.toFixed(2)}</td>
                            <td>${s.failedCount}</td>
                            <td>${s.gpaChange !== null ? (s.gpaChange >= 0 ? '+' : '') + s.gpaChange.toFixed(2) : '—'}</td>
                            <td style="font-size:0.75rem;">${esc((s.weakestCourses || []).join(', '))}</td>
                          </tr>`
                          )
                          .join('')}
                      </tbody>
                    </table>
                  </div>`
            }
          </div>
        </div>
      `;
    } else {
      const l = state.sgLookupData;
      tabBody = `
        <div class="gd-card">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.75rem;margin-bottom:1rem;">
            <h4 style="color:var(--navy-deep);margin:0;">${t('Single-Student Academic Lookup', 'استعلام أكاديمي لطالب محدد')}</h4>
            <select class="form-control" style="max-width:260px;" onchange="window.FacultyDashboards.lookupStudent(this.value)">
              ${students.map((s) => `<option value="${esc(s.studentId)}" ${state.sgLookupStudentId === s.studentId ? 'selected' : ''}>${esc(s.studentId)} (GPA ${s.gpa.toFixed(2)})</option>`).join('')}
            </select>
          </div>
          ${
            l
              ? `<div class="fd-kpi-grid" style="grid-template-columns:repeat(auto-fit, minmax(160px, 1fr));margin-bottom:1rem;">
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Cumulative GPA', 'المعدل التراكمي')}</span><strong class="fd-kpi-val">${l.gpa.toFixed(2)}</strong></div>
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Position in Cohort', 'الترتيب بالدفعة')}</span><strong class="fd-kpi-val">Top ${l.topPct}%</strong></div>
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Courses Failed', 'المواد الراسبة')}</span><strong class="fd-kpi-val">${l.failedCount}</strong></div>
                  <div class="fd-kpi-card"><span class="fd-kpi-label">${t('Grade Standing', 'التقدير')}</span><strong class="fd-kpi-val" style="font-size:1rem;">${esc(l.gradeLabel)}</strong></div>
                </div>
                <div style="max-height:360px;overflow-y:auto;">
                  ${(l.courses || [])
                    .map(
                      (c) => `
                    <div class="bar-row">
                      <span class="bar-label" title="${esc(c.courseName)}">Y${c.year} · ${esc(c.courseName)}</span>
                      <div class="fd-bar-wrap">
                        <div class="fd-bar-fill" style="width:${Math.min(100, c.mark)}%;background:${c.mark < 50 ? '#dc3c3d' : '#257de0'};" title="Student: ${c.mark}"></div>
                        <span class="fd-diamond" style="left:${Math.min(100, c.cohortAvg)}%;" title="Cohort avg: ${c.cohortAvg}"></span>
                      </div>
                      <span class="bar-val">${c.mark} / ${c.cohortAvg}</span>
                    </div>`
                    )
                    .join('')}
                </div>`
              : `<p style="color:var(--slate);">${t('Select a student to view course-by-course performance.', 'اختر طالباً لعرض أدائه مقارنة بمتوسط الدفعة.')}</p>`
          }
        </div>
      `;
    }

    return filterBar + kpis + subTabs + tabBody;
  }

  function render() {
    const root = document.getElementById('facultyDashboardsRoot');
    if (!root) return;

    const switcher = `
      <div class="section-header" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:1rem;">
        <div>
          <h2><i class="fas fa-chart-line"></i> ${t('Egyptian Tech Market & Cohort Dashboards', 'لوحات تحليل سوق العمل وأداء الدفعة')}</h2>
          <p>${t('Interactive faculty & student analytics across 169 market jobs, 77 skills, and 1,000+ student transcripts.', 'تحليلات تفاعلية شاملة لسوق العمل المصري ودرجات الطلاب والمقررات.')}</p>
        </div>
        <div class="gd-subnav" style="margin-bottom:0;">
          <button type="button" class="gd-subnav-btn ${state.activeDashboard === 'jobMarket' ? 'active' : ''}" onclick="window.FacultyDashboards.setDashboard('jobMarket')">
            <i class="fas fa-briefcase"></i> <span>${t('Job Market Dashboard', 'لوحة سوق العمل')}</span>
          </button>
          <button type="button" class="gd-subnav-btn ${state.activeDashboard === 'studentGrades' ? 'active' : ''}" onclick="window.FacultyDashboards.setDashboard('studentGrades')">
            <i class="fas fa-graduation-cap"></i> <span>${t('Student Grades Dashboard', 'لوحة درجات الطلاب')}</span>
          </button>
        </div>
      </div>
      ${state.error ? `<div class="gd-disclaimer" style="background:#FEE2E2;border-color:#EF4444;color:#991B1B;">${esc(state.error)}</div>` : ''}
    `;

    const body = state.activeDashboard === 'jobMarket' ? renderJobMarket() : renderStudentGrades();
    root.innerHTML = switcher + body;
  }

  window.FacultyDashboards = {
    async init() {
      const root = document.getElementById('facultyDashboardsRoot');
      if (!root) return;
      root.innerHTML = `<p class="text-muted" style="padding:2rem;text-align:center;"><i class="fas fa-spinner fa-spin"></i> Loading dashboards...</p>`;
      state.error = null;
      try {
        if (state.activeDashboard === 'jobMarket') {
          await ensureMarketData();
        } else {
          await ensureGradesData();
          if (state.sgTab === 'lookup' && !state.sgLookupData) {
            await loadStudentLookup(state.sgLookupStudentId);
          }
        }
        render();
      } catch (err) {
        state.error = err.message;
        render();
      }
    },
    async setDashboard(dash) {
      state.activeDashboard = dash;
      await this.init();
    },
    setJm(k, v) {
      state[k] = v;
      render();
    },
    setSg(k, v) {
      state[k] = v;
      if (k === 'sgTab' && v === 'lookup' && !state.sgLookupData) {
        loadStudentLookup(state.sgLookupStudentId).then(render);
        return;
      }
      render();
    },
    toggleYear(y, checked) {
      const set = new Set(state.sgYears);
      if (checked) set.add(y);
      else if (set.size > 1) set.delete(y);
      state.sgYears = [...set].sort();
      render();
    },
    async lookupStudent(sid) {
      await loadStudentLookup(sid);
      render();
    },
    exportMarketCsv() {
      const md = state.marketData;
      if (!md) return;
      const rows = (md.skills || []).map((s) => [
        s.skill,
        s.in_curriculum ? 'Taught in curriculum' : 'Not taught',
        s.demand_entry_pct,
        s.demand_all_pct,
        s.cohort_mean_pct,
        s.cohort_ready_pct,
        s.gap_score,
      ]);
      downloadCsv(
        'sadat_skill_gaps.csv',
        ['Skill', 'Coverage', 'Demand_entry%', 'Demand_all%', 'Cohort_level%', 'Cohort_ready%', 'Gap_score'],
        rows
      );
    },
    exportAtRiskCsv() {
      const gd = state.gradesData;
      if (!gd) return;
      const thr = Number(state.sgRiskThreshold) || 2.0;
      const atRisk = (gd.students || []).filter((s) => s.gpa < thr).sort((a, b) => a.gpa - b.gpa);
      downloadCsv(
        'sadat_students_at_risk.csv',
        ['Student_ID', 'GPA', 'Failed', 'GPA_change_Y1_to_Y4', 'Weakest_courses'],
        atRisk.map((s) => [s.studentId, s.gpa.toFixed(2), s.failedCount, s.gpaChange ?? '', (s.weakestCourses || []).join(', ')])
      );
    },
  };
})();
