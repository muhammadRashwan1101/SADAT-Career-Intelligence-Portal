/**
 * SADAT Career Intelligence — Native Career Pages Directory
 * Styled natively with Sadat Academy design tokens (--navy-deep, --ocean-blue, --ice-blue).
 * Maps every organization directly to its exact local logo in /career-directory/logos/.
 */
(function () {
  const ORGS = [
    // Technology & AI
    ['Google', 'Technology & AI', 'Global', 'https://www.google.com/about/careers/applications/', 'google.com'],
    ['Microsoft', 'Technology & AI', 'Global', 'https://careers.microsoft.com/', 'microsoft.com'],
    ['Amazon', 'Technology & AI', 'Global', 'https://www.amazon.jobs/', 'amazon.jobs'],
    ['Amazon Web Services: data centers', 'Technology & AI', 'Global', 'https://atoz.amazon/en-gb/jobs/teams/amazon-web-services/data-centers#jobs-search', 'aws.amazon.com', 'Data center roles'],
    ['Apple', 'Technology & AI', 'Global', 'https://jobs.apple.com/', 'apple.com'],
    ['Meta', 'Technology & AI', 'Global', 'https://www.metacareers.com/', 'meta.com'],
    ['NVIDIA', 'Technology & AI', 'Global', 'https://www.nvidia.com/en-us/about-nvidia/careers/', 'nvidia.com'],
    ['Anthropic', 'Technology & AI', 'Global', 'https://www.anthropic.com/careers', 'anthropic.com'],
    ['OpenAI', 'Technology & AI', 'Global', 'https://openai.com/careers/', 'openai.com'],
    ['IBM', 'Technology & AI', 'Global', 'https://www.ibm.com/careers', 'ibm.com'],
    ['Oracle', 'Technology & AI', 'Global', 'https://careers.oracle.com/', 'oracle.com'],
    ['Cisco', 'Technology & AI', 'Global', 'https://jobs.cisco.com/', 'cisco.com'],
    ['Intel', 'Technology & AI', 'Global', 'https://jobs.intel.com/', 'intel.com'],
    ['SAP', 'Technology & AI', 'Global', 'https://jobs.sap.com/', 'sap.com'],
    ['Salesforce', 'Technology & AI', 'Global', 'https://careers.salesforce.com/', 'salesforce.com'],
    ['Dell Technologies', 'Technology & AI', 'Global', 'https://jobs.dell.com/', 'dell.com'],
    ['Samsung', 'Technology & AI', 'Global', 'https://www.samsung.com/us/careers/', 'samsung.com'],
    ['Siemens', 'Technology & AI', 'Global', 'https://jobs.siemens.com/', 'siemens.com'],
    ['Uber', 'Technology & AI', 'Global', 'https://www.uber.com/us/en/careers/', 'uber.com'],
    ['Netflix', 'Technology & AI', 'Global', 'https://jobs.netflix.com/', 'netflix.com'],
    ['Spotify', 'Technology & AI', 'Global', 'https://www.lifeatspotify.com/jobs', 'spotify.com'],
    ['Booking.com', 'Technology & AI', 'Global', 'https://careers.booking.com/', 'booking.com'],
    ['Instabug', 'Technology & AI', 'Egypt', 'https://www.instabug.com/jobs', 'instabug.com'],
    ['Careem', 'Technology & AI', 'MENA', 'https://careem.com/en-AE/careers', 'careem.com'],
    ['Fawry', 'Technology & AI', 'Egypt', 'https://wuzzuf.net/jobs/careers/Fawry-Egypt-7193', 'fawry.com', 'Listed on Wuzzuf'],
    // Telecom
    ['Vodafone Egypt', 'Telecom', 'Egypt', 'https://careers.vodafone.com/egypt/', 'vodafone.com'],
    ['Orange Egypt', 'Telecom', 'Egypt', 'https://orange.jobs/gb/en/africa-middle-east/egypt', 'orange.com'],
    ['Telecom Egypt', 'Telecom', 'Egypt', 'https://www.te.eg/about-te/careers-and-training', 'te.eg'],
    ['Ericsson', 'Telecom', 'Global', 'https://www.ericsson.com/en/careers', 'ericsson.com'],
    ['Nokia', 'Telecom', 'Global', 'https://www.nokia.com/about-us/careers/', 'nokia.com'],
    // Consulting & Finance
    ['CIB Egypt', 'Consulting & Finance', 'Egypt', 'https://www.cibeg.com/en/careers', 'cibeg.com'],
    ['Banque Misr', 'Consulting & Finance', 'Egypt', 'https://banquemisr.com/en/Careers/Key-Hiring-Areas', 'banquemisr.com'],
    ['Deloitte', 'Consulting & Finance', 'Global', 'https://www.deloitte.com/global/en/careers.html', 'deloitte.com'],
    ['PwC', 'Consulting & Finance', 'Global', 'https://www.pwc.com/gx/en/careers.html', 'pwc.com'],
    ['EY', 'Consulting & Finance', 'Global', 'https://www.ey.com/en_gl/careers', 'ey.com'],
    ['KPMG', 'Consulting & Finance', 'Global', 'https://kpmg.com/xx/en/careers.html', 'kpmg.com'],
    ['McKinsey & Company', 'Consulting & Finance', 'Global', 'https://www.mckinsey.com/careers', 'mckinsey.com'],
    ['Boston Consulting Group', 'Consulting & Finance', 'Global', 'https://careers.bcg.com/', 'bcg.com'],
    ['Accenture', 'Consulting & Finance', 'Global', 'https://www.accenture.com/us-en/careers', 'accenture.com'],
    ['HSBC', 'Consulting & Finance', 'Global', 'https://www.hsbc.com/careers', 'hsbc.com'],
    ['Citi', 'Consulting & Finance', 'Global', 'https://jobs.citi.com/', 'citigroup.com'],
    ['J.P. Morgan', 'Consulting & Finance', 'Global', 'https://careers.jpmorgan.com/', 'jpmorganchase.com'],
    ['Goldman Sachs', 'Consulting & Finance', 'Global', 'https://www.goldmansachs.com/careers/', 'goldmansachs.com'],
    // Industry & Energy
    ['Mercedes-Benz Group', 'Industry & Energy', 'Global', 'https://jobs.mercedes-benz.com/en?TargetGroup.Code=2&JobCategory.Code=%5B46%5D', 'mercedes-benz.com', 'Student roles, IT category'],
    ['BMW Group', 'Industry & Energy', 'Global', 'https://www.bmwgroup.jobs/', 'bmwgroup.com'],
    ['Bosch', 'Industry & Energy', 'Global', 'https://www.bosch.com/careers/', 'bosch.com'],
    ['Schneider Electric', 'Industry & Energy', 'Global', 'https://www.se.com/ww/en/about-us/careers/', 'se.com'],
    ['Orascom Construction', 'Industry & Energy', 'Egypt', 'https://careers.orascom.com', 'orascom.com'],
    ['Shell', 'Industry & Energy', 'Global', 'https://www.shell.com/careers.html', 'shell.com'],
    ['BP', 'Industry & Energy', 'Global', 'https://www.bp.com/en/global/corporate/careers.html', 'bp.com'],
    ['TotalEnergies', 'Industry & Energy', 'Global', 'https://careers.totalenergies.com/', 'totalenergies.com'],
    ['SLB', 'Industry & Energy', 'Global', 'https://careers.slb.com/', 'slb.com'],
    // Consumer & Media
    ['Disney: internships (US)', 'Consumer & Media', 'Global', 'https://join.disneycareers.com/global/en/united-states-internships', 'disney.com', 'US internships'],
    ['Unilever', 'Consumer & Media', 'Global', 'https://careers.unilever.com/', 'unilever.com'],
    ['Procter & Gamble', 'Consumer & Media', 'Global', 'https://www.pgcareers.com/', 'pg.com'],
    ['Nestlé', 'Consumer & Media', 'Global', 'https://www.nestle.com/jobs', 'nestle.com'],
    ['The Coca-Cola Company', 'Consumer & Media', 'Global', 'https://careers.coca-colacompany.com/', 'coca-colacompany.com'],
    ['PepsiCo', 'Consumer & Media', 'Global', 'https://www.pepsicojobs.com/', 'pepsico.com'],
    // International organisations
    ['United Nations', 'International organisations', 'Global', 'https://careers.un.org/', 'un.org'],
    ['UN Volunteers (UNV)', 'International organisations', 'Global', 'https://www.unv.org/become-volunteer', 'unv.org', 'Volunteer assignments'],
    ['UNDP', 'International organisations', 'Global', 'https://www.undp.org/careers', 'undp.org'],
    ['UNICEF', 'International organisations', 'Global', 'https://www.unicef.org/careers', 'unicef.org'],
    ['World Health Organization', 'International organisations', 'Global', 'https://careers.who.int/', 'who.int'],
    ['World Bank Group', 'International organisations', 'Global', 'https://www.worldbank.org/en/about/careers', 'worldbank.org'],
    ['IMF', 'International organisations', 'Global', 'https://www.imf.org/en/About/Jobs', 'imf.org'],
    ['African Development Bank', 'International organisations', 'Global', 'https://www.afdb.org/en/about-us/careers', 'afdb.org'],
    ['World Food Programme', 'International organisations', 'Global', 'https://www.wfp.org/careers', 'wfp.org'],
    ['FAO', 'International organisations', 'Global', 'https://www.fao.org/employment/home/en/', 'fao.org'],
    ['UNHCR', 'International organisations', 'Global', 'https://www.unhcr.org/careers', 'unhcr.org'],
    ['UNESCO', 'International organisations', 'Global', 'https://www.unesco.org/en/careers', 'unesco.org'],
    ['UN University (UNU)', 'International organisations', 'Global', 'https://careers.unu.edu', 'unu.edu'],
    ['OECD', 'International organisations', 'Global', 'https://www.oecd.org/en/about/careers.html', 'oecd.org'],
    ['European Union institutions', 'International organisations', 'Global', 'https://eu-careers.europa.eu/', 'europa.eu'],
    // Universities & Research
    ['The American University in Cairo', 'Universities & Research', 'Egypt', 'https://www.aucegypt.edu/about/careers', 'aucegypt.edu'],
    ['KAUST', 'Universities & Research', 'MENA', 'https://www.kaust.edu.sa/en/about/careers', 'kaust.edu.sa'],
    ['Stanford University', 'Universities & Research', 'Global', 'https://careersearch.stanford.edu/', 'stanford.edu'],
    ['MIT', 'Universities & Research', 'Global', 'https://hr.mit.edu/careers', 'mit.edu'],
    ['Harvard University', 'Universities & Research', 'Global', 'https://hr.harvard.edu/jobs', 'harvard.edu'],
    ['University of Oxford', 'Universities & Research', 'Global', 'https://www.ox.ac.uk/about/jobs', 'ox.ac.uk'],
    ['University of Cambridge', 'Universities & Research', 'Global', 'https://www.jobs.cam.ac.uk/', 'cam.ac.uk'],
    ['Imperial College London', 'Universities & Research', 'Global', 'https://www.imperial.ac.uk/jobs/', 'imperial.ac.uk'],
    ['ETH Zurich', 'Universities & Research', 'Global', 'https://jobs.ethz.ch/', 'ethz.ch'],
    ['National University of Singapore', 'Universities & Research', 'Global', 'https://nus.edu.sg/careers', 'nus.edu.sg'],
    ['CERN', 'Universities & Research', 'Global', 'https://careers.cern/', 'cern.ch'],
  ];

  const LOCAL_LOGOS = {
    'Google': 'Google.webp',
    'Microsoft': 'Microsoft.webp',
    'Amazon': 'Amazon.webp',
    'Amazon Web Services: data centers': 'aws.jpg',
    'Apple': 'Apple.jpg',
    'Meta': 'Meta.jpg',
    'NVIDIA': 'NVIDIA.png',
    'Anthropic': 'Anthropic.jpg',
    'OpenAI': 'OpenAI.png',
    'IBM': 'IBM.png',
    'Oracle': 'Oracle.webp',
    'Cisco': 'Cisco.webp',
    'Intel': 'Intel.webp',
    'SAP': 'SAP.jpg',
    'Salesforce': 'Salesforce.jpg',
    'Dell Technologies': 'Dell Technologies.jpg',
    'Samsung': 'Samsung.jpg',
    'Siemens': 'Siemens.webp',
    'Uber': 'Uber.jpg',
    'Netflix': 'Netflix.webp',
    'Spotify': 'Spotify.jpg',
    'Booking.com': 'Booking.com.png',
    'Instabug': 'Instabug.png',
    'Careem': 'Careem.jpg',
    'Fawry': 'Fawry.webp',
    'Vodafone Egypt': 'Vodafone Egypt.jpg',
    'Orange Egypt': 'Orange Egypt.jpg',
    'Telecom Egypt': 'Telecom Egypt.png',
    'Ericsson': 'Ericsson.png',
    'Nokia': 'Nokia.webp',
    'CIB Egypt': 'CIB Egypt.jpg',
    'Banque Misr': 'Banque Misr.png',
    'Deloitte': 'Deloitte.png',
    'PwC': 'PwC.png',
    'EY': 'EY.png',
    'KPMG': 'KPMG.jpg',
    'McKinsey & Company': 'McKinsey & Company.png',
    'Boston Consulting Group': 'Boston Consulting Group.png',
    'Accenture': 'Accenture.jpg',
    'HSBC': 'HSBC.png',
    'Citi': 'Citi.jpg',
    'J.P. Morgan': 'J.P. Morgan.jpg',
    'Goldman Sachs': 'Goldman Sachs.jpg',
    'Mercedes-Benz Group': 'Mercedes-Benz Group.jpg',
    'BMW Group': 'BMW Group.png',
    'Bosch': 'Bosch.jpg',
    'Schneider Electric': 'Schneider Electric.webp',
    'Orascom Construction': 'Orascom Construction.jpg',
    'Shell': 'Shell.jpg',
    'BP': 'BP.jpg',
    'TotalEnergies': 'TotalEnergies.png',
    'SLB': 'SLB.jpg',
    'Disney: internships (US)': 'Disney.webp',
    'Unilever': 'Unilever.png',
    'Procter & Gamble': 'Procter & Gamble.png',
    'Nestlé': 'Nestlé.png',
    'The Coca-Cola Company': 'The Coca-Cola Company.jpg',
    'PepsiCo': 'PepsiCo.jpg',
    'United Nations': 'United Nations.png',
    'UN Volunteers (UNV)': 'UN Volunteers (UNV).png',
    'UNDP': 'UNDP.png',
    'UNICEF': 'UNICEF.png',
    'World Health Organization': 'World Health Organization.jpg',
    'World Bank Group': 'World Bank Group.jpg',
    'IMF': 'IMF.png',
    'African Development Bank': 'African Development Bank.png',
    'World Food Programme': 'World Food Programme.png',
    'FAO': 'FAO.png',
    'UNHCR': 'UNHCR.jpg',
    'UN University (UNU)': 'UN University (UNU).jpg',
    'OECD': 'OECD.jpeg',
    'European Union institutions': 'European Union institutions.webp',
    'The American University in Cairo': 'The American University in Cairo.jpg',
    'KAUST': 'KAUST.png',
    'Stanford University': 'Stanford University.jpg',
    'MIT': 'MIT.jpg',
    'Harvard University': 'Harvard University.webp',
    'University of Oxford': 'University of Oxford.png',
    'University of Cambridge': 'University of Cambridge.webp',
    'Imperial College London': 'Imperial College London.png',
    'ETH Zurich': 'ETH Zurich.jpg',
    'National University of Singapore': 'National University of Singapore.png',
    'CERN': 'CERN.png',
  };

  const SECTORS = [
    { key: 'Technology & AI', ar: 'التكنولوجيا والذكاء الاصطناعي' },
    { key: 'Telecom', ar: 'الاتصالات' },
    { key: 'Consulting & Finance', ar: 'الاستشارات والبنوك' },
    { key: 'Industry & Energy', ar: 'الصناعة والطاقة' },
    { key: 'Consumer & Media', ar: 'السلع الاستهلاكية والإعلام' },
    { key: 'International organisations', ar: 'المنظمات الدولية' },
    { key: 'Universities & Research', ar: 'الجامعات ومراكز الأبحاث' },
  ];

  const state = {
    sector: 'All',
    egyptOnly: false,
    query: '',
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
  function mono(name) {
    const w = name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
    if (!w.length) return 'OR';
    return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase();
  }
  function getLogoUrl(name, dom) {
    if (LOCAL_LOGOS[name]) {
      return `/career-directory/logos/${encodeURIComponent(LOCAL_LOGOS[name])}`;
    }
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128`;
  }

  function render() {
    const root = document.getElementById('careerDirectoryRoot');
    if (!root) return;

    const q = state.query.trim().toLowerCase();
    const list = ORGS.filter((o) => {
      if (state.sector !== 'All' && o[1] !== state.sector) return false;
      if (state.egyptOnly && o[2] !== 'Egypt') return false;
      if (q && !o[0].toLowerCase().includes(q) && !o[1].toLowerCase().includes(q)) return false;
      return true;
    });

    const header = `
      <div class="section-header">
        <h2><i class="fas fa-globe"></i> ${t('Career Pages Directory', 'دليل صفحات التوظيف الرسمية')}</h2>
        <p>${t(
          'Search official careers portals of leading Egyptian, regional, and global employers, universities, and international organizations.',
          'تصفح وابحث في صفحات التوظيف الرسمية لكبرى الشركات المصرية والعالمية والجامعات والمنظمات الدولية.'
        )}</p>
      </div>
    `;

    const controls = `
      <div class="cd-controls gd-card">
        <div class="cd-search-row">
          <div class="cd-search-input-wrap">
            <i class="fas fa-search"></i>
            <input id="cdSearchInput" type="search" class="form-control" value="${esc(state.query)}"
              placeholder="${t('Search by organization or sector, e.g. Google, CIB, Vodafone, UNDP...', 'ابحث باسم المؤسسة أو القطاع مثل: Google, CIB, Vodafone...')}"
              oninput="window.CareerDirectory.setQuery(this.value)">
          </div>
          <button type="button" class="btn ${state.egyptOnly ? 'btn-primary' : 'btn-outline'}" onclick="window.CareerDirectory.toggleEgypt()">
            <i class="fas fa-location-dot"></i> ${t('Egypt-Based Only', 'مقرها في مصر فقط')}
          </button>
          <span class="gd-badge gd-badge-verified">${list.length} / ${ORGS.length} ${t('Organizations', 'مؤسسة')}</span>
        </div>
        <div class="fd-subtabs" style="margin-bottom:0;">
          <button type="button" class="fd-subtab-btn ${state.sector === 'All' ? 'active' : ''}" onclick="window.CareerDirectory.setSector('All')">
            ${t('All Sectors', 'جميع القطاعات')}
          </button>
          ${SECTORS.map(
            (s) => `<button type="button" class="fd-subtab-btn ${state.sector === s.key ? 'active' : ''}" onclick="window.CareerDirectory.setSector('${esc(s.key)}')">
              ${esc(t(s.key, s.ar))}
            </button>`
          ).join('')}
        </div>
      </div>
    `;

    let body = '';
    if (list.length === 0) {
      body = `<div class="gd-card" style="text-align:center;padding:2.5rem;color:var(--slate);">${t('No organizations match your search. Clear filters to view all.', 'لا توجد نتائج مطابقة لبحثك.')}</div>`;
    } else {
      const groups = state.sector === 'All' ? SECTORS : SECTORS.filter((s) => s.key === state.sector);
      body = groups
        .map((sec) => {
          const items = list.filter((o) => o[1] === sec.key);
          if (!items.length) return '';
          return `
            <div class="gd-card cd-sector-card">
              <div class="cd-sector-head">
                <h3>${esc(t(sec.key, sec.ar))}</h3>
                <span class="gd-badge gd-badge-review">${items.length}</span>
              </div>
              <div class="cd-grid">
                ${items
                  .map(([name, _sec, region, url, dom, note]) => {
                    const logoUrl = getLogoUrl(name, dom);
                    const sub = note ? note : region === 'Global' ? t(sec.key, sec.ar) : region;
                    const regionClass = region === 'Egypt' ? 'cd-region-egypt' : region === 'MENA' ? 'cd-region-mena' : 'cd-region-global';
                    return `
                    <a class="cd-tile" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
                      <div class="cd-logo-box">
                        <img src="${esc(logoUrl)}" alt="${esc(name)} logo" loading="lazy"
                          onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">
                        <span class="cd-logo-fallback" style="display:none;">${esc(mono(name))}</span>
                      </div>
                      <div class="cd-org-name">${esc(name)}</div>
                      <div class="cd-org-meta">${esc(sub)}</div>
                      <span class="cd-region-badge ${regionClass}">${esc(region)}</span>
                    </a>`;
                  })
                  .join('')}
              </div>
            </div>
          `;
        })
        .join('');
    }

    root.innerHTML = header + controls + body;
  }

  window.CareerDirectory = {
    init() {
      render();
    },
    setSector(sec) {
      state.sector = sec;
      render();
    },
    toggleEgypt() {
      state.egyptOnly = !state.egyptOnly;
      render();
    },
    setQuery(val) {
      state.query = val;
      render();
      const inp = document.getElementById('cdSearchInput');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    },
  };
})();
