/**
 * Sadat Academy Career Intelligence — Graduate Development Hub
 * Integrates:
 *   1. AI-Assisted CV Builder
 *   2. Academic Document Scanner (OCR)
 *   3. Reference Letters & Recommendations
 *   4. IQ & Logical Reasoning (Mensa IQ Challenge)
 *   5. Personality & Cognitive Preferences (Sakinorva)
 */
(function () {
  const API_BASE = '/api/v1';

  const state = {
    activeTool: 'cvBuilder',
    loading: false,
    error: null,
    // CV Builder
    cvList: [],
    activeCvId: null,
    cvTitle: 'Sadat Graduate CV',
    cvData: null,
    cvProvenance: null,
    cvTargetJobId: '',
    cvAiResult: null,
    cvExportResult: null,
    // OCR
    ocrStatus: null,
    ocrScans: [],
    activeScan: null,
    ocrDocType: 'english_certificate',
    // Reference Letters
    refAuthors: [],
    refRequests: [],
    refIsReviewer: false,
    selectedLetter: null,
    selectedLetterEvents: [],
    // Self Assessments (Mensa / Sakinorva)
    selfAssessments: [],
  };

  function getStudentId() {
    return window.getPortalContext ? window.getPortalContext().studentId : 'SAD20260001';
  }

  function getEval() {
    return window.getPortalContext ? window.getPortalContext().evaluation : null;
  }

  function isAr() {
    return window.I18N && window.I18N.currentLocale === 'ar';
  }

  function t(en, ar) {
    return isAr() ? ar : en;
  }

  function apiUrl(path) {
    const sep = path.includes('?') ? '&' : '?';
    return `${API_BASE}${path}${sep}studentId=${encodeURIComponent(getStudentId())}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function apiJson(path, opts = {}) {
    const res = await fetch(apiUrl(path), {
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data.error || `Request failed (${res.status})`;
      const err = new Error(msg);
      err.problems = data.problems;
      throw err;
    }
    return data;
  }

  // -------------------------------------------------------------------------
  // Hub Shell & Navigation
  // -------------------------------------------------------------------------
  function renderShell(innerHtml) {
    const root = document.getElementById('graduateDevRoot');
    if (!root) return;

    const tools = [
      { key: 'cvBuilder', icon: 'fa-file-lines', label: t('AI CV Builder', 'منشئ السيرة الذاتية الذكي') },
      { key: 'referenceLetters', icon: 'fa-envelope-open-text', label: t('Reference Letters', 'خطابات التوصية') },
      { key: 'iqReasoning', icon: 'fa-brain', label: t('IQ & Logical Reasoning', 'اختبار الذكاء والتفكير المنطقي') },
      { key: 'personalityCognitive', icon: 'fa-user-astronaut', label: t('Personality & Cognitive', 'الشخصية والوظائف الإدراكية') },
      { key: 'efsetEnglish', icon: 'fa-language', label: t('English Level (EF SET)', 'تحديد مستوى الإنجليزية (EF SET)') },
    ];

    root.innerHTML = `
      <div class="section-header">
        <h2><i class="fas fa-compass"></i> ${t('Graduate Development Hub', 'مركز تطوير الخريجين المتكامل')}</h2>
        <p>${t(
          'Prepare your ATS-safe CV, scan academic documents, request reference letters, and explore analytical & cognitive frameworks.',
          'أنشئ سيرتك الذاتية المتوافقة مع أنظمة التوظيف، وامسح وثائقك الأكاديمية، واطلب خطابات التوصية، واستكشف قدراتك.'
        )}</p>
      </div>

      <div class="gd-subnav" role="tablist">
        ${tools
          .map(
            (tl) => `
          <button type="button" class="gd-subnav-btn ${state.activeTool === tl.key ? 'active' : ''}"
            onclick="window.GraduateDev.setTool('${tl.key}')">
            <i class="fas ${tl.icon}"></i>
            <span>${tl.label}</span>
          </button>`
          )
          .join('')}
      </div>

      ${state.error ? `<div class="gd-disclaimer" style="background:#FEE2E2;border-color:#EF4444;color:#991B1B;">${esc(state.error)}</div>` : ''}
      <div id="gdToolContent">${innerHtml}</div>
    `;
  }

  // -------------------------------------------------------------------------
  // 1. AI CV BUILDER
  // -------------------------------------------------------------------------
  async function loadCvBuilder(forcePrefill = false) {
    const [listRes, prefillRes] = await Promise.all([
      apiJson('/cv'),
      !state.cvData || forcePrefill ? apiJson('/cv/prefill') : Promise.resolve(null),
    ]);
    state.cvList = listRes.cvs || [];
    if (prefillRes) {
      state.cvProvenance = prefillRes.provenance;
      if (!state.cvData || forcePrefill) {
        state.cvData = JSON.parse(JSON.stringify(prefillRes.prefilledCv));
        state.activeCvId = null;
        state.cvTitle = `${prefillRes.prefilledCv.personal?.full_name || 'Graduate'} CV`;
      }
    }
  }

  function toMonthVal(val) {
    const m = String(val ?? '').match(/^(\d{4})-(\d{2})/);
    return m ? `${m[1]}-${m[2]}` : '';
  }

  function parseSocialLink(rawUrl, platform) {
    const original = String(rawUrl ?? '').trim();
    if (!original) return null;
    const href = /^https?:\/\//i.test(original) ? original : `https://${original}`;
    try {
      const parsed = new URL(href);
      const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (platform === 'linkedin' && host.endsWith('linkedin.com')) {
        if (segments.length >= 2 && ['in', 'pub', 'company'].includes(segments[0].toLowerCase())) {
          return {
            platform: 'linkedin',
            url: original,
            href: parsed.href,
            displayText: `linkedin.com/${segments[0].toLowerCase()}/${segments[1]}`,
          };
        }
      }
      if (platform === 'github' && host.endsWith('github.com')) {
        if (segments.length >= 1) {
          return {
            platform: 'github',
            url: original,
            href: parsed.href,
            displayText: `github.com/${segments[0]}`,
          };
        }
      }
      const cleanPath = segments.join('/');
      return {
        platform: platform || 'web',
        url: original,
        href: parsed.href,
        displayText: cleanPath ? `${host}/${cleanPath}` : host,
      };
    } catch (_) {
      return {
        platform: platform || 'web',
        url: original,
        href,
        displayText: original,
      };
    }
  }

  function hasText(v) {
    return String(v ?? '').trim().length > 0;
  }

  function sortByDateDesc(items) {
    const keyOf = (item) => {
      if (!item) return '';
      if (item.current) return '9999-99';
      return String(item.end || item.date || item.start || '').trim();
    };
    return [...(items || [])].sort((a, b) => keyOf(b).localeCompare(keyOf(a)));
  }

  function resolveSocialFromPersonal(p, platform) {
    if (!p) return null;
    if (platform === 'linkedin') {
      const customUser = String(p.linkedin_username || '').trim().replace(/^@/, '');
      const parsed = hasText(p.linkedin) ? parseSocialLink(p.linkedin, 'linkedin') : null;
      if (customUser) {
        const cleanHandle = customUser.replace(/^in\//i, '').replace(/\/+$/, '');
        return {
          platform: 'linkedin',
          url: parsed ? parsed.url : `https://www.linkedin.com/in/${cleanHandle}`,
          href: parsed ? parsed.href : `https://www.linkedin.com/in/${cleanHandle}`,
          displayText: customUser,
        };
      }
      return parsed;
    }
    if (platform === 'github') {
      const customUser = String(p.github_username || '').trim().replace(/^@/, '');
      const parsed = hasText(p.github) ? parseSocialLink(p.github, 'github') : null;
      if (customUser) {
        const cleanHandle = customUser.replace(/\/+$/, '');
        return {
          platform: 'github',
          url: parsed ? parsed.url : `https://github.com/${cleanHandle}`,
          href: parsed ? parsed.href : `https://github.com/${cleanHandle}`,
          displayText: customUser,
        };
      }
      return parsed;
    }
    return null;
  }

  function normalizeHref(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    return /^https?:\/\//i.test(s) ? s : `https://${s}`;
  }

  function formatTrimmedUrl(rawUrl) {
    const href = normalizeHref(rawUrl);
    if (!href) return '';
    try {
      const parsed = new URL(href);
      const host = parsed.hostname.replace(/^www\./i, '');
      const path = parsed.pathname.replace(/\/+$/, '');
      const combined = `${host}${path}`;
      return combined.length > 56 ? `${combined.slice(0, 53)}...` : combined;
    } catch (_) {
      const fallback = String(rawUrl || '').trim();
      return fallback.length > 56 ? `${fallback.slice(0, 53)}...` : fallback;
    }
  }

  function renderSourceLink(rawUrl) {
    const href = normalizeHref(rawUrl);
    if (!href) return '';
    const display = formatTrimmedUrl(rawUrl);
    return `<div class="cv-preview-source-wrap"><a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="cv-preview-source-link" title="${esc(href)}">${esc(display)}</a></div>`;
  }

  function cleanCvForPayload(cv) {
    const clone = JSON.parse(JSON.stringify(cv || {}));
    if (clone.personal) {
      const li = resolveSocialFromPersonal(clone.personal, 'linkedin');
      const gh = resolveSocialFromPersonal(clone.personal, 'github');
      if (li && !hasText(clone.personal.linkedin)) clone.personal.linkedin = li.href;
      if (gh && !hasText(clone.personal.github)) clone.personal.github = gh.href;
    }
    clone.education = sortByDateDesc((clone.education || []).filter(
      (e) => hasText(e.degree) || hasText(e.field) || hasText(e.institution) || hasText(e.start) || hasText(e.end) || hasText(e.gpa)
    ));
    clone.experience = sortByDateDesc((clone.experience || []).filter(
      (ex) => hasText(ex.title) || hasText(ex.company) || hasText(ex.start) || hasText(ex.end) || ex.current || (ex.bullets || []).some(hasText)
    ));
    clone.courses = sortByDateDesc((clone.courses || []).filter(
      (c) => hasText(c.name) || hasText(c.provider) || hasText(c.date)
    ));
    clone.projects = sortByDateDesc((clone.projects || []).filter(
      (pr) => hasText(pr.name) || (pr.technologies || []).some(hasText) || (pr.bullets || []).some(hasText)
    ));
    clone.skills = (clone.skills || []).filter((g) => (g.items || []).some(hasText));
    clone.languages = (clone.languages || []).filter((l) => hasText(l.language));
    return clone;
  }

  function renderCvPreview(cv) {
    if (!cv) return '';
    const p = cv.personal || {};
    const edu = sortByDateDesc((cv.education || []).filter(
      (e) => hasText(e.degree) || hasText(e.field) || hasText(e.institution) || hasText(e.start) || hasText(e.end) || hasText(e.gpa)
    ));
    const exp = sortByDateDesc((cv.experience || []).filter(
      (ex) => hasText(ex.title) || hasText(ex.company) || hasText(ex.start) || hasText(ex.end) || ex.current || (ex.bullets || []).some(hasText)
    ));
    const courses = sortByDateDesc((cv.courses || []).filter(
      (c) => hasText(c.name) || hasText(c.provider) || hasText(c.date)
    ));
    const proj = sortByDateDesc((cv.projects || []).filter(
      (pr) => hasText(pr.name) || (pr.technologies || []).some(hasText) || (pr.bullets || []).some(hasText)
    ));
    const skills = (cv.skills || []).filter((g) => (g.items || []).some(hasText));
    const certs = (cv.certifications || []).filter((c) => hasText(c.name) || hasText(c.issuer) || hasText(c.date));
    const langs = (cv.languages || []).filter((l) => hasText(l.language));
    const custom = (cv.custom_sections || []).filter((cs) => hasText(cs.title) && (cs.entries || []).length > 0);
    const tpl = cv.options?.template || 'modern';
    const layout = cv.options?.layout || 'graduate';
    const fmtRange = (s, e, suf) => {
      const startStr = String(s || '').trim();
      const endStr = String(e || '').trim();
      if (!startStr && !endStr) return '';
      const sep = startStr && endStr ? ' – ' : '';
      const txt = `${esc(startStr)}${sep}${endStr ? esc(suf || '') + esc(endStr) : ''}`.trim();
      return tpl === 'europass' ? `[${txt}]` : `(${txt})`;
    };

    const secSummary = hasText(cv.summary)
      ? `<div class="gd-cv-preview-section"><h4>${t('Summary', 'الملخص المهني')}</h4><p>${esc(cv.summary)}</p></div>`
      : '';

    const secEdu = edu.length
      ? `<div class="gd-cv-preview-section"><h4>${t('Education', 'التعليم')}</h4>${edu
          .map(
            (e) =>
              `<div style="margin-bottom:0.4rem;"><strong>${esc(e.degree || '')} ${hasText(e.field) ? 'in ' + esc(e.field) : ''}</strong>${hasText(e.institution) ? ' — ' + esc(e.institution) : ''} <span style="color:var(--slate);font-size:0.78rem;">${fmtRange(e.start, e.end, e.expected ? 'Expected ' : '')} ${hasText(e.gpa) ? '• GPA: ' + esc(e.gpa) : ''}</span>${renderSourceLink(e.link)}</div>`
          )
          .join('')}</div>`
      : '';

    const secSkills = skills.length
      ? `<div class="gd-cv-preview-section"><h4>${t('Skills', 'المهارات')}</h4>${skills
          .map((g) => `<div><strong>${esc(g.group)}:</strong> ${(g.items || []).filter(hasText).map(esc).join(', ')}</div>`)
          .join('')}</div>`
      : '';

    const secExp = exp.length
      ? `<div class="gd-cv-preview-section"><h4>${t('Experience', 'الخبرات')}</h4>${exp
          .map(
            (ex) =>
              `<div style="margin-bottom:0.5rem;"><strong>${esc(ex.title || '')}</strong>${hasText(ex.company) ? ' — ' + esc(ex.company) : ''} <span style="font-size:0.78rem;color:var(--slate);">${fmtRange(ex.start, ex.current ? 'Present' : ex.end, '')}</span>${renderSourceLink(ex.link)}${(ex.bullets || []).filter(hasText).length ? `<ul style="padding-left:1.1rem;margin-top:0.2rem;">${(ex.bullets || []).filter(hasText).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`
          )
          .join('')}</div>`
      : '';

    const secProj = proj.length
      ? `<div class="gd-cv-preview-section"><h4>${t('Projects', 'المشاريع')}</h4>${proj
          .map(
            (pr) =>
              `<div style="margin-bottom:0.5rem;"><strong>${esc(pr.name || '')}</strong> ${(pr.technologies || []).filter(hasText).length ? `<span style="font-size:0.78rem;color:var(--slate);">[${(pr.technologies || []).filter(hasText).map(esc).join(', ')}]</span>` : ''} <span style="font-size:0.78rem;color:var(--slate);">${fmtRange(pr.start, pr.end, '')}</span>${renderSourceLink(pr.link)}${(pr.bullets || []).filter(hasText).length ? `<ul style="padding-left:1.1rem;margin-top:0.2rem;">${(pr.bullets || []).filter(hasText).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}</div>`
          )
          .join('')}</div>`
      : '';

    const secCerts = certs.length
      ? `<div class="gd-cv-preview-section"><h4>${t('Certifications', 'الشهادات')}</h4>${certs
          .map((c) => `<div>${esc(c.name || '')} ${hasText(c.issuer) ? '— ' + esc(c.issuer) : ''} ${hasText(c.date) ? `<span style="color:var(--slate);font-size:0.78rem;">(${esc(c.date)})</span>` : ''}${renderSourceLink(c.link)}</div>`)
          .join('')}</div>`
      : '';

    const secCourses = courses.length
      ? `<div class="gd-cv-preview-section"><h4>${t('Courses & Training', 'الدورات التدريبية')}</h4>${courses
          .map((c) => `<div style="margin-bottom:0.25rem;"><strong>${esc(c.name || '')}</strong>${hasText(c.provider) ? ' — ' + esc(c.provider) : ''} ${hasText(c.date) ? `<span style="color:var(--slate);font-size:0.78rem;">(${esc(c.date)})</span>` : ''}${renderSourceLink(c.link)}</div>`)
          .join('')}</div>`
      : '';

    const secLangs =
      langs.length || hasText(cv.mother_tongue)
        ? `<div class="gd-cv-preview-section"><h4>${t('Languages', 'اللغات')}</h4><div>${hasText(cv.mother_tongue) ? `Mother tongue: ${esc(cv.mother_tongue)}. ` : ''}${langs.map((l) => `${esc(l.language)} (${esc(l.overall || 'B2')})`).join(', ')}</div></div>`
        : '';

    const secCustom = custom
      .map(
        (cs) =>
          `<div class="gd-cv-preview-section"><h4>${esc(cs.title)}</h4>${(cs.entries || [])
            .map((en) => `<div><strong>${esc(en.heading)}</strong> ${hasText(en.subheading) ? '— ' + esc(en.subheading) : ''}</div>`)
            .join('')}</div>`
      )
      .join('');

    const orderedBody =
      layout === 'experienced'
        ? [secSummary, secExp, secSkills, secProj, secEdu, secCerts, secCourses, secLangs, secCustom].join('')
        : [secSummary, secEdu, secSkills, secProj, secExp, secCerts, secCourses, secLangs, secCustom].join('');

    const li = resolveSocialFromPersonal(p, 'linkedin');
    const gh = resolveSocialFromPersonal(p, 'github');
    const contactParts = [
      hasText(p.email) ? `<a href="mailto:${esc(p.email)}" class="cv-contact-link"><i class="fas fa-envelope cv-social-icon"></i> ${esc(p.email)}</a>` : '',
      hasText(p.phone) ? `<span class="cv-contact-link"><i class="fas fa-phone cv-social-icon"></i> ${esc(p.phone)}</span>` : '',
      [p.city, p.country].filter(hasText).length ? `<span class="cv-contact-link"><i class="fas fa-location-dot cv-social-icon"></i> ${esc([p.city, p.country].filter(hasText).join(', '))}</span>` : '',
      li ? `<a href="${esc(li.href)}" target="_blank" rel="noopener noreferrer" class="cv-contact-link"><i class="fa-brands fa-linkedin cv-social-icon cv-icon-linkedin"></i> ${esc(li.displayText)}</a>` : '',
      gh ? `<a href="${esc(gh.href)}" target="_blank" rel="noopener noreferrer" class="cv-contact-link"><i class="fa-brands fa-github cv-social-icon cv-icon-github"></i> ${esc(gh.displayText)}</a>` : '',
    ].filter(Boolean);

    return `
      <div class="gd-cv-preview cv-tpl-${esc(tpl)}" dir="${cv.options?.language === 'ar' ? 'rtl' : 'ltr'}">
        <div class="cv-preview-header">
          <h3>${esc(p.full_name || 'Graduate Name')}</h3>
          ${hasText(cv.headline) ? `<div class="cv-preview-headline" style="color: var(--ocean-blue); font-weight: 700; font-size: 0.92rem;">${esc(cv.headline)}</div>` : ''}
          ${contactParts.length ? `<div class="cv-preview-contact" style="font-size: 0.78rem; color: var(--slate); margin-top: 0.3rem;">${contactParts.join(' • ')}</div>` : ''}
        </div>
        <div class="cv-preview-body">
          ${orderedBody}
        </div>
      </div>
    `;
  }

  function renderCvAiModal(cv) {
    if (!state.cvAiModalOpen || !state.cvAiResult) return '';
    const res = state.cvAiResult;
    const action = state.cvAiAction;
    const currentSkills = (cv.skills || []).flatMap((g) => g.items || []).filter(hasText);

    let title = t('AI Assistant Output', 'مخرجات المساعد الذكي');
    let bodyHtml = '';
    let footerHtml = `<button type="button" class="btn btn-outline" onclick="window.GraduateDev.closeCvAiModal()">${t('Close', 'إغلاق')}</button>`;

    if (action === 'summary' || res.suggestion !== undefined) {
      title = t('AI Summary Comparison', 'مقارنة الملخص المهني المقترح');
      bodyHtml = `
        <div class="cv-ai-compare-grid">
          <div class="cv-ai-compare-box">
            <h5><i class="fas fa-pen"></i> ${t('Your Current Summary', 'الملخص المكتوب حالياً')}</h5>
            <p>${hasText(cv.summary) ? esc(cv.summary) : `<span style="color:var(--slate);font-style:italic;">${t('Nothing written yet.', 'لم تتم كتابة ملخص بعد.')}</span>`}</p>
          </div>
          <div class="cv-ai-compare-box cv-ai-suggested">
            <h5><i class="fas fa-wand-magic-sparkles"></i> ${t('AI Suggested Summary', 'الملخص المقترح من الذكاء الاصطناعي')}</h5>
            <p>${esc(res.suggestion || '')}</p>
          </div>
        </div>
      `;
      footerHtml = `
        <button type="button" class="btn btn-outline" onclick="window.GraduateDev.closeCvAiModal()">${t('Keep Current (Do Not Use)', 'الاحتفاظ بالحالي')}</button>
        <button type="button" class="btn btn-primary" onclick="window.GraduateDev.applyAiSummary()"><i class="fas fa-check"></i> ${t('Use AI Summary', 'اعتماد المقترح')}</button>
      `;
    } else if (action === 'skills_organize' || res.recommendedToAdd !== undefined) {
      title = t('AI Verified Skills Comparison', 'مقارنة المهارات الموثقة المقترحة');
      const recAdd = res.recommendedToAdd || [];
      const gaps = res.gapsDoNotClaim || [];
      bodyHtml = `
        <div class="cv-ai-compare-grid">
          <div class="cv-ai-compare-box">
            <h5><i class="fas fa-list"></i> ${t('Your Current Skills', 'مهاراتك الحالية')}</h5>
            ${currentSkills.length ? `<div class="cv-ai-tag-list">${currentSkills.map((s) => `<span class="cv-ai-tag">${esc(s)}</span>`).join('')}</div>` : `<p style="color:var(--slate);font-style:italic;">${t('No skills added yet.', 'لا توجد مهارات مضافة بعد.')}</p>`}
          </div>
          <div class="cv-ai-compare-box cv-ai-suggested">
            <h5><i class="fas fa-check-double"></i> ${t('AI Verified Skills to Add', 'مهارات موثقة مقترحة للإضافة')}</h5>
            ${
              recAdd.length
                ? `<div style="display:flex;flex-direction:column;gap:0.35rem;">${recAdd
                    .map(
                      (s) =>
                        `<label style="display:flex;align-items:center;gap:0.45rem;font-size:0.84rem;cursor:pointer;"><input type="checkbox" class="cv-ai-skill-chk" value="${esc(s)}" checked> <span>${esc(s)}</span></label>`
                    )
                    .join('')}</div>`
                : `<p style="color:var(--slate);font-size:0.84rem;">${t('All verified skills are already included in your CV.', 'جميع مهاراتك الموثقة مضافة بالفعل.')}</p>`
            }
          </div>
        </div>
        ${
          gaps.length
            ? `<div style="margin-top:0.85rem;padding:0.75rem;background:#FEF2F2;border:1px solid #FECACA;border-radius:var(--radius-md);font-size:0.82rem;color:#991B1B;">
                <strong><i class="fas fa-triangle-exclamation"></i> ${t('Skill Gaps (Do NOT Claim Yet):', 'فجوات مهارية (لا تُضاف للسيرة قبل التوثيق):')}</strong> ${gaps.map(esc).join(', ')}
              </div>`
            : ''
        }
      `;
      footerHtml = `
        <button type="button" class="btn btn-outline" onclick="window.GraduateDev.closeCvAiModal()">${t('Keep Current (Do Not Add)', 'إغلاق بدون إضافة')}</button>
        ${recAdd.length ? `<button type="button" class="btn btn-primary" onclick="window.GraduateDev.applyAiSkills()"><i class="fas fa-plus"></i> ${t('Use Selected Skills', 'إضافة المهارات المحددة')}</button>` : ''}
      `;
    } else {
      title = t('Missing Sections & Readiness Check', 'فحص الأقسام الناقصة والجاهزية');
      const recs = res.recommendations || [];
      bodyHtml = `
        <div class="cv-ai-compare-box cv-ai-suggested">
          <h5><i class="fas fa-list-check"></i> ${t('AI Recommendations', 'توصيات الذكاء الاصطناعي')}</h5>
          ${
            recs.length
              ? `<ul style="padding-left:1.2rem;margin:0.4rem 0 0;">${recs.map((r) => `<li style="margin-bottom:0.35rem;">${esc(r)}</li>`).join('')}</ul>`
              : `<p style="color:#1B7A58;font-weight:600;">${t('All recommended CV sections are present!', 'جميع الأقسام الموصى بها مكتملة!')}</p>`
          }
        </div>
      `;
    }

    return `
      <div class="cv-ai-modal-backdrop" onclick="if(event.target===this) window.GraduateDev.closeCvAiModal()">
        <div class="cv-ai-modal" role="dialog" aria-modal="true">
          <div class="cv-ai-modal-header">
            <h4><i class="fas fa-robot"></i> ${title}</h4>
            <button type="button" class="cv-ai-modal-close" onclick="window.GraduateDev.closeCvAiModal()" aria-label="Close">&times;</button>
          </div>
          <div class="cv-ai-modal-body">
            ${bodyHtml}
            ${res.note ? `<div style="color:var(--slate);font-size:0.76rem;margin-top:0.85rem;border-top:1px solid var(--border);padding-top:0.6rem;"><i class="fas fa-shield-check"></i> ${esc(res.note)}</div>` : ''}
          </div>
          <div class="cv-ai-modal-footer">
            ${footerHtml}
          </div>
        </div>
      </div>
    `;
  }

  function renderCvBuilder() {
    const cv = state.cvData || { personal: {}, education: [{}], experience: [], projects: [], skills: [], certifications: [], languages: [], options: {} };
    const p = cv.personal || {};
    const edu = (cv.education && cv.education[0]) || {};
    const evalData = getEval();
    const jobs = evalData?.topJobs || state.cvProvenance?.topJobs || [];
    const prov = state.cvProvenance;

    const atsEntries = state.cvExportResult?.ats ? Object.entries(state.cvExportResult.ats) : [];

    return `
      <div class="gd-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;margin-bottom:1rem;">
          <div>
            <h3 style="color:var(--navy-deep);">${t('AI-Assisted CV Builder & Versioning', 'منشئ السيرة الذاتية وإدارة النسخ')}</h3>
            <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.4rem;">
              <span class="gd-badge gd-badge-verified"><i class="fas fa-shield-check"></i> ${t('Verified Academic Profile Loaded', 'بيانات أكاديمية موثقة')}: GPA ${esc(prov?.verifiedAcademic?.gpa ?? '--')}</span>
              <span class="gd-badge gd-badge-unverified"><i class="fas fa-user-edit"></i> ${t('Student-Editable CV (Independent from Official Record)', 'تعديل مستقل عن السجل الرسمي')}</span>
              ${prov?.ocrConfirmedCount ? `<span class="gd-badge gd-badge-review"><i class="fas fa-file-check"></i> ${prov.ocrConfirmedCount} ${t('OCR-Confirmed Docs Available', 'وثائق ممسوحة مؤكدة')}</span>` : ''}
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
            <button type="button" class="btn btn-outline" onclick="window.GraduateDev.newCvVersion()"><i class="fas fa-plus"></i> ${t('New Version', 'نسخة جديدة')}</button>
            <button type="button" class="btn btn-primary" onclick="window.GraduateDev.saveCvVersion()"><i class="fas fa-save"></i> ${t('Save Draft', 'حفظ المسودة')}</button>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;padding:0.75rem;background:var(--ice-blue);border-radius:var(--radius-md);">
          <strong style="font-size:0.82rem;">${t('Saved Versions:', 'النسخ المحفوظة:')}</strong>
          ${
            state.cvList.length === 0
              ? `<span style="font-size:0.82rem;color:var(--slate);">${t('No saved versions yet — edit below and click Save Draft.', 'لا توجد نسخ محفوظة بعد.')}</span>`
              : state.cvList
                  .map(
                    (c) => `
              <span style="display:inline-flex;align-items:center;gap:0.25rem;">
                <button type="button" class="btn ${state.activeCvId === c.id ? 'btn-primary' : 'btn-outline'}" style="padding:0.35rem 0.7rem;font-size:0.78rem;" onclick="window.GraduateDev.loadCvVersion('${c.id}')">
                  ${esc(c.title)} (${esc(c.template)})
                </button>
                <button type="button" class="btn btn-outline" style="padding:0.35rem 0.5rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.deleteCvVersion('${c.id}')" title="Delete"><i class="fas fa-trash"></i></button>
              </span>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="gd-grid-2">
        <!-- Left: Cleanly Separated Section Cards -->
        <div class="cv-editor-stack">
          <!-- Section 1: Setup & Template -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-sliders"></i> 1. ${t('Template, Layout & Target Role', 'القالب والترتيب والوظيفة المستهدفة')}</h4>
            </div>
            <div class="form-group">
              <label>${t('Version Title', 'عنوان النسخة')}</label>
              <input type="text" id="cvTitleInput" class="form-control" value="${esc(state.cvTitle)}" onchange="window.GraduateDev.updateCvMeta('title', this.value)">
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.6rem;margin-bottom:1rem;">
              <div>
                <label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.35rem;">${t('Template', 'القالب')}</label>
                <select class="form-control" onchange="window.GraduateDev.updateCvOpt('template', this.value)">
                  ${['modern', 'classic', 'europass', 'elegant'].map((tp) => `<option value="${tp}" ${cv.options?.template === tp ? 'selected' : ''}>${tp}</option>`).join('')}
                </select>
              </div>
              <div>
                <label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.35rem;">${t('Layout', 'الترتيب')}</label>
                <select class="form-control" onchange="window.GraduateDev.updateCvOpt('layout', this.value)">
                  <option value="graduate" ${cv.options?.layout !== 'experienced' ? 'selected' : ''}>graduate</option>
                  <option value="experienced" ${cv.options?.layout === 'experienced' ? 'selected' : ''}>experienced</option>
                </select>
              </div>
              <div>
                <label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.35rem;">${t('Preview Lang', 'لغة المعاينة')}</label>
                <select class="form-control" onchange="window.GraduateDev.updateCvOpt('language', this.value)">
                  <option value="en" ${cv.options?.language !== 'ar' ? 'selected' : ''}>English (PDF/DOCX)</option>
                  <option value="ar" ${cv.options?.language === 'ar' ? 'selected' : ''}>Arabic (Preview)</option>
                </select>
              </div>
            </div>
            <div class="form-group">
              <label>${t('Tailor to Target Career Job (from Career Intelligence)', 'تخصيص لوظيفة مستهدفة')}</label>
              <select class="form-control" onchange="window.GraduateDev.setTargetJob(this.value)">
                <option value="">${t('-- General Graduate CV --', '-- سيرة ذاتية عامة --')}</option>
                ${jobs.map((j) => `<option value="${esc(j.job_id)}" ${String(state.cvTargetJobId) === String(j.job_id) ? 'selected' : ''}>#${j.rank} ${esc(j.title)} — ${esc(j.company)} (${j.fit_pct}% Fit)</option>`).join('')}
              </select>
            </div>
          </div>

          <!-- Section 2: Personal Information -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-address-card"></i> 2. ${t('Personal & Contact Details', 'البيانات الشخصية والتواصل')}</h4>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('Full Name (EN)', 'الاسم الكامل')}</label><input class="form-control" value="${esc(p.full_name || '')}" onchange="window.GraduateDev.updatePersonal('full_name', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('Email', 'البريد الإلكتروني')}</label><input class="form-control" value="${esc(p.email || '')}" onchange="window.GraduateDev.updatePersonal('email', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('Phone (+20...)', 'رقم الهاتف')}</label><input class="form-control" value="${esc(p.phone || '')}" placeholder="+20 100 000 0000" onchange="window.GraduateDev.updatePersonal('phone', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('City', 'المدينة')}</label><input class="form-control" value="${esc(p.city || 'Cairo')}" onchange="window.GraduateDev.updatePersonal('city', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('LinkedIn URL', 'رابط لينكدإن')}</label><input class="form-control" value="${esc(p.linkedin || '')}" placeholder="https://linkedin.com/in/..." onchange="window.GraduateDev.updatePersonal('linkedin', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('GitHub URL', 'رابط جيت هاب')}</label><input class="form-control" value="${esc(p.github || '')}" placeholder="https://github.com/..." onchange="window.GraduateDev.updatePersonal('github', this.value)"></div>
              <div class="form-group" style="margin-bottom:0;"><label><i class="fa-brands fa-linkedin" style="color:#0A66C2;"></i> ${t('LinkedIn Username (Optional)', 'اسم مستخدم لينكدإن (اختياري)')}</label><input class="form-control" value="${esc(p.linkedin_username || '')}" placeholder="muhammad-rashwan" onchange="window.GraduateDev.updatePersonal('linkedin_username', this.value)"></div>
              <div class="form-group" style="margin-bottom:0;"><label><i class="fa-brands fa-github"></i> ${t('GitHub Username (Optional)', 'اسم مستخدم جيت هاب (اختياري)')}</label><input class="form-control" value="${esc(p.github_username || '')}" placeholder="muhammadRashwan1101" onchange="window.GraduateDev.updatePersonal('github_username', this.value)"></div>
            </div>
          </div>

          <!-- Section 3: Headline & Summary -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-pen-nib"></i> 3. ${t('Headline & Professional Summary', 'المسمى والملخص المهني')}</h4>
              <button type="button" class="btn btn-outline" style="padding:0.3rem 0.7rem;font-size:0.76rem;" onclick="window.GraduateDev.runCvAi('summary')">
                <i class="fas fa-wand-magic-sparkles"></i> ${t('AI Draft Summary', 'صياغة ملخص ذكي')}
              </button>
            </div>
            <div class="form-group">
              <label>${t('Target Role / Headline', 'المسمى الوظيفي المستهدف')}</label>
              <input class="form-control" value="${esc(cv.headline || '')}" onchange="window.GraduateDev.updateCvField('headline', this.value)">
            </div>
            <div class="form-group">
              <label>${t('Professional Summary', 'الملخص المهني')}</label>
              <textarea id="cvSummaryTextarea" class="form-control" rows="3" onchange="window.GraduateDev.updateCvField('summary', this.value)">${esc(cv.summary || '')}</textarea>
            </div>
          </div>

          <!-- Section 4: Education -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-graduation-cap"></i> 4. ${t('Academic Education', 'المؤهل الأكاديمي')}</h4>
              <span class="gd-badge gd-badge-verified">${t('Verified Baseline', 'بيانات موثقة')}</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('University / Academy', 'الجامعة / الأكاديمية')}</label><input class="form-control" value="${esc(edu.institution || '')}" onchange="window.GraduateDev.updateEdu('institution', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('Field of Study', 'التخصص')}</label><input class="form-control" value="${esc(edu.field || '')}" onchange="window.GraduateDev.updateEdu('field', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('GPA', 'المعدل التراكمي')}</label><input class="form-control" value="${esc(edu.gpa || '')}" onchange="window.GraduateDev.updateEdu('gpa', this.value)"></div>
              <div class="form-group" style="margin-bottom:0.5rem;"><label>${t('Graduation Date', 'تاريخ التخرج')}</label><input type="month" class="form-control" value="${esc(toMonthVal(edu.end))}" onchange="window.GraduateDev.updateEdu('end', this.value)"></div>
              <div class="form-group" style="margin-bottom:0;grid-column:1 / -1;"><label><i class="fas fa-link"></i> ${t('Source / Verification Link (Optional)', 'رابط مصدر / إثبات المؤهل (اختياري)')}</label><input type="url" class="form-control" value="${esc(edu.link || '')}" placeholder="https://..." onchange="window.GraduateDev.updateEdu('link', this.value)"></div>
            </div>
          </div>

          <!-- Section 5: Skills -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-gears"></i> 5. ${t('Verified & Technical Skills', 'المهارات التقنية والموثقة')}</h4>
              <button type="button" class="btn btn-outline" style="padding:0.3rem 0.7rem;font-size:0.76rem;" onclick="window.GraduateDev.runCvAi('skills_organize')">
                <i class="fas fa-check-double"></i> ${t('Suggest Verified Skills', 'اقتراح مهارات موثقة')}
              </button>
            </div>
            <div class="form-group">
              <label>${t('Skills (comma-separated)', 'المهارات (مفصولة بفاصلة)')}</label>
              <input class="form-control" value="${esc((cv.skills || []).flatMap((g) => g.items || []).join(', '))}" onchange="window.GraduateDev.updateSkillsFlat(this.value)">
            </div>
          </div>

          <!-- Section 6: Experience (Multiple, Confirmable, Collapsible) -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-briefcase"></i> 6. ${t('Experience & Internships', 'الخبرات العملية والتدريب')}</h4>
              <button type="button" class="btn btn-outline" style="padding:0.3rem 0.7rem;font-size:0.76rem;" onclick="window.GraduateDev.addExp()">
                <i class="fas fa-plus"></i> ${t('Add Experience', 'إضافة خبرة')}
              </button>
            </div>
            ${
              (cv.experience || []).length === 0
                ? `<p style="font-size:0.82rem;color:var(--slate);margin:0;">${t('No experience or internships added yet. Click "+ Add Experience" to add one.', 'لم تُضف خبرات بعد. اضغط "+ إضافة خبرة" لإضافة خبرة أو تدريب.')}</p>`
                : (cv.experience || [])
                    .map((ex, idx) => {
                      const editing = Boolean(state.cvEditing?.[`exp:${idx}`]);
                      if (!editing) {
                        const dateTxt = [ex.start, ex.current ? 'Present' : ex.end].filter(Boolean).join(' – ');
                        return `
                <div class="cv-collapsed-card">
                  <div class="cv-collapsed-info">
                    <strong>${esc(ex.title || t('Untitled Role', 'مسمى غير محدد'))}</strong>
                    <span>${[ex.company, dateTxt].filter(Boolean).map(esc).join(' • ')}${hasText(ex.link) ? ' • <i class="fas fa-link"></i>' : ''}</span>
                  </div>
                  <div class="cv-collapsed-actions">
                    <button type="button" class="btn btn-outline" style="padding:0.25rem 0.55rem;font-size:0.72rem;" onclick="window.GraduateDev.editItem('exp', ${idx})"><i class="fas fa-pen"></i> ${t('Edit', 'تعديل')}</button>
                    <button type="button" class="btn btn-outline" style="padding:0.25rem 0.55rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.removeExp(${idx})"><i class="fas fa-trash"></i> ${t('Remove', 'حذف')}</button>
                  </div>
                </div>`;
                      }
                      return `
                <div class="cv-repeat-item">
                  <div class="cv-repeat-item-head">
                    <strong>${t('Experience / Internship', 'خبرة / تدريب')} #${idx + 1}</strong>
                    <button type="button" class="btn btn-outline" style="padding:0.2rem 0.5rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.removeExp(${idx})"><i class="fas fa-trash"></i> ${t('Remove', 'حذف')}</button>
                  </div>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.6rem;">
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Job Title', 'المسمى الوظيفي')}</label><input class="form-control" value="${esc(ex.title || '')}" onchange="window.GraduateDev.updateExp(${idx}, 'title', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Company / Organization', 'جهة العمل')}</label><input class="form-control" value="${esc(ex.company || '')}" onchange="window.GraduateDev.updateExp(${idx}, 'company', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Start Date', 'تاريخ البدء')}</label><input type="month" class="form-control" value="${esc(toMonthVal(ex.start))}" onchange="window.GraduateDev.updateExp(${idx}, 'start', this.value)"></div>
                    <div>
                      <label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('End Date', 'تاريخ الانتهاء')}</label>
                      <input type="month" class="form-control" value="${esc(ex.current ? '' : toMonthVal(ex.end))}" ${ex.current ? 'disabled' : ''} onchange="window.GraduateDev.updateExp(${idx}, 'end', this.value)">
                      <label style="display:inline-flex;align-items:center;gap:0.35rem;font-size:0.76rem;margin-top:0.35rem;cursor:pointer;color:var(--ocean-blue);font-weight:600;">
                        <input type="checkbox" ${ex.current ? 'checked' : ''} onchange="window.GraduateDev.updateExp(${idx}, 'current', this.checked)">
                        ${t('Still working there (Present)', 'ما زلت أعمل هنا (حتى الآن)')}
                      </label>
                    </div>
                  </div>
                  <div class="form-group" style="margin-bottom:0.6rem;">
                    <label><i class="fas fa-link"></i> ${t('Source / Reference Link (Optional)', 'رابط مصدر / إثبات الخبرة (اختياري)')}</label>
                    <input type="url" class="form-control" value="${esc(ex.link || '')}" placeholder="https://..." onchange="window.GraduateDev.updateExp(${idx}, 'link', this.value)">
                  </div>
                  <div class="form-group" style="margin-bottom:0.75rem;">
                    <label>${t('Achievements & Responsibilities (one bullet per line)', 'الإنجازات والمسؤوليات (سطر لكل نقطة)')}</label>
                    <textarea class="form-control" rows="2" onchange="window.GraduateDev.updateExp(${idx}, 'bullets', this.value)">${esc((ex.bullets || []).join('\n'))}</textarea>
                  </div>
                  <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
                    <button type="button" class="btn btn-primary" style="padding:0.35rem 0.85rem;font-size:0.78rem;" onclick="window.GraduateDev.confirmItem('exp', ${idx})"><i class="fas fa-check"></i> ${t('Confirm & Save', 'تأكيد وحفظ')}</button>
                  </div>
                </div>`;
                    })
                    .join('')
            }
          </div>

          <!-- Section 7: Courses & Training (Confirmable, Collapsible) -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-book-open"></i> 7. ${t('Courses & Training', 'الدورات التدريبية')}</h4>
              <button type="button" class="btn btn-outline" style="padding:0.3rem 0.7rem;font-size:0.76rem;" onclick="window.GraduateDev.addCourse()">
                <i class="fas fa-plus"></i> ${t('Add Course', 'إضافة دورة')}
              </button>
            </div>
            ${
              (cv.courses || []).length === 0
                ? `<p style="font-size:0.82rem;color:var(--slate);margin:0;">${t('No courses added yet. Click "+ Add Course" to add training or courses.', 'لم تُضف دورات بعد. اضغط "+ إضافة دورة" لإضافة دورة تدريبية.')}</p>`
                : (cv.courses || [])
                    .map((c, idx) => {
                      const editing = Boolean(state.cvEditing?.[`course:${idx}`]);
                      if (!editing) {
                        return `
                <div class="cv-collapsed-card">
                  <div class="cv-collapsed-info">
                    <strong>${esc(c.name || t('Untitled Course', 'دورة غير محددة'))}</strong>
                    <span>${[c.provider, c.date].filter(Boolean).map(esc).join(' • ')}${hasText(c.link) ? ' • <i class="fas fa-link"></i>' : ''}</span>
                  </div>
                  <div class="cv-collapsed-actions">
                    <button type="button" class="btn btn-outline" style="padding:0.25rem 0.55rem;font-size:0.72rem;" onclick="window.GraduateDev.editItem('course', ${idx})"><i class="fas fa-pen"></i> ${t('Edit', 'تعديل')}</button>
                    <button type="button" class="btn btn-outline" style="padding:0.25rem 0.55rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.removeCourse(${idx})"><i class="fas fa-trash"></i> ${t('Remove', 'حذف')}</button>
                  </div>
                </div>`;
                      }
                      return `
                <div class="cv-repeat-item">
                  <div class="cv-repeat-item-head">
                    <strong>${t('Course', 'دورة')} #${idx + 1}</strong>
                    <button type="button" class="btn btn-outline" style="padding:0.2rem 0.5rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.removeCourse(${idx})"><i class="fas fa-trash"></i> ${t('Remove', 'حذف')}</button>
                  </div>
                  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.65rem;margin-bottom:0.6rem;">
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Course Name', 'اسم الدورة')}</label><input class="form-control" value="${esc(c.name || '')}" onchange="window.GraduateDev.updateCourse(${idx}, 'name', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Provider / Platform', 'الجهة المقدمة')}</label><input class="form-control" value="${esc(c.provider || '')}" onchange="window.GraduateDev.updateCourse(${idx}, 'provider', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Completion Date', 'تاريخ الإتمام')}</label><input type="month" class="form-control" value="${esc(toMonthVal(c.date))}" onchange="window.GraduateDev.updateCourse(${idx}, 'date', this.value)"></div>
                  </div>
                  <div class="form-group" style="margin-bottom:0.75rem;">
                    <label><i class="fas fa-link"></i> ${t('Certificate / Source Link (Optional)', 'رابط الشهادة / مصدر الدورة (اختياري)')}</label>
                    <input type="url" class="form-control" value="${esc(c.link || '')}" placeholder="https://..." onchange="window.GraduateDev.updateCourse(${idx}, 'link', this.value)">
                  </div>
                  <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
                    <button type="button" class="btn btn-primary" style="padding:0.35rem 0.85rem;font-size:0.78rem;" onclick="window.GraduateDev.confirmItem('course', ${idx})"><i class="fas fa-check"></i> ${t('Confirm & Save', 'تأكيد وحفظ')}</button>
                  </div>
                </div>`;
                    })
                    .join('')
            }
          </div>

          <!-- Section 8: Projects (Multiple, Confirmable, Collapsible) -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-diagram-project"></i> 8. ${t('Graduation & Key Projects', 'مشروع التخرج والمشاريع')}</h4>
              <button type="button" class="btn btn-outline" style="padding:0.3rem 0.7rem;font-size:0.76rem;" onclick="window.GraduateDev.addProj()">
                <i class="fas fa-plus"></i> ${t('Add Project', 'إضافة مشروع')}
              </button>
            </div>
            ${
              (cv.projects || []).length === 0
                ? `<p style="font-size:0.82rem;color:var(--slate);margin:0;">${t('No projects added yet. Click "+ Add Project" to add one.', 'لم تُضف مشاريع بعد. اضغط "+ إضافة مشروع" لإضافة مشروع.')}</p>`
                : (cv.projects || [])
                    .map((pr, idx) => {
                      const editing = Boolean(state.cvEditing?.[`proj:${idx}`]);
                      if (!editing) {
                        const dateTxt = [pr.start, pr.end].filter(Boolean).join(' – ');
                        const techTxt = (pr.technologies || []).filter(hasText).join(', ');
                        return `
                <div class="cv-collapsed-card">
                  <div class="cv-collapsed-info">
                    <strong>${esc(pr.name || t('Untitled Project', 'مشروع غير محدد'))}</strong>
                    <span>${[techTxt, dateTxt].filter(Boolean).map(esc).join(' • ')}${hasText(pr.link) ? ' • <i class="fas fa-link"></i>' : ''}</span>
                  </div>
                  <div class="cv-collapsed-actions">
                    <button type="button" class="btn btn-outline" style="padding:0.25rem 0.55rem;font-size:0.72rem;" onclick="window.GraduateDev.editItem('proj', ${idx})"><i class="fas fa-pen"></i> ${t('Edit', 'تعديل')}</button>
                    <button type="button" class="btn btn-outline" style="padding:0.25rem 0.55rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.removeProj(${idx})"><i class="fas fa-trash"></i> ${t('Remove', 'حذف')}</button>
                  </div>
                </div>`;
                      }
                      return `
                <div class="cv-repeat-item">
                  <div class="cv-repeat-item-head">
                    <strong>${t('Project', 'مشروع')} #${idx + 1}</strong>
                    <button type="button" class="btn btn-outline" style="padding:0.2rem 0.5rem;font-size:0.72rem;color:#991B1B;" onclick="window.GraduateDev.removeProj(${idx})"><i class="fas fa-trash"></i> ${t('Remove', 'حذف')}</button>
                  </div>
                  <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.6rem;">
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Project Name', 'اسم المشروع')}</label><input class="form-control" value="${esc(pr.name || '')}" onchange="window.GraduateDev.updateProj(${idx}, 'name', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Technologies (comma-separated)', 'التقنيات المستخدمة')}</label><input class="form-control" value="${esc((pr.technologies || []).join(', '))}" onchange="window.GraduateDev.updateProj(${idx}, 'technologies', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('Start Date', 'تاريخ البدء')}</label><input type="month" class="form-control" value="${esc(toMonthVal(pr.start))}" onchange="window.GraduateDev.updateProj(${idx}, 'start', this.value)"></div>
                    <div><label style="font-size:0.78rem;font-weight:700;display:block;margin-bottom:0.3rem;">${t('End Date', 'تاريخ الانتهاء')}</label><input type="month" class="form-control" value="${esc(toMonthVal(pr.end))}" onchange="window.GraduateDev.updateProj(${idx}, 'end', this.value)"></div>
                  </div>
                  <div class="form-group" style="margin-bottom:0.6rem;">
                    <label><i class="fas fa-link"></i> ${t('Source / GitHub / Demo Link (Optional)', 'رابط المشروع / المصدر (اختياري)')}</label>
                    <input type="url" class="form-control" value="${esc(pr.link || '')}" placeholder="https://github.com/..." onchange="window.GraduateDev.updateProj(${idx}, 'link', this.value)">
                  </div>
                  <div class="form-group" style="margin-bottom:0.75rem;">
                    <label>${t('Project Highlights (one bullet per line)', 'تفاصيل المشروع (سطر لكل نقطة)')}</label>
                    <textarea class="form-control" rows="2" onchange="window.GraduateDev.updateProj(${idx}, 'bullets', this.value)">${esc((pr.bullets || []).join('\n'))}</textarea>
                  </div>
                  <div style="display:flex;justify-content:flex-end;gap:0.5rem;">
                    <button type="button" class="btn btn-primary" style="padding:0.35rem 0.85rem;font-size:0.78rem;" onclick="window.GraduateDev.confirmItem('proj', ${idx})"><i class="fas fa-check"></i> ${t('Confirm & Save', 'تأكيد وحفظ')}</button>
                  </div>
                </div>`;
                    })
                    .join('')
            }
          </div>

          <!-- Section 9: Languages -->
          <div class="cv-section-card">
            <div class="cv-section-header">
              <h4><i class="fas fa-language"></i> 9. ${t('Languages', 'اللغات')}</h4>
              <button type="button" class="btn btn-outline" style="padding:0.3rem 0.7rem;font-size:0.76rem;" onclick="window.GraduateDev.addLang()">
                <i class="fas fa-plus"></i> ${t('Add Language', 'إضافة لغة')}
              </button>
            </div>
            <div class="form-group" style="margin-bottom:0.75rem;">
              <label>${t('Mother Tongue / Native Language', 'اللغة الأم')}</label>
              <input class="form-control" value="${esc(cv.mother_tongue || '')}" placeholder="Arabic" onchange="window.GraduateDev.updateCvField('mother_tongue', this.value)">
            </div>
            ${
              (cv.languages || []).length === 0
                ? `<p style="font-size:0.82rem;color:var(--slate);margin:0;">${t('No additional languages added yet. Click "+ Add Language" to add one.', 'لم تُضف لغات إضافية بعد. اضغط "+ إضافة لغة" لإضافة لغة.')}</p>`
                : (cv.languages || [])
                    .map(
                      (l, idx) => `
                <div class="cv-repeat-item" style="padding:0.65rem 0.85rem;">
                  <div style="display:grid;grid-template-columns:1fr 140px auto;gap:0.6rem;align-items:end;">
                    <div>
                      <label style="font-size:0.76rem;font-weight:700;display:block;margin-bottom:0.25rem;">${t('Language', 'اللغة')}</label>
                      <input class="form-control" value="${esc(l.language || '')}" placeholder="English" onchange="window.GraduateDev.updateLang(${idx}, 'language', this.value)">
                    </div>
                    <div>
                      <label style="font-size:0.76rem;font-weight:700;display:block;margin-bottom:0.25rem;">${t('Level', 'المستوى')}</label>
                      <select class="form-control" onchange="window.GraduateDev.updateLang(${idx}, 'overall', this.value)">
                        ${['Native', 'C2', 'C1', 'B2', 'B1', 'A2', 'A1'].map((lvl) => `<option value="${lvl}" ${(l.overall || 'B2') === lvl ? 'selected' : ''}>${lvl}</option>`).join('')}
                      </select>
                    </div>
                    <button type="button" class="btn btn-outline" style="padding:0.45rem 0.65rem;font-size:0.75rem;color:#991B1B;" onclick="window.GraduateDev.removeLang(${idx})" title="${t('Remove', 'حذف')}"><i class="fas fa-trash"></i></button>
                  </div>
                </div>`
                    )
                    .join('')
            }
          </div>

          <!-- Section 10: AI Check & Export -->
          <div class="cv-section-card">
            <div style="display:flex;flex-wrap:wrap;gap:0.65rem;">
              <button type="button" class="btn btn-outline" onclick="window.GraduateDev.runCvAi('recommendations')"><i class="fas fa-list-check"></i> ${t('Check Missing Sections', 'فحص الأقسام الناقصة')}</button>
              <button type="button" class="btn btn-primary" style="flex:1;" onclick="window.GraduateDev.exportCv()"><i class="fas fa-file-pdf"></i> ${t('Validate & Export PDF / DOCX', 'فحص ATS وتصدير PDF / DOCX')}</button>
            </div>
          </div>
        </div>

        <!-- Right: Live Preview & ATS Export -->
        <div>
          <div class="gd-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;">
              <h4 style="color:var(--navy-deep);margin:0;"><i class="fas fa-eye"></i> ${t('Live CV Preview', 'معاينة فورية للسيرة الذاتية')}</h4>
              ${
                state.activeCvId && (state.cvExportResult?.hasPdf || state.cvList.find((c) => c.id === state.activeCvId)?.hasPdf)
                  ? `<div style="display:flex;gap:0.4rem;">
                      <a class="btn btn-primary" style="padding:0.35rem 0.7rem;font-size:0.78rem;" href="${apiUrl(`/cv/${state.activeCvId}/download?format=pdf&template=${encodeURIComponent(cv.options?.template || 'modern')}`)}" target="_blank"><i class="fas fa-download"></i> PDF</a>
                      <a class="btn btn-outline" style="padding:0.35rem 0.7rem;font-size:0.78rem;" href="${apiUrl(`/cv/${state.activeCvId}/download?format=docx&template=${encodeURIComponent(cv.options?.template || 'modern')}`)}" target="_blank"><i class="fas fa-file-word"></i> DOCX</a>
                    </div>`
                  : ''
              }
            </div>
            ${renderCvPreview(cv)}
          </div>

          ${
            atsEntries.length
              ? `<div class="gd-card">
                  <h4 style="color:var(--navy-deep);margin-bottom:0.5rem;"><i class="fas fa-shield-check"></i> ${t('ATS Compatibility Report', 'تقرير التوافق مع أنظمة التوظيف')}</h4>
                  ${atsEntries
                    .map(([file, rep]) => {
                      const errs = rep.errors || [];
                      const warns = rep.warnings || [];
                      return `<div style="padding:0.6rem;background:var(--ice-blue);border-radius:var(--radius-md);margin-bottom:0.5rem;font-size:0.82rem;">
                        <strong>${esc(file.split(/[\\/]/).pop())}</strong> — ${rep.pages || 1} page(s), ${rep.words || 0} words
                        ${errs.length ? `<div style="color:#991B1B;">Errors: ${errs.map(esc).join('; ')}</div>` : `<div style="color:#1B7A58;">✓ Passed ATS structural checks</div>`}
                        ${warns.length ? `<div style="color:#B45309;">Warnings: ${warns.map(esc).join('; ')}</div>` : ''}
                      </div>`;
                    })
                    .join('')}
                </div>`
              : ''
          }
        </div>
      </div>
      ${renderCvAiModal(cv)}
    `;
  }

  // -------------------------------------------------------------------------
  // 2. ACADEMIC DOCUMENT SCANNER (OCR)
  // -------------------------------------------------------------------------
  async function loadOcrScanner() {
    const [statusRes, scansRes] = await Promise.all([apiJson('/ocr/status'), apiJson('/ocr/scans')]);
    state.ocrStatus = statusRes;
    state.ocrScans = scansRes.scans || [];
    if (!state.activeScan && state.ocrScans.length > 0) {
      state.activeScan = state.ocrScans[0];
    }
  }

  function renderOcrScanner() {
    const st = state.ocrStatus || {};
    const scan = state.activeScan;
    const isTranscript = scan?.docType?.includes('transcript');
    const dataObj = scan ? scan.correctedData || scan.rawExtracted || {} : {};

    return `
      <div class="gd-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;margin-bottom:0.75rem;">
          <div>
            <h3 style="color:var(--navy-deep);">${t('Academic Document Scanner (OCR)', 'ماسح الشهادات وبيانات الدرجات')}</h3>
            <p style="font-size:0.84rem;color:var(--slate);">${t(
              'Extract structured fields from photographed certificates or transcripts. Human review is mandatory; official records are never overwritten automatically.',
              'استخراج البيانات من صور الشهادات وبيانات الدرجات. المراجعة البشرية إلزامية ولا يتم تعديل السجل الرسمي تلقائياً.'
            )}</p>
          </div>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            <span class="gd-badge ${st.tesseract_available ? 'gd-badge-verified' : 'gd-badge-review'}">
              Tesseract OCR: ${st.tesseract_available ? 'Active' : 'Not Installed'}
            </span>
            <span class="gd-badge ${st.llm_configured ? 'gd-badge-verified' : 'gd-badge-unverified'}">
              Vision LLM Fallback: ${st.llm_configured ? 'Configured' : 'Not Configured'}
            </span>
          </div>
        </div>

        <div class="gd-disclaimer" style="background:var(--ice-blue);border-color:var(--ocean-blue);color:var(--navy-deep);margin-top:0;">
          <strong><i class="fas fa-user-shield"></i> ${t('Verification & Privacy Notice:', 'تنبيه التحقق والخصوصية:')}</strong>
          ${t(
            'OCR output is unverified extracted data until reviewed by you and confirmed by an authorized institutional workflow. If Vision LLM fallback is enabled, document images are processed by the configured external AI provider.',
            'مخرجات المسح الضوئي غير معتمدة رسمياً حتى تتم مراجعتها وتأكيدها، وفي حال تفعيل الذكاء الاصطناعي تُرسل الصورة لمزود الخدمة المهيأ.'
          )}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.75rem;align-items:end;margin-top:1rem;">
          <div>
            <label style="font-size:0.82rem;font-weight:700;display:block;margin-bottom:0.35rem;">${t('Document Category', 'نوع الوثيقة')}</label>
            <select id="ocrDocTypeSelect" class="form-control" onchange="window.GraduateDev.setOcrDocType(this.value)">
              <option value="english_certificate" ${state.ocrDocType === 'english_certificate' ? 'selected' : ''}>English Graduation Certificate (Baseline OCR)</option>
              <option value="arabic_certificate" ${state.ocrDocType === 'arabic_certificate' ? 'selected' : ''}>Arabic Graduation Certificate (OCR + LLM Recommended)</option>
              <option value="arabic_transcript" ${state.ocrDocType === 'arabic_transcript' ? 'selected' : ''}>Arabic Academic Transcript (LLM + Arithmetic Checks)</option>
              <option value="english_transcript" ${state.ocrDocType === 'english_transcript' ? 'selected' : ''}>English Academic Transcript (Experimental / Untested)</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.82rem;font-weight:700;display:block;margin-bottom:0.35rem;">${t('Document Image (JPG, PNG, WEBP — max 10MB)', 'صورة الوثيقة (حد أقصى 10MB)')}</label>
            <input type="file" id="ocrFileInput" accept=".jpg,.jpeg,.png,.webp" class="form-control">
          </div>
          <div>
            <button type="button" class="btn btn-primary" style="width:100%;" onclick="window.GraduateDev.submitOcrScan()">
              <i class="fas fa-magnifying-glass"></i> ${t('Scan & Extract', 'مسح واستخراج البيانات')}
            </button>
          </div>
        </div>
      </div>

      <div class="gd-grid-2">
        <div class="gd-card">
          <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('My Scanned Documents', 'سجل الوثائق الممسوحة')} (${state.ocrScans.length})</h4>
          ${
            state.ocrScans.length === 0
              ? `<p style="color:var(--slate);font-size:0.85rem;">${t('No scans uploaded yet.', 'لم يتم رفع أي وثائق بعد.')}</p>`
              : state.ocrScans
                  .map(
                    (sc) => `
              <div style="padding:0.7rem;border:1px solid ${state.activeScan?.id === sc.id ? 'var(--ocean-blue)' : 'var(--border)'};border-radius:var(--radius-md);margin-bottom:0.5rem;display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
                <div style="cursor:pointer;flex:1;" onclick="window.GraduateDev.selectOcrScan('${sc.id}')">
                  <strong style="font-size:0.85rem;">${esc(sc.originalFilename)}</strong>
                  <div style="font-size:0.75rem;color:var(--slate);">${esc(sc.docType)} • ${esc(sc.extractionSource)}</div>
                </div>
                <span class="gd-badge ${sc.reviewStatus === 'confirmed' ? 'gd-badge-verified' : sc.reviewStatus === 'needs_review' ? 'gd-badge-review' : 'gd-badge-unverified'}">${esc(sc.reviewStatus)}</span>
                <button type="button" class="btn btn-outline" style="padding:0.25rem 0.5rem;font-size:0.75rem;color:#991B1B;" onclick="window.GraduateDev.deleteOcrScan('${sc.id}')" title="Delete & purge file"><i class="fas fa-trash"></i></button>
              </div>`
                  )
                  .join('')
          }
        </div>

        <div class="gd-card">
          <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('Extracted Data & Human Verification', 'مراجعة وتصحيح البيانات المستخرجة')}</h4>
          ${
            !scan
              ? `<p style="color:var(--slate);font-size:0.85rem;">${t('Upload or select a scan to review extracted fields.', 'اختر وثيقة أو ارفع صورة جديدة للمراجعة.')}</p>`
              : `
              <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.75rem;">
                <span class="gd-badge gd-badge-unverified">Status: ${esc(scan.reviewStatus)}</span>
                <span class="gd-badge ${scan.verifiedByInstitution ? 'gd-badge-verified' : 'gd-badge-review'}">${scan.verifiedByInstitution ? 'Institutionally Verified' : 'Not Institutionally Verified'}</span>
              </div>
              ${
                scan.issues?.length
                  ? `<div class="gd-disclaimer" style="margin:0.5rem 0;"><strong>${t('Highlighted Review Issues:', 'تنبيهات تحتاج مراجعة:')}</strong> ${scan.issues.map(esc).join(', ')}</div>`
                  : ''
              }
              ${
                !isTranscript
                  ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;margin-bottom:0.75rem;">
                      <div><label style="font-size:0.75rem;font-weight:700;">Name</label><input class="form-control ocr-field" data-key="name" value="${esc(dataObj.name || '')}"></div>
                      <div><label style="font-size:0.75rem;font-weight:700;">GPA</label><input class="form-control ocr-field" data-key="gpa" value="${esc(dataObj.gpa || '')}"></div>
                      <div><label style="font-size:0.75rem;font-weight:700;">Major</label><input class="form-control ocr-field" data-key="major" value="${esc(dataObj.major || '')}"></div>
                      <div><label style="font-size:0.75rem;font-weight:700;">Grade</label><input class="form-control ocr-field" data-key="grade" value="${esc(dataObj.grade || '')}"></div>
                      <div><label style="font-size:0.75rem;font-weight:700;">Birth Date</label><input class="form-control ocr-field" data-key="birth_date" value="${esc(dataObj.birth_date || '')}"></div>
                      <div><label style="font-size:0.75rem;font-weight:700;">Issue / Grad Date</label><input class="form-control ocr-field" data-key="issue_date" value="${esc(dataObj.issue_date || dataObj.graduation || '')}"></div>
                    </div>`
                  : `<div class="form-group">
                      <label>${t('Transcript JSON (Review Course Credits, Points, Stage GPAs)', 'بيانات كشف الدرجات (قابلة للتصحيح)')}</label>
                      <textarea id="ocrTranscriptJson" class="form-control" rows="8" style="font-family:var(--font-mono);font-size:0.78rem;">${esc(JSON.stringify(dataObj, null, 2))}</textarea>
                    </div>`
              }
              <div style="display:flex;flex-wrap:wrap;gap:0.5rem;">
                <button type="button" class="btn btn-outline" onclick="window.GraduateDev.saveOcrReview('student_corrected')">${t('Save Corrections', 'حفظ التصحيحات')}</button>
                <button type="button" class="btn btn-primary" onclick="window.GraduateDev.saveOcrReview('confirmed')"><i class="fas fa-check"></i> ${t('Confirm Reviewed Data', 'تأكيد البيانات المراجعة')}</button>
                <button type="button" class="btn btn-outline" onclick="window.GraduateDev.applyScanToCv()"><i class="fas fa-file-import"></i> ${t('Use in CV Builder', 'إرسال لمنشئ السيرة')}</button>
              </div>
            `
          }
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // 3. REFERENCE LETTERS & RECOMMENDATIONS
  // -------------------------------------------------------------------------
  async function loadReferenceLetters() {
    const [authorsRes, reqsRes, cvsRes] = await Promise.all([
      apiJson('/reference-letters/authors'),
      apiJson('/reference-letters'),
      apiJson('/cv'),
    ]);
    state.refAuthors = authorsRes.authors || [];
    state.refRequests = reqsRes.requests || [];
    state.refIsReviewer = Boolean(reqsRes.isReviewer);
    state.cvList = cvsRes.cvs || [];
  }

  function renderReferenceLetters() {
    const categories = [
      ['academic', t('Academic Recommendation', 'توصية أكاديمية')],
      ['postgraduate', t('Postgraduate Recommendation', 'توصية للدراسات العليا')],
      ['scholarship', t('Scholarship Recommendation', 'توصية لمنحة دراسية')],
      ['employment', t('Employment Recommendation', 'توصية توظيف')],
      ['internship', t('Internship Recommendation', 'توصية تدريب')],
      ['character', t('Professional Character Reference', 'تزكية شخصية ومهنية')],
      ['general', t('General Recommendation', 'توصية عامة')],
      ['other', t('Other', 'أخرى')],
    ];

    const sel = state.selectedLetter;

    return `
      <div class="gd-grid-2">
        <!-- Request Form -->
        <div class="gd-card">
          <h3 style="color:var(--navy-deep);margin-bottom:0.5rem;"><i class="fas fa-envelope-open-text"></i> ${t('Request Reference Letter', 'طلب خطاب توصية رسمي')}</h3>
          <p style="font-size:0.82rem;color:var(--slate);margin-bottom:1rem;">${t('Submit a structured recommendation request to Sadat Academy faculty or authorized administration.', 'قدم طلب خطاب توصية معتمد لأعضاء هيئة التدريس أو الإدارة المختصة.')}</p>
          <form id="refLetterForm" onsubmit="window.GraduateDev.submitRefLetter(event)">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;">
              <div class="form-group">
                <label>${t('Letter Category *', 'تصنيف الخطاب *')}</label>
                <select id="refCategory" class="form-control" required>
                  ${categories.map(([val, lbl]) => `<option value="${val}">${lbl}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label>${t('Preferred Language *', 'اللغة المفضلة *')}</label>
                <select id="refLanguage" class="form-control">
                  <option value="en">English</option>
                  <option value="ar">العربية</option>
                </select>
              </div>
            </div>

            <div class="form-group">
              <label>${t('Requested Author (Faculty / Representative)', 'عضو هيئة التدريس / المسؤول المطلوب')}</label>
              <select id="refAuthorSelect" class="form-control">
                <option value="">${t('-- Any Authorized Representative / Specify Below --', '-- أي مسؤول مختص / أو حدد بالأسفل --')}</option>
                ${state.refAuthors.map((a) => `<option value="${esc(a.name)}|${esc(a.department)}">${esc(a.name)} (${esc(a.department)})</option>`).join('')}
              </select>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;">
              <div class="form-group"><label>${t('Or Specify Author Name', 'أو اكتب اسم المحرر المطلوب')}</label><input id="refAuthorCustom" class="form-control" placeholder="Dr. ..."></div>
              <div class="form-group"><label>${t('Reason for Choosing Author', 'سبب اختيار المحرر')}</label><input id="refAuthorReason" class="form-control" placeholder="Supervised graduation project..."></div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;">
              <div class="form-group"><label>${t('Recipient Organization *', 'الجهة المستقبلة *')}</label><input id="refRecipientOrg" class="form-control" required placeholder="University / Company"></div>
              <div class="form-group"><label>${t('Recipient Name / Admissions', 'اسم المستقبل / القسم')}</label><input id="refRecipientName" class="form-control" placeholder="Admissions Office / HR"></div>
              <div class="form-group"><label>${t('Country', 'الدولة')}</label><input id="refRecipientCountry" class="form-control" placeholder="Egypt / UK / Germany..."></div>
              <div class="form-group"><label>${t('Recipient Email', 'بريد الجهة المستقبلة')}</label><input id="refRecipientEmail" type="email" class="form-control" placeholder="admissions@..."></div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;">
              <div class="form-group"><label>${t('Program / Position / Scholarship *', 'البرنامج / الوظيفة / المنحة *')}</label><input id="refOpportunity" class="form-control" required placeholder="MSc Data Science / Junior Analyst"></div>
              <div class="form-group"><label>${t('Requested Completion Date', 'تاريخ الإنجاز المطلوب')}</label><input id="refDueDate" type="date" class="form-control"></div>
            </div>

            <div class="form-group"><label>${t('Application Purpose *', 'الغرض من التقديم *')}</label><textarea id="refPurpose" class="form-control" rows="2" required placeholder="Describe why you are applying..."></textarea></div>
            <div class="form-group"><label>${t('Achievements, Projects & Skills to Highlight', 'الإنجازات والمشاريع والمهارات المطلوب إبرازها')}</label><textarea id="refHighlights" class="form-control" rows="2" placeholder="Graduation project, GPA, key technical skills..."></textarea></div>

            <div class="form-group">
              <label>${t('Attach Saved CV from AI CV Builder (Optional)', 'إرفاق سيرة ذاتية محفوظة (اختياري)')}</label>
              <select id="refAttachedCv" class="form-control">
                <option value="">${t('-- None --', '-- بدون --')}</option>
                ${state.cvList.map((c) => `<option value="${c.id}">${esc(c.title)} (${esc(c.template)})</option>`).join('')}
              </select>
            </div>

            <label style="display:flex;align-items:flex-start;gap:0.5rem;font-size:0.82rem;margin-bottom:1rem;cursor:pointer;">
              <input type="checkbox" id="refConfirmAccuracy" required style="margin-top:0.2rem;">
              <span>${t('I confirm that all provided information is accurate and understand that submitting a request does not guarantee approval.', 'أقر بصحة كافة البيانات المقدمة وأتفهم أن تقديم الطلب لا يضمن الموافقة تلقائياً.')}</span>
            </label>

            <button type="submit" class="btn btn-primary" style="width:100%;"><i class="fas fa-paper-plane"></i> ${t('Submit Reference Letter Request', 'إرسال طلب خطاب التوصية')}</button>
          </form>
        </div>

        <!-- Tracker & Details -->
        <div>
          <div class="gd-card">
            <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('My Reference Letter Requests', 'متابعة طلبات التوصية')} (${state.refRequests.length})</h4>
            ${
              state.refRequests.length === 0
                ? `<p style="color:var(--slate);font-size:0.85rem;">${t('No reference letter requests yet.', 'لا توجد طلبات توصية بعد.')}</p>`
                : state.refRequests
                    .map(
                      (rq) => `
                <div style="padding:0.75rem;border:1px solid ${sel?.id === rq.id ? 'var(--ocean-blue)' : 'var(--border)'};border-radius:var(--radius-md);margin-bottom:0.5rem;cursor:pointer;" onclick="window.GraduateDev.selectRefLetter('${rq.id}')">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong style="font-size:0.86rem;">${esc(rq.referenceCode)} — ${esc(rq.opportunityTitle)}</strong>
                    <span class="gd-badge ${['approved', 'completed'].includes(rq.status) ? 'gd-badge-verified' : rq.status === 'rejected' ? 'gd-badge-error' : 'gd-badge-review'}">${esc(rq.status)}</span>
                  </div>
                  <div style="font-size:0.78rem;color:var(--slate);margin-top:0.2rem;">${esc(rq.recipientOrg)} • ${esc(rq.category)} (${esc(rq.preferredLanguage).toUpperCase()})</div>
                </div>`
                    )
                    .join('')
            }
          </div>

          ${
            sel
              ? `<div class="gd-card">
                  <h4 style="color:var(--navy-deep);margin-bottom:0.5rem;">${esc(sel.referenceCode)} — ${t('Workflow Details', 'تفاصيل سير العمل')}</h4>
                  <div style="font-size:0.84rem;margin-bottom:0.75rem;">
                    <div><strong>${t('Status:', 'الحالة:')}</strong> ${esc(sel.status)}</div>
                    <div><strong>${t('Recipient:', 'الجهة:')}</strong> ${esc(sel.recipientOrg)}</div>
                    ${sel.assignedAuthorName ? `<div><strong>${t('Assigned Author:', 'المحرر المكلف:')}</strong> ${esc(sel.assignedAuthorName)}</div>` : ''}
                    ${sel.authorizedBy ? `<div><strong>${t('Authorized By:', 'اعتمد بواسطة:')}</strong> ${esc(sel.authorizedBy)}</div>` : ''}
                  </div>
                  ${
                    sel.hasCompletedLetter && ['approved', 'completed'].includes(sel.status)
                      ? `<a class="btn btn-primary" style="margin-bottom:0.75rem;" href="${apiUrl(`/reference-letters/${sel.id}/download`)}" target="_blank"><i class="fas fa-download"></i> ${t('Download Authorized Letter', 'تحميل خطاب التوصية المعتمد')}</a>`
                      : ''
                  }
                  ${
                    sel.status === 'awaiting_info'
                      ? `<div style="margin-bottom:0.75rem;">
                          <textarea id="refExtraInfoInput" class="form-control" rows="2" placeholder="Provide requested additional info..."></textarea>
                          <button type="button" class="btn btn-primary" style="margin-top:0.4rem;" onclick="window.GraduateDev.studentProvideInfo('${sel.id}')">${t('Submit Additional Info', 'إرسال المعلومات المطلوبة')}</button>
                        </div>`
                      : ''
                  }
                  ${
                    !['completed', 'rejected', 'cancelled'].includes(sel.status)
                      ? `<button type="button" class="btn btn-outline" style="color:#991B1B;margin-bottom:0.75rem;" onclick="window.GraduateDev.studentCancelRef('${sel.id}')">${t('Cancel Request', 'إلغاء الطلب')}</button>`
                      : ''
                  }
                  <div style="border-top:1px solid var(--border);padding-top:0.6rem;">
                    <strong style="font-size:0.8rem;">${t('Audit Timeline:', 'سجل المتابعة:')}</strong>
                    <ul style="padding-left:1.1rem;font-size:0.78rem;color:var(--slate);margin-top:0.35rem;">
                      ${(state.selectedLetterEvents || []).map((ev) => `<li><strong>${esc(ev.to_status || ev.event_type)}</strong>: ${esc(ev.note || '')} (${esc(ev.created_at)})</li>`).join('')}
                    </ul>
                  </div>
                  ${
                    state.refIsReviewer
                      ? `<div style="margin-top:1rem;padding:0.85rem;background:var(--ice-blue);border-radius:var(--radius-md);">
                          <strong>${t('Authorized Personnel Controls', 'إجراءات المراجع المعتمد')}</strong>
                          <select id="refAdminStatus" class="form-control" style="margin:0.4rem 0;">
                            ${['submitted', 'under_review', 'awaiting_info', 'author_assignment_pending', 'assigned_to_author', 'in_preparation', 'awaiting_authorization', 'approved', 'rejected', 'completed'].map((st) => `<option value="${st}" ${sel.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                          </select>
                          <input id="refAdminAuthor" class="form-control" style="margin-bottom:0.4rem;" placeholder="Assigned Author" value="${esc(sel.assignedAuthorName || '')}">
                          <textarea id="refAdminInternalNote" class="form-control" rows="2" placeholder="Private internal notes (hidden from student)">${esc(sel.internalNotes || '')}</textarea>
                          <button type="button" class="btn btn-primary" style="margin-top:0.5rem;" onclick="window.GraduateDev.adminUpdateRef('${sel.id}')">${t('Update Workflow', 'تحديث الحالة')}</button>
                        </div>`
                      : ''
                  }
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // 4. IQ & LOGICAL REASONING — MENSA IQ CHALLENGE
  // -------------------------------------------------------------------------
  async function loadSelfAssessments() {
    const res = await apiJson('/self-assessments');
    state.selfAssessments = res.assessments || [];
  }

  function renderIqReasoning() {
    const logs = state.selfAssessments.filter((a) => a.assessmentType === 'mensa_iq');
    return `
      <div class="gd-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:1rem;">
          <div style="flex:1;min-width:280px;">
            <h3 style="color:var(--navy-deep);margin-bottom:0.5rem;"><i class="fas fa-brain" style="color:var(--ocean-blue);"></i> ${t('IQ & Logical Reasoning — Mensa IQ Challenge', 'الذكاء والتفكير المنطقي — تحدي منسا')}</h3>
            <p style="font-size:0.9rem;color:var(--slate);margin-bottom:0.75rem;">
              ${t(
                'Explore abstract reasoning, pattern recognition, and structured problem-solving through Mensa’s official online practice challenge.',
                'استكشف التفكير التحليلي والمنطقي والتعرف على الأنماط وحل المشكلات عبر التحدي التدريبي الرسمي من منسا.'
              )}
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1rem;">
              <a href="https://www.mensa.org/mensa-iq-challenge/" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
                <i class="fas fa-arrow-up-right-from-square"></i> ${t('Take the Mensa IQ Challenge', 'بدء تحدي منسا للتفكير المنطقي')}
              </a>
              <a href="https://www.mensa.org/getting-your-iq-tested-faqs/" target="_blank" rel="noopener noreferrer" class="btn btn-outline">
                <i class="fas fa-circle-info"></i> ${t('Official Mensa Testing FAQs', 'الأسئلة الشائعة الرسمية')}
              </a>
            </div>
          </div>
          <div style="background:var(--ice-blue);padding:1rem 1.25rem;border-radius:var(--radius-md);min-width:240px;">
            <strong style="color:var(--navy-deep);display:block;margin-bottom:0.35rem;">${t('Assessment Format', 'مواصفات التحدي')}</strong>
            <div style="font-size:0.85rem;">• 35 logical & visual puzzles</div>
            <div style="font-size:0.85rem;">• 25-minute time limit</div>
            <div style="font-size:0.85rem;">• Intended for practice & entertainment</div>
            <div style="font-size:0.85rem;">• Zero student data sent from this portal</div>
          </div>
        </div>

        <div class="gd-disclaimer">
          <strong><i class="fas fa-triangle-exclamation"></i> ${t('Important Disclaimer:', 'تنبيه هام:')}</strong>
          "The Mensa IQ Challenge is an online practice challenge. It is not an official, supervised IQ assessment and cannot be used to qualify for Mensa membership."
        </div>
      </div>

      <div class="gd-grid-2">
        <div class="gd-card">
          <h4 style="color:var(--navy-deep);margin-bottom:0.6rem;">${t('Understanding Analytical & Logical Reasoning', 'فهم التفكير التحليلي والمنطقي')}</h4>
          <ul style="padding-left:1.2rem;font-size:0.86rem;line-height:1.7;">
            <li><strong>${t('What IQ attempts to measure:', 'ماذا يقيس اختبار الذكاء:')}</strong> ${t('Fluid pattern recognition, abstract spatial/logical inference, and deductive problem-solving speed.', 'القدرة على اكتشاف الأنماط المجردة والاستدلال المنطقي وسرعة حل المشكلات.')}</li>
            <li><strong>${t('Value in career & academia:', 'الأهمية الأكاديمية والمهنية:')}</strong> ${t('Structured analytical thinking supports debugging, financial modeling, system design, and data analysis.', 'يدعم التفكير التحليلي مجالات البرمجة والتحليل المالي وتصميم النظم وتحليل البيانات.')}</li>
            <li><strong>${t('Intelligence vs. other capabilities:', 'الفرق عن المهارات الأخرى:')}</strong> ${t('IQ differs from domain knowledge, creativity, emotional intelligence (EQ), and practical workplace execution.', 'يختلف عن المعرفة المكتسبة، والإبداع، والذكاء العاطفي، والمهارات العملية.')}</li>
            <li><strong>${t('Limitations of online practice:', 'حدود التقييمات الإلكترونية:')}</strong> ${t('Unproctored online puzzles are affected by familiarity, fatigue, and timing and are never clinical or diagnostic.', 'التجارب التدريبية عبر الإنترنت تتأثر بالتعود والإرهاق ولا تُعد قياساً رسمياً.')}</li>
          </ul>
        </div>

        <div class="gd-card">
          <h4 style="color:var(--navy-deep);margin-bottom:0.5rem;">${t('Optional Self-Reported Reflection (Unverified)', 'تسجيل انطباع شخصي اختياري (غير موثق)')}</h4>
          <p style="font-size:0.8rem;color:var(--slate);margin-bottom:0.75rem;">${t('Completely optional. Stored privately as unverified personal notes and never used for employability or academic ranking.', 'اختياري تماماً؛ يُحفظ كملاحظة شخصية غير موثقة ولا يُستخدم في أي تقييم أو ترتيب.')}</p>
          <div class="form-group">
            <label>${t('Self-Reported Practice Score / Outcome', 'النتيجة المسجلة شخصياً')}</label>
            <input id="mensaResultInput" class="form-control" placeholder="e.g. Completed 35 puzzles, score 115 (practice)">
          </div>
          <div class="form-group">
            <label>${t('Personal Reflection', 'ملاحظات وتأملات شخصية')}</label>
            <textarea id="mensaNotesInput" class="form-control" rows="2" placeholder="What puzzle patterns felt strongest or most challenging?"></textarea>
          </div>
          <button type="button" class="btn btn-outline" onclick="window.GraduateDev.saveSelfAssessment('mensa_iq')">${t('Save Optional Reflection', 'حفظ الملاحظة')}</button>

          ${
            logs.length
              ? `<div style="margin-top:0.85rem;">${logs
                  .map(
                    (l) => `<div style="padding:0.55rem;background:var(--ice-blue);border-radius:var(--radius-md);margin-bottom:0.4rem;font-size:0.8rem;display:flex;justify-content:space-between;align-items:center;">
                      <div><span class="gd-badge gd-badge-unverified">Unverified Self-Report</span> <strong>${esc(l.selfReportedResult)}</strong><div>${esc(l.reflectionNotes)}</div></div>
                      <button type="button" class="btn btn-outline" style="padding:0.2rem 0.45rem;font-size:0.72rem;" onclick="window.GraduateDev.deleteSelfAssessment('${l.id}')"><i class="fas fa-trash"></i></button>
                    </div>`
                  )
                  .join('')}</div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // 5. PERSONALITY & COGNITIVE PREFERENCES — SAKINORVA
  // -------------------------------------------------------------------------
  function renderPersonalityCognitive() {
    const logs = state.selfAssessments.filter((a) => a.assessmentType === 'sakinorva_cognitive');
    const fns = [
      ['Ti', 'Introverted Thinking', 'Internal logical consistency, precision, and decomposing systems from first principles.'],
      ['Te', 'Extraverted Thinking', 'Organizing external systems, measurable efficiency, procedures, and objective execution.'],
      ['Fi', 'Introverted Feeling', 'Personal values, authenticity, ethical alignment, and internal conviction.'],
      ['Fe', 'Extraverted Feeling', 'Group harmony, empathy, shared social norms, and interpersonal coordination.'],
      ['Ni', 'Introverted Intuition', 'Synthesizing underlying patterns, long-term foresight, and singular conceptual models.'],
      ['Ne', 'Extraverted Intuition', 'Divergent brainstorming, exploring possibilities, and connecting novel ideas.'],
      ['Si', 'Introverted Sensing', 'Detailed memory of precedent, reliability, structured routines, and verified experience.'],
      ['Se', 'Extraverted Sensing', 'Real-time situational awareness, hands-on adaptability, and immediate action.'],
    ];

    return `
      <div class="gd-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:1rem;">
          <div style="flex:1;min-width:280px;">
            <h3 style="color:var(--navy-deep);margin-bottom:0.5rem;"><i class="fas fa-user-astronaut" style="color:var(--ocean-blue);"></i> ${t('Personality & Cognitive Preferences — Sakinorva', 'تفضيلات الشخصية والوظائف الإدراكية')}</h3>
            <p style="font-size:0.9rem;color:var(--slate);">
              ${t(
                'Explore how you prefer to gather information, make decisions, and collaborate in teams through cognitive function typology.',
                'استكشف تفضيلاتك في جمع المعلومات واتخاذ القرارات والعمل الجماعي عبر إطار الوظائف الإدراكية.'
              )}
            </p>
          </div>
          <a href="https://sakinorva.net/functions" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
            <i class="fas fa-arrow-up-right-from-square"></i> ${t('Explore My Cognitive Preferences', 'استكشاف الوظائف الإدراكية (Sakinorva)')}
          </a>
        </div>

        <div class="gd-disclaimer">
          <strong><i class="fas fa-circle-info"></i> ${t('Educational & Non-Clinical Disclaimer:', 'إخلاء مسؤولية علمي ومهني:')}</strong>
          ${t(
            'This resource is for personal self-reflection only. It is not a clinical diagnosis, not an official MBTI® assessment, and personality categories are not scientifically established neurological structures. Self-reported results are never used to determine employability, restrict academic opportunities, rank students, or make administrative decisions.',
            'هذا الاستكشاف للتأمل الشخصي فقط وليس تشخيصاً سريرياً أو اختبار MBTI رسمياً، ولا تمثل التصنيفات بنى عصبية مثبتة علمياً، ولا تُستخدم مطلقاً في تقييم التوظيف أو ترتيب الطلاب.'
          )}
        </div>

        <p style="font-size:0.86rem;color:var(--text-main);margin-bottom:0.75rem;">
          <strong>${t('Preferences vs. Abilities:', 'الفرق بين التفضيلات والقدرات:')}</strong>
          ${t(
            'A cognitive preference reflects how you naturally incline to process information or reach conclusions—it does not measure competence or limit which skills you can learn.',
            'التفضيل الإدراكي يعبر عن الأسلوب المريح لك في التفكير ولا يقيس مستوى مهارتك أو يحد من قدراتك المكتسبة.'
          )}
        </p>

        <div class="gd-fn-grid">
          ${fns
            .map(
              ([code, title, desc]) => `
            <div class="gd-fn-card">
              <strong>${esc(title)} (${esc(code)})</strong>
              <span style="font-size:0.82rem;color:var(--slate);">${esc(desc)}</span>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="gd-card">
        <h4 style="color:var(--navy-deep);margin-bottom:0.5rem;">${t('Optional Self-Reported Cognitive Reflection (Unverified)', 'تسجيل انطباع شخصي اختياري (غير موثق)')}</h4>
        <div class="gd-grid-2">
          <div>
            <div class="form-group">
              <label>${t('Self-Reported Top Functions / Type Summary', 'ملخص التفضيلات المسجلة')}</label>
              <input id="sakinorvaResultInput" class="form-control" placeholder="e.g. Strongest preferences: Ti / Ne">
            </div>
            <div class="form-group">
              <label>${t('Teamwork & Communication Reflection', 'تأملات حول أسلوب العمل الجماعي')}</label>
              <textarea id="sakinorvaNotesInput" class="form-control" rows="2" placeholder="How do you prefer to collaborate and solve problems?"></textarea>
            </div>
            <button type="button" class="btn btn-outline" onclick="window.GraduateDev.saveSelfAssessment('sakinorva_cognitive')">${t('Save Optional Reflection', 'حفظ الملاحظة')}</button>
          </div>
          <div>
            ${
              logs.length === 0
                ? `<p style="font-size:0.84rem;color:var(--slate);">${t('No optional reflections saved.', 'لا توجد ملاحظات محفوظة.')}</p>`
                : logs
                    .map(
                      (l) => `<div style="padding:0.6rem;background:var(--ice-blue);border-radius:var(--radius-md);margin-bottom:0.4rem;font-size:0.82rem;display:flex;justify-content:space-between;align-items:center;">
                        <div><span class="gd-badge gd-badge-unverified">Unverified Self-Report</span> <strong>${esc(l.selfReportedResult)}</strong><div>${esc(l.reflectionNotes)}</div></div>
                        <button type="button" class="btn btn-outline" style="padding:0.2rem 0.45rem;font-size:0.72rem;" onclick="window.GraduateDev.deleteSelfAssessment('${l.id}')"><i class="fas fa-trash"></i></button>
                      </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // 6. ENGLISH LEVEL ASSESSMENT — EF SET
  // -------------------------------------------------------------------------
  function renderEfsetEnglish() {
    const logs = state.selfAssessments.filter((a) => a.assessmentType === 'efset_english');
    const cefrLevels = [
      { lvl: 'A1 / A2', name: 'Basic User', desc: 'Everyday expressions, simple workplace instructions, and foundational reading.' },
      { lvl: 'B1', name: 'Intermediate', desc: 'Clear standard communication, familiar work topics, and routine correspondence.' },
      { lvl: 'B2', name: 'Upper Intermediate', desc: 'Fluent technical/business discussions, clear reports, and multinational collaboration.' },
      { lvl: 'C1', name: 'Advanced', desc: 'Complex academic/technical texts, spontaneous expression, and leadership communication.' },
      { lvl: 'C2', name: 'Proficient', desc: 'Near-native precision in nuanced professional, academic, and executive contexts.' },
    ];

    return `
      <div class="gd-card">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:1rem;">
          <div style="flex:1;min-width:280px;">
            <h3 style="color:var(--navy-deep);margin-bottom:0.5rem;"><i class="fas fa-language" style="color:var(--ocean-blue);"></i> ${t('English Level Assessment — EF SET', 'تحديد مستوى اللغة الإنجليزية — EF SET')}</h3>
            <p style="font-size:0.9rem;color:var(--slate);margin-bottom:0.75rem;">
              ${t(
                'Benchmark your English reading, listening, and communication proficiency against the international CEFR standard (A1 to C2) with EF SET’s free online assessment.',
                'قس مستوى إتقانك للغة الإنجليزية وفق الإطار الأوروبي المرجعي العام (A1 إلى C2) عبر اختبار EF SET المجاني عبر الإنترنت.'
              )}
            </p>
            <div style="display:flex;flex-wrap:wrap;gap:0.75rem;margin-top:1rem;">
              <a href="https://www.efset.org/" target="_blank" rel="noopener noreferrer" class="btn btn-primary">
                <i class="fas fa-arrow-up-right-from-square"></i> ${t('Take the EF SET Assessment', 'بدء اختبار EF SET للغة الإنجليزية')}
              </a>
              <a href="https://www.efset.org/cefr/" target="_blank" rel="noopener noreferrer" class="btn btn-outline">
                <i class="fas fa-circle-info"></i> ${t('About CEFR Levels (A1–C2)', 'دليل مستويات CEFR')}
              </a>
            </div>
          </div>
          <div style="background:var(--ice-blue);padding:1rem 1.25rem;border-radius:var(--radius-md);min-width:240px;">
            <strong style="color:var(--navy-deep);display:block;margin-bottom:0.35rem;">${t('Assessment Format', 'مواصفات الاختبار')}</strong>
            <div style="font-size:0.85rem;">• Free standardized online English test</div>
            <div style="font-size:0.85rem;">• Aligned with CEFR (A1 – C2)</div>
            <div style="font-size:0.85rem;">• 15-min Quick Check or 50-min Certificate</div>
            <div style="font-size:0.85rem;">• Zero student data sent from this portal</div>
          </div>
        </div>

        <div class="gd-disclaimer">
          <strong><i class="fas fa-triangle-exclamation"></i> ${t('Important Disclaimer:', 'تنبيه هام:')}</strong>
          ${t(
            'EF SET is an independent external English assessment. Self-reported results saved below are personal unverified records and do not replace official Sadat Academy language credentials.',
            'اختبار EF SET هو تقييم خارجي مستقل. النتائج المسجلة أدناه هي ملاحظات شخصية غير موثقة ولا تُعد شهادة لغوية رسمية من الأكاديمية.'
          )}
        </div>
      </div>

      <div class="gd-card">
        <h4 style="color:var(--navy-deep);margin-bottom:0.75rem;">${t('CEFR Proficiency Levels (Useful for Your CV Languages Section)', 'مستويات الكفاءة الأوروبية CEFR (مفيدة لقسم اللغات بالسيرة الذاتية)')}</h4>
        <div class="gd-grid-2">
          ${cefrLevels
            .map(
              (c) => `
            <div style="padding:0.75rem;background:var(--ice-blue);border-radius:var(--radius-md);">
              <strong style="color:var(--navy-deep);">${c.lvl} — ${c.name}</strong>
              <p style="font-size:0.8rem;color:var(--slate);margin:0.2rem 0 0;">${c.desc}</p>
            </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="gd-card">
        <h4 style="color:var(--navy-deep);margin-bottom:0.5rem;">${t('Optional Self-Reported Result & Reflection (Unverified)', 'تسجيل النتيجة والملاحظات اختيارياً (غير موثق)')}</h4>
        <p style="font-size:0.8rem;color:var(--slate);margin-bottom:0.75rem;">${t('Optional personal log. You can also update your Languages section in the AI CV Builder.', 'سجل شخصي اختياري؛ ويمكنك استخدام مستواك في قسم اللغات بمنشئ السيرة الذاتية.')}</p>
        <div class="gd-grid-2">
          <div>
            <div class="form-group">
              <label>${t('Self-Reported CEFR Level / Score', 'المستوى / الدرجة المسجلة')}</label>
              <input id="efsetResultInput" class="form-control" placeholder="e.g. C1 Advanced (66/100)">
            </div>
            <div class="form-group">
              <label>${t('Skill Notes (Reading / Listening / Speaking)', 'ملاحظات المهارات اللغوية')}</label>
              <textarea id="efsetNotesInput" class="form-control" rows="2" placeholder="Which English skills do you want to strengthen next?"></textarea>
            </div>
            <button type="button" class="btn btn-outline" onclick="window.GraduateDev.saveSelfAssessment('efset_english')">${t('Save Optional Reflection', 'حفظ النتيجة')}</button>
          </div>
          <div>
            ${
              logs.length === 0
                ? `<p style="font-size:0.84rem;color:var(--slate);">${t('No optional EF SET records saved.', 'لا توجد سجلات محفوظة.')}</p>`
                : logs
                    .map(
                      (l) => `<div style="padding:0.6rem;background:var(--ice-blue);border-radius:var(--radius-md);margin-bottom:0.4rem;font-size:0.82rem;display:flex;justify-content:space-between;align-items:center;">
                        <div><span class="gd-badge gd-badge-unverified">Unverified Self-Report</span> <strong>${esc(l.selfReportedResult)}</strong><div>${esc(l.reflectionNotes)}</div></div>
                        <button type="button" class="btn btn-outline" style="padding:0.2rem 0.45rem;font-size:0.72rem;" onclick="window.GraduateDev.deleteSelfAssessment('${l.id}')"><i class="fas fa-trash"></i></button>
                      </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;
  }

  // -------------------------------------------------------------------------
  // Public Controller API
  // -------------------------------------------------------------------------
  window.GraduateDev = {
    async setTool(toolKey) {
      state.activeTool = toolKey;
      state.error = null;
      await this.render(true);
    },

    async render(forceReload = false) {
      renderShell(`<p class="text-muted" style="padding:2rem;text-align:center;"><i class="fas fa-spinner fa-spin"></i> Loading...</p>`);
      try {
        if (state.activeTool === 'cvBuilder') {
          await loadCvBuilder(forceReload && !state.cvData);
          renderShell(renderCvBuilder());
        } else if (state.activeTool === 'referenceLetters') {
          await loadReferenceLetters();
          renderShell(renderReferenceLetters());
        } else if (state.activeTool === 'iqReasoning') {
          await loadSelfAssessments();
          renderShell(renderIqReasoning());
        } else if (state.activeTool === 'personalityCognitive') {
          await loadSelfAssessments();
          renderShell(renderPersonalityCognitive());
        } else if (state.activeTool === 'efsetEnglish') {
          await loadSelfAssessments();
          renderShell(renderEfsetEnglish());
        }
      } catch (err) {
        state.error = err.message;
        renderShell('');
      }
    },

    // CV Builder actions
    updateCvMeta(k, v) {
      if (k === 'title') state.cvTitle = v;
    },
    updateCvOpt(k, v) {
      state.cvData.options = { ...(state.cvData.options || {}), [k]: v };
      renderShell(renderCvBuilder());
    },
    updateCvField(k, v) {
      state.cvData[k] = v;
      renderShell(renderCvBuilder());
    },
    updatePersonal(k, v) {
      state.cvData.personal = { ...(state.cvData.personal || {}), [k]: v };
      renderShell(renderCvBuilder());
    },
    updateEdu(k, v) {
      if (!state.cvData.education || !state.cvData.education[0]) state.cvData.education = [{}];
      state.cvData.education[0][k] = v;
      renderShell(renderCvBuilder());
    },
    updateSkillsFlat(val) {
      const items = val.split(',').map((s) => s.trim()).filter(Boolean);
      state.cvData.skills = items.length ? [{ group: 'Core Skills', items }] : [];
      renderShell(renderCvBuilder());
    },
    editItem(section, idx) {
      if (!state.cvEditing) state.cvEditing = {};
      state.cvEditing[`${section}:${idx}`] = true;
      renderShell(renderCvBuilder());
    },
    confirmItem(section, idx) {
      if (!state.cvEditing) state.cvEditing = {};
      delete state.cvEditing[`${section}:${idx}`];
      renderShell(renderCvBuilder());
    },
    addExp() {
      if (!Array.isArray(state.cvData.experience)) state.cvData.experience = [];
      if (!state.cvEditing) state.cvEditing = {};
      const idx = state.cvData.experience.length;
      state.cvData.experience.push({ title: '', company: '', start: '', end: '', current: false, link: '', bullets: [] });
      state.cvEditing[`exp:${idx}`] = true;
      renderShell(renderCvBuilder());
    },
    removeExp(idx) {
      if (!Array.isArray(state.cvData.experience)) return;
      state.cvData.experience.splice(idx, 1);
      if (state.cvEditing) delete state.cvEditing[`exp:${idx}`];
      renderShell(renderCvBuilder());
    },
    updateExp(idx, k, v) {
      if (!Array.isArray(state.cvData.experience)) state.cvData.experience = [];
      if (!state.cvData.experience[idx]) {
        state.cvData.experience[idx] = { title: '', company: '', start: '', end: '', current: false, link: '', bullets: [] };
      }
      if (k === 'bullets') {
        state.cvData.experience[idx].bullets = v.split('\n').map((s) => s.trim()).filter(Boolean);
      } else if (k === 'current') {
        state.cvData.experience[idx].current = Boolean(v);
        if (v) state.cvData.experience[idx].end = '';
      } else {
        state.cvData.experience[idx][k] = v;
      }
      renderShell(renderCvBuilder());
    },
    addCourse() {
      if (!Array.isArray(state.cvData.courses)) state.cvData.courses = [];
      if (!state.cvEditing) state.cvEditing = {};
      const idx = state.cvData.courses.length;
      state.cvData.courses.push({ name: '', provider: '', date: '', link: '' });
      state.cvEditing[`course:${idx}`] = true;
      renderShell(renderCvBuilder());
    },
    removeCourse(idx) {
      if (!Array.isArray(state.cvData.courses)) return;
      state.cvData.courses.splice(idx, 1);
      if (state.cvEditing) delete state.cvEditing[`course:${idx}`];
      renderShell(renderCvBuilder());
    },
    updateCourse(idx, k, v) {
      if (!Array.isArray(state.cvData.courses)) state.cvData.courses = [];
      if (!state.cvData.courses[idx]) state.cvData.courses[idx] = { name: '', provider: '', date: '', link: '' };
      state.cvData.courses[idx][k] = v;
      renderShell(renderCvBuilder());
    },
    addProj() {
      if (!Array.isArray(state.cvData.projects)) state.cvData.projects = [];
      if (!state.cvEditing) state.cvEditing = {};
      const idx = state.cvData.projects.length;
      state.cvData.projects.push({ name: '', technologies: [], start: '', end: '', link: '', bullets: [] });
      state.cvEditing[`proj:${idx}`] = true;
      renderShell(renderCvBuilder());
    },
    removeProj(idx) {
      if (!Array.isArray(state.cvData.projects)) return;
      state.cvData.projects.splice(idx, 1);
      if (state.cvEditing) delete state.cvEditing[`proj:${idx}`];
      renderShell(renderCvBuilder());
    },
    updateProj(idx, k, v) {
      if (!Array.isArray(state.cvData.projects)) state.cvData.projects = [];
      if (!state.cvData.projects[idx]) {
        state.cvData.projects[idx] = { name: '', technologies: [], start: '', end: '', link: '', bullets: [] };
      }
      state.cvData.projects[idx][k] =
        k === 'technologies'
          ? v.split(',').map((s) => s.trim()).filter(Boolean)
          : k === 'bullets'
          ? v.split('\n').map((s) => s.trim()).filter(Boolean)
          : v;
      renderShell(renderCvBuilder());
    },
    addLang() {
      if (!Array.isArray(state.cvData.languages)) state.cvData.languages = [];
      state.cvData.languages.push({ language: '', overall: 'B2' });
      renderShell(renderCvBuilder());
    },
    removeLang(idx) {
      if (!Array.isArray(state.cvData.languages)) return;
      state.cvData.languages.splice(idx, 1);
      renderShell(renderCvBuilder());
    },
    updateLang(idx, k, v) {
      if (!Array.isArray(state.cvData.languages)) state.cvData.languages = [];
      if (!state.cvData.languages[idx]) state.cvData.languages[idx] = { language: '', overall: 'B2' };
      state.cvData.languages[idx][k] = v;
      renderShell(renderCvBuilder());
    },
    setTargetJob(jobId) {
      state.cvTargetJobId = jobId;
      const jobs = getEval()?.topJobs || state.cvProvenance?.topJobs || [];
      const jb = jobs.find((j) => String(j.job_id) === String(jobId));
      if (jb && !state.cvData.headline) state.cvData.headline = jb.title;
      renderShell(renderCvBuilder());
    },
    async newCvVersion() {
      state.error = null;
      state.activeCvId = null;
      state.cvExportResult = null;
      await loadCvBuilder(true);
      renderShell(renderCvBuilder());
    },
    loadCvVersion(id) {
      const found = state.cvList.find((c) => c.id === id);
      if (!found) return;
      state.activeCvId = found.id;
      state.cvTitle = found.title;
      state.cvData = JSON.parse(JSON.stringify(found.cvData));
      state.cvTargetJobId = found.targetJobId || '';
      state.cvExportResult = found.atsReport;
      renderShell(renderCvBuilder());
    },
    async saveCvVersion() {
      state.error = null;
      try {
        const body = {
          title: state.cvTitle,
          template: state.cvData?.options?.template || 'modern',
          layout: state.cvData?.options?.layout || 'graduate',
          language: state.cvData?.options?.language || 'en',
          targetJobId: state.cvTargetJobId || null,
          cvData: cleanCvForPayload(state.cvData),
        };
        const res = state.activeCvId
          ? await apiJson(`/cv/${state.activeCvId}`, { method: 'PUT', body: JSON.stringify(body) })
          : await apiJson('/cv', { method: 'POST', body: JSON.stringify(body) });
        state.activeCvId = res.cv.id;
        await loadCvBuilder(false);
        renderShell(renderCvBuilder());
      } catch (err) {
        state.error = err.message;
        renderShell(renderCvBuilder());
      }
    },
    async deleteCvVersion(id) {
      await apiJson(`/cv/${id}`, { method: 'DELETE' });
      if (state.activeCvId === id) state.activeCvId = null;
      await loadCvBuilder(false);
      renderShell(renderCvBuilder());
    },
    async runCvAi(action) {
      state.error = null;
      try {
        const res = await apiJson('/cv/ai-assist', {
          method: 'POST',
          body: JSON.stringify({ action, cvData: cleanCvForPayload(state.cvData), targetJobId: state.cvTargetJobId }),
        });
        state.cvAiResult = res;
        state.cvAiAction = action;
        state.cvAiModalOpen = true;
        renderShell(renderCvBuilder());
      } catch (err) {
        state.error = err.message;
        renderShell(renderCvBuilder());
      }
    },
    closeCvAiModal() {
      state.cvAiModalOpen = false;
      renderShell(renderCvBuilder());
    },
    applyAiSummary() {
      if (state.cvAiResult?.suggestion) {
        state.cvData.summary = state.cvAiResult.suggestion;
        state.cvAiModalOpen = false;
        renderShell(renderCvBuilder());
      }
    },
    applyAiSkills() {
      const checked = Array.from(document.querySelectorAll('.cv-ai-skill-chk:checked')).map((el) => el.value).filter(Boolean);
      const existing = (state.cvData.skills || []).flatMap((g) => g.items || []).filter(hasText);
      const merged = Array.from(new Set([...existing, ...checked]));
      state.cvData.skills = merged.length ? [{ group: 'Core Skills', items: merged }] : [];
      state.cvAiModalOpen = false;
      renderShell(renderCvBuilder());
    },
    async exportCv() {
      state.error = null;
      try {
        if (!state.activeCvId) await this.saveCvVersion();
        const jobs = getEval()?.topJobs || state.cvProvenance?.topJobs || [];
        const jb = jobs.find((j) => String(j.job_id) === String(state.cvTargetJobId));
        const jobSkills = jb ? (jb.skills_detail || []).map((s) => s.skill) : null;
        const res = await apiJson(`/cv/${state.activeCvId}/export`, {
          method: 'POST',
          body: JSON.stringify({
            cvData: cleanCvForPayload(state.cvData),
            template: state.cvData?.options?.template || 'modern',
            jobSkills,
          }),
        });
        state.cvExportResult = res;
        await loadCvBuilder(false);
        renderShell(renderCvBuilder());
      } catch (err) {
        const details = err.problems ? err.problems.map((p) => `${p.path}: ${p.message}`).join(' | ') : '';
        state.error = details ? `${err.message} — ${details}` : err.message;
        renderShell(renderCvBuilder());
      }
    },

    // OCR Scanner actions
    setOcrDocType(val) {
      state.ocrDocType = val;
    },
    selectOcrScan(id) {
      state.activeScan = state.ocrScans.find((s) => s.id === id) || null;
      renderShell(renderOcrScanner());
    },
    async submitOcrScan() {
      state.error = null;
      const file = document.getElementById('ocrFileInput')?.files?.[0];
      if (!file) {
        state.error = 'Please choose a JPG, PNG, or WEBP document image.';
        renderShell(renderOcrScanner());
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        state.error = 'File exceeds 10 MB limit.';
        renderShell(renderOcrScanner());
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const res = await apiJson('/ocr/extract', {
            method: 'POST',
            body: JSON.stringify({
              docType: state.ocrDocType,
              filename: file.name,
              mimeType: file.type || 'image/jpeg',
              fileBase64: reader.result,
              useLlmFallback: true,
            }),
          });
          state.activeScan = res.scan;
          await loadOcrScanner();
          renderShell(renderOcrScanner());
        } catch (err) {
          state.error = err.message;
          renderShell(renderOcrScanner());
        }
      };
      reader.readAsDataURL(file);
    },
    async saveOcrReview(reviewStatus) {
      if (!state.activeScan) return;
      state.error = null;
      try {
        let correctedData = {};
        if (state.activeScan.docType.includes('transcript')) {
          correctedData = JSON.parse(document.getElementById('ocrTranscriptJson').value || '{}');
        } else {
          document.querySelectorAll('.ocr-field').forEach((el) => {
            correctedData[el.dataset.key] = el.value.trim();
          });
        }
        const res = await apiJson(`/ocr/scans/${state.activeScan.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ correctedData, reviewStatus }),
        });
        state.activeScan = res.scan;
        await loadOcrScanner();
        renderShell(renderOcrScanner());
      } catch (err) {
        state.error = err.message;
        renderShell(renderOcrScanner());
      }
    },
    async deleteOcrScan(id) {
      await apiJson(`/ocr/scans/${id}`, { method: 'DELETE' });
      if (state.activeScan?.id === id) state.activeScan = null;
      await loadOcrScanner();
      renderShell(renderOcrScanner());
    },
    applyScanToCv() {
      if (!state.activeScan) return;
      const d = state.activeScan.correctedData || state.activeScan.rawExtracted || {};
      if (!state.cvData) state.cvData = { personal: {}, education: [{}], options: { template: 'modern' } };
      if (d.name && !state.cvData.personal?.full_name) state.cvData.personal.full_name = d.name;
      if (d.gpa && state.cvData.education?.[0]) state.cvData.education[0].gpa = String(d.gpa);
      if (d.major && state.cvData.education?.[0]) state.cvData.education[0].field = String(d.major);
      this.setTool('cvBuilder');
    },

    // Reference Letters actions
    async submitRefLetter(e) {
      e.preventDefault();
      state.error = null;
      const authorVal = document.getElementById('refAuthorSelect').value;
      const [authorName, authorDept] = authorVal ? authorVal.split('|') : ['', ''];
      try {
        const res = await apiJson('/reference-letters', {
          method: 'POST',
          body: JSON.stringify({
            category: document.getElementById('refCategory').value,
            preferredLanguage: document.getElementById('refLanguage').value,
            requestedAuthorName: authorName,
            requestedAuthorDepartment: authorDept,
            requestedAuthorCustom: document.getElementById('refAuthorCustom').value,
            authorReason: document.getElementById('refAuthorReason').value,
            recipientOrg: document.getElementById('refRecipientOrg').value,
            recipientName: document.getElementById('refRecipientName').value,
            recipientCountry: document.getElementById('refRecipientCountry').value,
            recipientEmail: document.getElementById('refRecipientEmail').value,
            opportunityTitle: document.getElementById('refOpportunity').value,
            requestedCompletionDate: document.getElementById('refDueDate').value,
            applicationPurpose: document.getElementById('refPurpose').value,
            achievements: document.getElementById('refHighlights').value,
            attachedCvId: document.getElementById('refAttachedCv').value || null,
            accuracyConfirmed: document.getElementById('refConfirmAccuracy').checked,
          }),
        });
        state.selectedLetter = res.request;
        await loadReferenceLetters();
        await this.selectRefLetter(res.request.id);
      } catch (err) {
        state.error = err.message;
        renderShell(renderReferenceLetters());
      }
    },
    async selectRefLetter(id) {
      const res = await apiJson(`/reference-letters/${id}`);
      state.selectedLetter = res.request;
      state.selectedLetterEvents = res.events || [];
      renderShell(renderReferenceLetters());
    },
    async studentProvideInfo(id) {
      const info = document.getElementById('refExtraInfoInput')?.value || '';
      await apiJson(`/reference-letters/${id}/student-action`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'provide_info', additionalInfo: info }),
      });
      await loadReferenceLetters();
      await this.selectRefLetter(id);
    },
    async studentCancelRef(id) {
      await apiJson(`/reference-letters/${id}/student-action`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'cancel' }),
      });
      await loadReferenceLetters();
      await this.selectRefLetter(id);
    },
    async adminUpdateRef(id) {
      await apiJson(`/reference-letters/${id}/admin-action`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: document.getElementById('refAdminStatus').value,
          assignedAuthorName: document.getElementById('refAdminAuthor').value,
          internalNotes: document.getElementById('refAdminInternalNote').value,
        }),
      });
      await loadReferenceLetters();
      await this.selectRefLetter(id);
    },

    // Self Assessments (Mensa / Sakinorva / EF SET)
    async saveSelfAssessment(type) {
      const cfg = {
        mensa_iq: { res: 'mensaResultInput', notes: 'mensaNotesInput', view: renderIqReasoning },
        sakinorva_cognitive: { res: 'sakinorvaResultInput', notes: 'sakinorvaNotesInput', view: renderPersonalityCognitive },
        efset_english: { res: 'efsetResultInput', notes: 'efsetNotesInput', view: renderEfsetEnglish },
      }[type];
      if (!cfg) return;
      const resultEl = document.getElementById(cfg.res);
      const notesEl = document.getElementById(cfg.notes);
      await apiJson('/self-assessments', {
        method: 'POST',
        body: JSON.stringify({
          assessmentType: type,
          selfReportedResult: resultEl?.value || '',
          reflectionNotes: notesEl?.value || '',
        }),
      });
      await loadSelfAssessments();
      renderShell(cfg.view());
    },
    async deleteSelfAssessment(id) {
      await apiJson(`/self-assessments/${id}`, { method: 'DELETE' });
      await loadSelfAssessments();
      const view =
        state.activeTool === 'iqReasoning'
          ? renderIqReasoning()
          : state.activeTool === 'efsetEnglish'
          ? renderEfsetEnglish()
          : renderPersonalityCognitive();
      renderShell(view);
    },
  };
})();
