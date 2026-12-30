'use strict';
const native = window.KioskNative || null;   // see bridge.js — every method returns a Promise
const $ = (id) => document.getElementById(id);
let platform = 'web';
const THEMES = { navy: '#1e3a8a', green: '#0f3d33', gold: '#a8740f', orange: '#d0640a', blue: '#1d4ed8', red: '#7a1029', black: '#1f2937' };
const HEX = /^#[0-9a-fA-F]{6}$/;
/** Images come from the app bundle or from the admin's imports only – never a remote URL out of the config. */
function safeSrc(v) { return (typeof v === 'string' && /^(?:\/(?:files|assets\/kiosk)\/)?[A-Za-z0-9._-]+$/.test(v)) ? v : ''; }
const LANGS = { de: 'Deutsch', en: 'English', ar: 'العربية' };
const PRESETS = [
  { id: 'newmosque', icon: 'build', label: { de: 'Moscheekauf', en: 'Mosque purchase', ar: 'شراء المسجد' } },
  { id: 'masjid', icon: 'mosque', label: { de: 'Allgemeine Spende', en: 'General donation', ar: 'تبرع عام' } },
  { id: 'sadaqa', icon: 'heart', label: { de: 'Sadaqa', en: 'Sadaqah', ar: 'صدقة' } },
  { id: 'zakat', icon: 'zakat', label: { de: 'Zakat', en: 'Zakah', ar: 'الزكاة' } },
  { id: 'services', icon: 'services', label: { de: 'Dienste & Gebühren', en: 'Services', ar: 'الخدمات' } },
  { id: 'quran', icon: 'book', label: { de: 'Koranschule', en: 'Quran school', ar: 'مدرسة القرآن' } },
  { id: 'poor', icon: 'hands', label: { de: 'Bedürftige', en: 'The needy', ar: 'المحتاجون' } },
  { id: 'funeral', icon: 'funeral', label: { de: 'Bestattungen', en: 'Funerals', ar: 'الجنائز' } },
];
let cfg = null;
let textLang = 'de';

async function loadConfig() {
  if (native) return JSON.parse(await native.getConfig());
  const saved = localStorage.getItem('kiosk-config');
  if (saved) return JSON.parse(saved);
  return (await fetch('default-config.json', { cache: 'no-store' })).json();
}
async function saveConfig() {
  collect();
  renderCats(); renderProjects();   // collect() rebuilds these lists – re-bind the rows to the new objects
  const json = JSON.stringify(cfg);
  let ok = false;
  try { ok = native ? await native.saveConfig(json) : (localStorage.setItem('kiosk-config', json), true); } catch (e) { ok = false; }
  $('save-msg').textContent = ok ? '✓ Gespeichert' : 'Fehler beim Speichern';
  setTimeout(() => { $('save-msg').textContent = ''; }, 2500);
  return ok;
}

// ------------------------------------------------------------ tabs
document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('#nav button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'sumup') refreshSumup();
  if (b.dataset.tab === 'dashboard') refreshDashboard();
}));

// ------------------------------------------------------------ general
// Each part re-renders on its own: tapping a swatch or picking an image must not reset text typed in other fields.
const SUB_COLORS = ['#c9a24a', '#1e3a8a', '#0f3d33', '#7a1029', '#d0640a', '#1f2937', '#ffffff'];
function renderLogo() { $('logo-prev').src = safeSrc(cfg.org && cfg.org.logo) || 'logo-default.png'; }
function renderButtonSwatches() {
  const sw = $('swatches'); sw.replaceChildren();
  Object.entries(THEMES).forEach(([k, hex]) => {
    const d = document.createElement('div'); d.className = 'sw' + (cfg.buttonColor === k || cfg.buttonColor === hex ? ' on' : ''); d.style.background = hex; d.title = k;
    d.addEventListener('click', () => { cfg.buttonColor = hex; $('color-custom').value = ''; renderButtonSwatches(); }); sw.append(d);
  });
}
/** Subtitle ("Spende jetzt"): colour swatches, custom colour, German text and a live preview. */
function renderSubtitle() {
  const ss = $('sub-swatches'); ss.replaceChildren();
  const auto = document.createElement('div'); auto.className = 'sw auto' + (!cfg.subtitleColor ? ' on' : ''); auto.textContent = 'Wie Akzent';
  auto.addEventListener('click', () => { cfg.subtitleColor = ''; $('sub-color').value = ''; renderSubtitle(); }); ss.append(auto);
  SUB_COLORS.forEach((hex) => {
    const d = document.createElement('div'); d.className = 'sw' + (cfg.subtitleColor === hex ? ' on' : '') + (hex === '#ffffff' ? ' light' : ''); d.style.background = hex; d.title = hex;
    d.addEventListener('click', () => { cfg.subtitleColor = hex; $('sub-color').value = ''; renderSubtitle(); }); ss.append(d);
  });
  const pv = $('sub-prev');
  const accent = HEX.test($('accent-color').value.trim()) ? $('accent-color').value.trim() : (cfg.accentColor || '#c9a24a');
  pv.textContent = (cfg.texts && cfg.texts.de && cfg.texts.de.subtitle) || '';
  pv.style.color = HEX.test(cfg.subtitleColor || '') ? cfg.subtitleColor : accent;
  pv.style.background = (cfg.background && HEX.test(cfg.background.color || '') ? cfg.background.color : '#f7f3ea');
  pv.style.display = pv.textContent ? '' : 'none';
}
function renderBackground() {
  cfg.background = cfg.background || {};
  const img = safeSrc(cfg.background.image);
  $('bg-prev').hidden = !img; if (img) $('bg-prev').src = img;
  $('bg-image-info').textContent = img ? 'Hintergrundbild gesetzt.' : 'Kein Hintergrundbild – Farbe mit Muster.';
}
function renderLangChips() {
  const chips = $('lang-chips'); chips.replaceChildren();
  const active = cfg.languages || ['de', 'en', 'ar'];
  Object.entries(LANGS).forEach(([k, name]) => {
    const c = document.createElement('div'); c.className = 'chip' + (active.includes(k) ? ' on' : ''); c.textContent = name;
    c.addEventListener('click', () => {
      let l = (cfg.languages || ['de', 'en', 'ar']).slice();
      if (l.includes(k)) { if (l.length > 1) l = l.filter((x) => x !== k); } else l.push(k);
      cfg.languages = ['de', 'en', 'ar'].filter((x) => l.includes(x));
      if (!cfg.languages.includes($('default-lang').value)) $('default-lang').value = cfg.languages[0];
      renderLangChips();
    });
    chips.append(c);
  });
}
function renderGeneral() {
  const o = cfg.org || {};
  cfg.texts = cfg.texts || {}; cfg.texts.de = cfg.texts.de || {};
  $('org-name').value = o.name || ''; $('org-address').value = o.address || '';
  renderLogo(); renderButtonSwatches();
  $('color-custom').value = (HEX.test(cfg.buttonColor || '') && !Object.values(THEMES).includes(cfg.buttonColor)) ? cfg.buttonColor : '';
  $('btn-text-color').value = cfg.buttonTextColor || '#ffffff';
  if (![...$('btn-text-color').options].some((x) => x.value === $('btn-text-color').value)) $('btn-text-color').value = '#ffffff';
  $('accent-color').value = cfg.accentColor || '#c9a24a';
  $('btn-shape').value = cfg.buttonShape === 'round' ? 'round' : 'square';
  $('hdr-style').value = cfg.headerButtons === 'filled' ? 'filled' : 'light';
  $('sub-color').value = (HEX.test(cfg.subtitleColor || '') && !SUB_COLORS.includes(cfg.subtitleColor)) ? cfg.subtitleColor : '';
  $('sub-text').value = cfg.texts.de.subtitle || '';
  cfg.background = cfg.background || {};
  $('bg-color').value = cfg.background.color || '#f7f3ea';
  renderSubtitle(); renderBackground(); renderLangChips();
  $('default-lang').value = cfg.defaultLanguage || 'de';
  $('opt-test').checked = !!cfg.testMode; $('opt-confirm').checked = cfg.confirmBeforePayment !== false;
  $('opt-lock').checked = cfg.lockTask !== false; $('opt-autostart').checked = cfg.autoStart !== false;
  // Android-only switches; on iOS the kiosk lock is Single App Mode / Guided Access (see deployment guide).
  document.querySelectorAll('.android-only').forEach((el) => { el.style.display = platform === 'ios' ? 'none' : ''; });
  document.querySelectorAll('.ios-only').forEach((el) => { el.style.display = platform === 'ios' ? '' : 'none'; });
}
$('btn-logo').addEventListener('click', () => { if (native) native.pickImage('logo'); else alert('Nur in der App.'); });
$('btn-logo-reset').addEventListener('click', () => { cfg.org = cfg.org || {}; cfg.org.logo = '/assets/kiosk/logo-default.png'; renderLogo(); });
$('btn-bg-pick').addEventListener('click', () => { if (native) native.pickImage('background'); else alert('Nur in der App.'); });
$('btn-bg-clear').addEventListener('click', () => { cfg.background = cfg.background || {}; if (native && cfg.background.image && cfg.background.image.startsWith('/files/')) native.deleteFile(cfg.background.image); cfg.background.image = ''; renderBackground(); });
$('color-custom').addEventListener('input', (e) => { const v = e.target.value.trim(); if (HEX.test(v)) { cfg.buttonColor = v; renderButtonSwatches(); } });
$('sub-color').addEventListener('input', (e) => {
  const v = e.target.value.trim();
  if (HEX.test(v)) cfg.subtitleColor = v; else if (!v && !SUB_COLORS.includes(cfg.subtitleColor)) cfg.subtitleColor = '';
  renderSubtitle();
});
$('sub-text').addEventListener('input', (e) => {
  cfg.texts.de.subtitle = e.target.value;
  if (textLang === 'de' && $('t-subtitle')) $('t-subtitle').value = e.target.value;
  renderSubtitle();
});
$('accent-color').addEventListener('input', renderSubtitle);
$('bg-color').addEventListener('input', (e) => { const v = e.target.value.trim(); if (HEX.test(v)) { cfg.background.color = v; renderSubtitle(); } });

// ------------------------------------------------------------ categories
function renderCats() {
  const box = $('cat-list'); box.replaceChildren();
  cfg.categories = cfg.categories || [];
  cfg.categories.forEach((c, i) => {
    const row = document.createElement('div'); row.className = 'cat-item';
    const tg = document.createElement('label'); tg.className = 'toggle';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = c.enabled !== false;
    inp.addEventListener('change', () => { c.enabled = inp.checked; });
    tg.append(inp, document.createElement('span'));
    const labels = document.createElement('div'); labels.className = 'labels';
    ['de', 'en', 'ar'].forEach((l) => {
      const f = document.createElement('input'); f.type = 'text'; f.placeholder = LANGS[l]; f.value = (c.label && c.label[l]) || ''; if (l === 'ar') f.className = 'ar';
      f.addEventListener('input', () => { c.label = c.label || {}; c.label[l] = f.value; }); labels.append(f);
    });
    const tools = document.createElement('div'); tools.className = 'tools';
    const up = document.createElement('button'); up.className = 'btn light sm'; up.textContent = '▲'; up.disabled = i === 0;
    up.addEventListener('click', () => { [cfg.categories[i - 1], cfg.categories[i]] = [cfg.categories[i], cfg.categories[i - 1]]; renderCats(); });
    const down = document.createElement('button'); down.className = 'btn light sm'; down.textContent = '▼'; down.disabled = i === cfg.categories.length - 1;
    down.addEventListener('click', () => { [cfg.categories[i + 1], cfg.categories[i]] = [cfg.categories[i], cfg.categories[i + 1]]; renderCats(); });
    tools.append(up, down);
    if (!PRESETS.some((p) => p.id === c.id)) {
      const del = document.createElement('button'); del.className = 'btn red sm'; del.textContent = '✕';
      del.addEventListener('click', () => { cfg.categories.splice(i, 1); renderCats(); }); tools.append(del);
    }
    row.append(tg, labels, tools); box.append(row);
  });
  // presets that are missing (e.g. after an update) are offered again
  PRESETS.forEach((p) => { if (!cfg.categories.some((c) => c.id === p.id)) cfg.categories.push({ ...p, label: { ...p.label }, enabled: false }); });
}
$('btn-cat-add').addEventListener('click', () => {
  cfg.categories.push({ id: 'custom-' + Date.now(), icon: 'star', enabled: true, label: { de: '', en: '', ar: '' } });
  renderCats(); window.scrollTo(0, document.body.scrollHeight);
});

// ------------------------------------------------------------ amounts
function renderAmounts() {
  const box = $('amt-list'); box.replaceChildren();
  cfg.amounts = (cfg.amounts || []).map(Number).filter((n) => n > 0);
  cfg.amounts.forEach((a, i) => {
    const ch = document.createElement('div'); ch.className = 'amt-chip'; ch.textContent = a + ' €';
    const x = document.createElement('button'); x.textContent = '×'; x.addEventListener('click', () => { cfg.amounts.splice(i, 1); renderAmounts(); });
    ch.append(x); box.append(ch);
  });
  $('amt-min').value = cfg.minAmount || 1; $('amt-max').value = cfg.maxAmount || 500;
  const cols = [2, 3, 4].includes(Number(cfg.amountColumns)) ? Number(cfg.amountColumns) : 3;
  document.querySelectorAll('#amt-cols .chip').forEach((c) => c.classList.toggle('on', Number(c.dataset.cols) === cols));
}
document.querySelectorAll('#amt-cols .chip').forEach((c) => c.addEventListener('click', () => { cfg.amountColumns = Number(c.dataset.cols); renderAmounts(); }));
$('btn-rerun-setup').addEventListener('click', async () => {
  collect(); cfg.setupDone = false; await saveConfig();
  if (native) native.openSetup(); else location.href = 'setup.html';
});
$('btn-amt-add').addEventListener('click', () => {
  const n = parseInt($('amt-new').value, 10);
  if (!(n > 0) || cfg.amounts.includes(n) || cfg.amounts.length >= 9) return;
  cfg.amounts.push(n); cfg.amounts.sort((a, b) => a - b); $('amt-new').value = ''; renderAmounts();
});

// ------------------------------------------------------------ texts
function renderTexts() {
  const tabs = $('text-lang-tabs'); tabs.replaceChildren();
  Object.entries(LANGS).forEach(([k, name]) => {
    const c = document.createElement('div'); c.className = 'chip' + (textLang === k ? ' on' : ''); c.textContent = name;
    c.addEventListener('click', () => { collectTexts(); textLang = k; renderTexts(); }); tabs.append(c);
  });
  cfg.texts = cfg.texts || {};
  const tx = cfg.texts[textLang] || {};
  const f = $('text-forms'); f.replaceChildren();
  const mk = (label, id, val, multi) => {
    const l = document.createElement('label'); l.textContent = label; f.append(l);
    const i = document.createElement(multi ? 'textarea' : 'input'); if (!multi) i.type = 'text'; i.id = id; i.value = val || '';
    if (textLang === 'ar' || id === 't-hadithArabic') i.style.direction = 'rtl'; f.append(i);
  };
  mk('Überschrift', 't-title', tx.title); mk('Unterzeile (z. B. „Spende jetzt“ – Farbe unter Allgemein → Design)', 't-subtitle', tx.subtitle);
  mk('Hadith (arabisch)', 't-hadithArabic', tx.hadithArabic); mk('Hadith (Übersetzung)', 't-hadithText', tx.hadithText, true);
  $('t-subtitle').addEventListener('input', (e) => { if (textLang === 'de') { cfg.texts.de = cfg.texts.de || {}; cfg.texts.de.subtitle = e.target.value; $('sub-text').value = e.target.value; renderSubtitle(); } });
  $('sup-email').value = (cfg.support && cfg.support.email) || ''; $('sup-phone').value = (cfg.support && cfg.support.phone) || '';
}
function collectTexts() {
  if (!$('t-title')) return;
  cfg.texts[textLang] = { title: $('t-title').value, subtitle: $('t-subtitle').value, hadithArabic: $('t-hadithArabic').value, hadithText: $('t-hadithText').value };
}

// ------------------------------------------------------------ projects (on/off, title + description per language)
let projLang = 'de';
const MAX_PROJECTS = 12;
const PROJECT_LABEL_DEFAULT = { de: 'Die Moschee-Projekte', en: 'Mosque projects', ar: 'مشاريع المسجد' };
/** cfg.projects as a list of { title: {de,en,ar}, text: {de,en,ar} }; converts the older { de: [...], en: [...] } shape. */
function projectObjects() {
  const p = cfg.projects;
  if (!Array.isArray(p)) {
    const old = (p && typeof p === 'object') ? p : {};
    const n = Math.max(0, ...Object.keys(LANGS).map((l) => (Array.isArray(old[l]) ? old[l].length : 0)));
    cfg.projects = Array.from({ length: n }, (_, i) => ({ title: Object.fromEntries(Object.keys(LANGS).map((l) => [l, (old[l] && old[l][i]) || ''])), text: {} }));
  }
  cfg.projects = cfg.projects.filter((x) => x && typeof x === 'object');
  cfg.projects.forEach((x) => {
    if (typeof x.title !== 'object' || !x.title) x.title = { de: typeof x.title === 'string' ? x.title : '' };
    if (typeof x.text !== 'object' || !x.text) x.text = { de: typeof x.text === 'string' ? x.text : '' };
  });
  return cfg.projects;
}
function renderProjects() {
  const list = projectObjects();
  $('proj-enabled').checked = cfg.projectsEnabled !== false;
  $('proj-card').style.opacity = cfg.projectsEnabled === false ? '0.55' : '';
  const tabs = $('proj-lang-tabs'); tabs.replaceChildren();
  Object.entries(LANGS).forEach(([k, name]) => {
    const c = document.createElement('div'); c.className = 'chip' + (projLang === k ? ' on' : ''); c.textContent = name;
    c.addEventListener('click', () => { projLang = k; renderProjects(); }); tabs.append(c);
  });
  cfg.labels = cfg.labels || {}; cfg.labels[projLang] = cfg.labels[projLang] || {};
  const lab = $('proj-label'); lab.value = cfg.labels[projLang].projects || ''; lab.placeholder = PROJECT_LABEL_DEFAULT[projLang];
  lab.style.direction = projLang === 'ar' ? 'rtl' : '';
  const box = $('proj-list'); box.replaceChildren();
  list.forEach((pr, i) => {
    const row = document.createElement('div'); row.className = 'proj-item';
    const fields = document.createElement('div');
    const ti = document.createElement('input'); ti.type = 'text'; ti.className = 'proj-title'; ti.placeholder = 'Titel – ' + LANGS[projLang]; ti.value = pr.title[projLang] || '';
    ti.addEventListener('input', () => { pr.title[projLang] = ti.value; });
    const de = document.createElement('textarea'); de.className = 'proj-text'; de.placeholder = 'Beschreibung – ' + LANGS[projLang]; de.value = pr.text[projLang] || '';
    de.addEventListener('input', () => { pr.text[projLang] = de.value; });
    if (projLang === 'ar') { ti.style.direction = 'rtl'; de.style.direction = 'rtl'; }
    fields.append(ti, de);
    const tools = document.createElement('div'); tools.className = 'tools';
    const up = document.createElement('button'); up.className = 'btn light sm'; up.textContent = '▲'; up.disabled = i === 0;
    up.addEventListener('click', () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; renderProjects(); });
    const down = document.createElement('button'); down.className = 'btn light sm'; down.textContent = '▼'; down.disabled = i === list.length - 1;
    down.addEventListener('click', () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; renderProjects(); });
    const del = document.createElement('button'); del.className = 'btn red sm'; del.textContent = '✕';
    del.addEventListener('click', () => { list.splice(i, 1); renderProjects(); });
    tools.append(up, down, del); row.append(fields, tools); box.append(row);
  });
  $('btn-proj-add').disabled = list.length >= MAX_PROJECTS;
}
$('proj-enabled').addEventListener('change', () => { cfg.projectsEnabled = $('proj-enabled').checked; renderProjects(); });
$('proj-label').addEventListener('input', () => { cfg.labels[projLang].projects = $('proj-label').value; });
$('btn-proj-add').addEventListener('click', () => {
  const list = projectObjects(); if (list.length >= MAX_PROJECTS) return;
  list.push({ title: { de: '', en: '', ar: '' }, text: { de: '', en: '', ar: '' } }); renderProjects();
  const inputs = document.querySelectorAll('#proj-list .proj-title'); if (inputs.length) inputs[inputs.length - 1].focus();
});

// ------------------------------------------------------------ slides (image + optional caption per language)
let slideLang = 'de';
function slideObjects() { cfg.slides = (cfg.slides || []).map((x) => (typeof x === 'string' ? { src: x } : x)).filter((x) => x && safeSrc(x.src)); return cfg.slides; }
function renderSlides() {
  const tabs = $('slide-lang-tabs'); tabs.replaceChildren();
  Object.entries(LANGS).forEach(([k, name]) => {
    const c = document.createElement('div'); c.className = 'chip' + (slideLang === k ? ' on' : ''); c.textContent = name;
    c.addEventListener('click', () => { slideLang = k; renderSlides(); }); tabs.append(c);
  });
  const list = $('slide-list'); list.replaceChildren();
  const slides = slideObjects();
  slides.forEach((sl, i) => {
    const row = document.createElement('div'); row.className = 'slide-item';
    const img = document.createElement('img'); img.src = sl.src; row.append(img);
    const caps = document.createElement('div'); caps.className = 'caps';
    [['title', 'Titel (gold)'], ['text', 'Text'], ['note', 'Zusatz']].forEach(([key, ph]) => {
      const inp = document.createElement('input'); inp.type = 'text'; inp.placeholder = ph + ' – ' + LANGS[slideLang];
      inp.value = (sl[key] && (typeof sl[key] === 'string' ? sl[key] : sl[key][slideLang])) || '';
      if (slideLang === 'ar') inp.style.direction = 'rtl';
      inp.addEventListener('input', () => { if (typeof sl[key] !== 'object' || !sl[key]) sl[key] = { de: typeof sl[key] === 'string' ? sl[key] : '' }; sl[key][slideLang] = inp.value; });
      caps.append(inp);
    });
    row.append(caps);
    const tools = document.createElement('div'); tools.className = 'tools';
    const up = document.createElement('button'); up.className = 'btn light sm'; up.textContent = '▲'; up.disabled = i === 0;
    up.addEventListener('click', () => { [slides[i - 1], slides[i]] = [slides[i], slides[i - 1]]; renderSlides(); });
    const down = document.createElement('button'); down.className = 'btn light sm'; down.textContent = '▼'; down.disabled = i === slides.length - 1;
    down.addEventListener('click', () => { [slides[i + 1], slides[i]] = [slides[i], slides[i + 1]]; renderSlides(); });
    const del = document.createElement('button'); del.className = 'btn red sm'; del.textContent = '✕';
    del.addEventListener('click', () => { slides.splice(i, 1); if (native && sl.src.startsWith('/files/')) native.deleteFile(sl.src); renderSlides(); });
    tools.append(up, down, del); row.append(tools); list.append(row);
  });
  $('slide-sec').value = cfg.slideSeconds || 6;
  $('slide-max').value = cfg.maxSlides || 5;
  $('btn-slide-add').disabled = slides.length >= (cfg.maxSlides || 5);
  $('btn-slide-add').textContent = slides.length >= (cfg.maxSlides || 5) ? `Maximum erreicht (${cfg.maxSlides || 5} Bilder)` : '+ Bild hinzufügen';
}
$('slide-max').addEventListener('change', () => { cfg.maxSlides = Math.min(10, Math.max(1, parseInt($('slide-max').value, 10) || 5)); renderSlides(); });
$('btn-slide-add').addEventListener('click', () => { if (native) native.pickImage('slide'); else alert('Nur in der App.'); });
window.Kiosk_onImagePicked = function (kind, path) {
  if (!path) return;
  if (kind === 'logo') { cfg.org = cfg.org || {}; cfg.org.logo = path; renderLogo(); }
  else if (kind === 'background') { cfg.background = cfg.background || {}; cfg.background.image = path; renderBackground(); }
  else { slideObjects().push({ src: path }); renderSlides(); }   // the picked image shows up in the list right away
  saveConfig();
};

// ------------------------------------------------------------ sumup
async function refreshSumup() {
  const el = $('sumup-status');
  if (!native) { el.textContent = 'Nur in der App verfügbar.'; return; }
  let s = {}; try { s = JSON.parse(await native.sumupStatus()); } catch (e) {}
  el.className = 'status ' + (s.loggedIn ? 'ok' : 'bad');
  el.textContent = s.loggedIn ? ('✓ Angemeldet' + (s.merchantCode ? ' – Händler ' + s.merchantCode : '')) : '✕ Nicht angemeldet – bitte bei SumUp anmelden.';
  if (!s.affiliateKeySet) el.textContent += ' (Affiliate-Key fehlt – siehe „Erweitert“)';
  if (s.readerActive === true) el.textContent += ' · Terminal verbunden';
  else if (s.readerActive === false) el.textContent += ' · Terminal nicht verbunden';
  const ka = $('kiosk-lock-status');
  if (ka && typeof s.guidedAccess === 'boolean') ka.textContent = s.guidedAccess ? '✓ Kiosk-Sperre aktiv (Single App Mode / Geführter Zugriff)' : '✕ Kiosk-Sperre nicht aktiv – siehe Anleitung';
  $('affiliate-key').value = cfg.affiliateKey || '';
}
$('btn-sumup-login').addEventListener('click', async () => { await saveConfig(); if (native) native.sumupLogin(); });
$('btn-sumup-logout').addEventListener('click', () => { if (native) native.sumupLogout(); });
$('btn-reader').addEventListener('click', () => { if (native) native.openReaderPage(); });
window.Kiosk_onResult = function (kind, json) {
  if (kind === 'login' || kind === 'logout' || kind === 'reader') refreshSumup();
  if (kind === 'login') { let r = {}; try { r = JSON.parse(json); } catch (e) {} if (!r.ok && r.message) alert('Anmeldung: ' + r.message); }
};

// ------------------------------------------------------------ dashboard (admin, separate from the donation screen)
function eur(c) { return (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'; }
let donations = [];          // all logged donations, newest first
let dashPeriod = 'month';

function purposeLabel(id) {
  const c = (cfg.categories || []).find((x) => x.id === id);
  return (c && c.label && (c.label.de || c.label.en)) || id || '–';
}
function periodRange(p, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (p === 'today') return { from: start.getTime(), to: Infinity, label: 'Heute' };
  if (p === 'week') return { from: start.getTime() - 6 * 86400000, to: Infinity, label: 'Letzte 7 Tage' };
  if (p === 'month') return { from: new Date(now.getFullYear(), now.getMonth(), 1).getTime(), to: Infinity, label: now.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) };
  if (p === 'lastmonth') {
    const a = new Date(now.getFullYear(), now.getMonth() - 1, 1), b = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: a.getTime(), to: b.getTime(), label: a.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) };
  }
  return { from: 0, to: Infinity, label: 'Gesamt' };
}
function inPeriod(d, r) { return d.ts >= r.from && d.ts < r.to; }
function realDonations(list) { return list.filter((d) => !d.test); }
/** Sum/count overall and per purpose for a list of (real) donations. */
function summarize(list) {
  const byPurpose = new Map();
  let sum = 0;
  for (const d of list) {
    sum += d.amountCents;
    const e = byPurpose.get(d.category) || { id: d.category, count: 0, sum: 0 };
    e.count++; e.sum += d.amountCents; byPurpose.set(d.category, e);
  }
  const rows = [...byPurpose.values()].sort((a, b) => b.sum - a.sum).map((e) => ({ ...e, label: purposeLabel(e.id), share: sum ? e.sum / sum : 0 }));
  return { count: list.length, sum, rows };
}
async function loadDonations() {
  if (!native) { donations = window.__demoDonations || []; return; }
  try { donations = JSON.parse(await native.getDonations(50000)); } catch (e) { donations = []; }
}
async function refreshDashboard() {
  await loadDonations();
  const real = realDonations(donations);
  const today = summarize(real.filter((d) => inPeriod(d, periodRange('today'))));
  const month = summarize(real.filter((d) => inPeriod(d, periodRange('month'))));
  const all = summarize(real);
  $('tot-today').textContent = eur(today.sum); $('tot-today-n').textContent = `Heute · ${today.count} Spenden`;
  $('tot-month').textContent = eur(month.sum); $('tot-month-n').textContent = `Dieser Monat · ${month.count} Spenden`;
  $('tot-all').textContent = eur(all.sum); $('tot-all-n').textContent = `Gesamt · ${all.count} Spenden`;
  renderPurposeTable();
  const tb = $('don-rows'); tb.replaceChildren();
  donations.slice(0, 50).forEach((r) => {
    const tr = document.createElement('tr');
    const d = new Date(r.ts).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    [d, eur(r.amountCents) + (r.test ? ' (Test)' : ''), purposeLabel(r.category), r.txCode || ''].forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
    tb.append(tr);
  });
}
function renderPurposeTable() {
  const r = periodRange(dashPeriod);
  const sel = summarize(realDonations(donations).filter((d) => inPeriod(d, r)));
  const tb = $('dash-purpose'); tb.replaceChildren();
  sel.rows.forEach((row) => {
    const tr = document.createElement('tr');
    [row.label, String(row.count), eur(row.sum), Math.round(row.share * 100) + ' %'].forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
    tb.append(tr);
  });
  if (!sel.rows.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 4; td.textContent = 'Keine Spenden in diesem Zeitraum.'; tr.append(td); tb.append(tr); }
  $('dash-count').textContent = String(sel.count); $('dash-sum').textContent = eur(sel.sum);
  $('dash-range').textContent = 'Zeitraum: ' + r.label;
  document.querySelectorAll('#dash-period .chip').forEach((c) => c.classList.toggle('on', c.dataset.period === dashPeriod));
}
document.querySelectorAll('#dash-period .chip').forEach((c) => c.addEventListener('click', () => { dashPeriod = c.dataset.period; renderPurposeTable(); }));

// ---- reports (xlsx / pdf) for the selected period, generated in the page, shared through the native bridge
function reportData() {
  const r = periodRange(dashPeriod);
  const list = realDonations(donations).filter((d) => inPeriod(d, r)).slice().sort((a, b) => a.ts - b.ts);
  return { range: r, list, summary: summarize(list), org: (cfg.org && cfg.org.name) || 'Spenden-Kiosk', generated: new Date() };
}
function fileStamp(d) { return d.toISOString().slice(0, 10); }
function fmtDate(ts) { return new Date(ts).toLocaleDateString('de-DE'); }
function fmtTime(ts) { return new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }
async function shareBytes(name, bytes, mime) {
  const b64 = window.Reports.toBase64(bytes);
  if (native) { try { await native.shareFile(name, b64, mime); } catch (e) { alert('Teilen nicht möglich: ' + e); } return; }
  const a = document.createElement('a'); a.href = 'data:' + mime + ';base64,' + b64; a.download = name; a.click();
}
function buildXlsx() {
  const d = reportData();
  const summaryRows = [['Spendenzweck', 'Anzahl', 'Summe (EUR)', 'Anteil'], ...d.summary.rows.map((r) => [r.label, r.count, r.sum / 100, Math.round(r.share * 100) / 100]),
    [], ['Gesamt', d.summary.count, d.summary.sum / 100, 1], [], ['Zeitraum', d.range.label], ['Erstellt', d.generated.toLocaleString('de-DE')], ['Organisation', d.org]];
  const listRows = [['Datum', 'Uhrzeit', 'Betrag (EUR)', 'Spendenzweck', 'Beleg (SumUp)', 'Referenz'],
    ...d.list.map((x) => [fmtDate(x.ts), fmtTime(x.ts), x.amountCents / 100, purposeLabel(x.category), x.txCode || '', x.foreignId || ''])];
  return { name: `spenden-${fileStamp(d.generated)}-${dashPeriod}.xlsx`, bytes: window.Reports.xlsx([
    { name: 'Zusammenfassung', rows: summaryRows, widths: [28, 10, 14, 10] },
    { name: 'Spenden', rows: listRows, widths: [12, 9, 13, 26, 22, 40] }]) };
}
function buildPdf() {
  const d = reportData();
  return { name: `spenden-${fileStamp(d.generated)}-${dashPeriod}.pdf`, bytes: window.Reports.pdf({
    title: 'Spendenbericht – ' + d.org,
    subtitle: `Zeitraum: ${d.range.label} · erstellt am ${d.generated.toLocaleString('de-DE')}`,
    lines: [{ text: `Spenden: ${d.summary.count}   Summe: ${eur(d.summary.sum)}`, size: 12, bold: true },
            { text: 'Testspenden sind nicht enthalten. Verbindlich ist die Abrechnung im SumUp-Dashboard.', size: 9 }],
    tables: [
      { title: 'Nach Spendenzweck', columns: [{ label: 'Spendenzweck', width: 240 }, { label: 'Anzahl', width: 70, align: 'right' }, { label: 'Summe', width: 100, align: 'right' }, { label: 'Anteil', width: 70, align: 'right' }],
        rows: d.summary.rows.map((r) => [r.label, String(r.count), eur(r.sum), Math.round(r.share * 100) + ' %']) },
      { title: 'Einzelspenden', columns: [{ label: 'Datum', width: 70 }, { label: 'Zeit', width: 45 }, { label: 'Betrag', width: 75, align: 'right' }, { label: 'Spendenzweck', width: 150 }, { label: 'Beleg (SumUp)', width: 160 }],
        rows: d.list.map((x) => [fmtDate(x.ts), fmtTime(x.ts), eur(x.amountCents), purposeLabel(x.category), x.txCode || '']) },
    ] }) };
}
$('btn-export-xlsx').addEventListener('click', () => { const f = buildXlsx(); shareBytes(f.name, f.bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); });
$('btn-export-pdf').addEventListener('click', () => { const f = buildPdf(); shareBytes(f.name, f.bytes, 'application/pdf'); });
$('btn-export').addEventListener('click', () => { if (native) native.shareDonations(); });
window.__dashboardForTests = { buildXlsx, buildPdf, summarize, periodRange, refreshDashboard };

// ------------------------------------------------------------ security
$('btn-pin-save').addEventListener('click', async () => {
  const a = $('pin-new').value, b = $('pin-new2').value;
  if (a.length < 4 || a.length > 8 || !/^\d+$/.test(a)) { $('pin-msg').textContent = '4–8 Ziffern.'; return; }
  if (a !== b) { $('pin-msg').textContent = 'PINs stimmen nicht überein.'; return; }
  let ok = true; try { ok = native ? await native.setPin(a) : true; } catch (e) { ok = false; }
  $('pin-msg').textContent = ok ? '✓ PIN gespeichert' : 'Fehler'; $('pin-new').value = ''; $('pin-new2').value = '';
  refreshPinState();
});
/** Shows whether the admin still uses the factory PIN (1234) – on the security tab and as a warning on the dashboard. */
async function refreshPinState() {
  const el = $('pin-state');
  if (!native) { el.textContent = 'Nur in der App verfügbar.'; return; }
  let custom = true; try { custom = !!(await native.hasCustomPin()); } catch (e) {}
  el.className = 'status ' + (custom ? 'ok' : 'bad');
  el.textContent = custom ? '✓ Eigene PIN ist gesetzt.' : '✕ Es gilt noch die Standard-PIN 1234 – bitte jetzt ändern.';
  $('pin-default-warn').hidden = custom;
}

// ------------------------------------------------------------ collect & save
function collect() {
  cfg.org = cfg.org || {}; cfg.org.name = $('org-name').value.trim(); cfg.org.address = $('org-address').value.trim();
  const cc = $('color-custom').value.trim(); if (HEX.test(cc)) cfg.buttonColor = cc;
  cfg.buttonTextColor = $('btn-text-color').value;
  const ac = $('accent-color').value.trim(); if (HEX.test(ac)) cfg.accentColor = ac;
  cfg.buttonShape = $('btn-shape').value === 'round' ? 'round' : 'square';
  cfg.headerButtons = $('hdr-style').value === 'filled' ? 'filled' : 'light';
  if (!HEX.test(cfg.subtitleColor || '')) cfg.subtitleColor = '';
  cfg.background = cfg.background || {}; const bc = $('bg-color').value.trim(); if (HEX.test(bc)) cfg.background.color = bc;
  cfg.maxSlides = Math.min(10, Math.max(1, parseInt($('slide-max').value, 10) || 5));
  slideObjects();
  cfg.defaultLanguage = $('default-lang').value;
  cfg.testMode = $('opt-test').checked; cfg.confirmBeforePayment = $('opt-confirm').checked;
  cfg.lockTask = $('opt-lock').checked; cfg.autoStart = $('opt-autostart').checked;
  cfg.minAmount = Math.max(1, parseInt($('amt-min').value, 10) || 1);
  cfg.maxAmount = Math.max(cfg.minAmount, parseInt($('amt-max').value, 10) || 500);
  cfg.amounts = (cfg.amounts || []).filter((a) => a >= cfg.minAmount && a <= cfg.maxAmount);
  collectTexts();
  cfg.projectsEnabled = $('proj-enabled').checked;
  const trimAll = (o) => Object.fromEntries(Object.keys(LANGS).map((l) => [l, String((o && o[l]) || '').trim()]));
  cfg.projects = projectObjects().map((x) => ({ title: trimAll(x.title), text: trimAll(x.text) }))
    .filter((x) => Object.values(x.title).some(Boolean) || Object.values(x.text).some(Boolean));
  Object.keys(LANGS).forEach((l) => { if (cfg.labels && cfg.labels[l] && typeof cfg.labels[l].projects === 'string') cfg.labels[l].projects = cfg.labels[l].projects.trim(); });
  cfg.support = { email: $('sup-email').value.trim(), phone: $('sup-phone').value.trim() };
  cfg.slideSeconds = Math.min(60, Math.max(2, parseInt($('slide-sec').value, 10) || 6));
  cfg.affiliateKey = $('affiliate-key').value.trim();
  cfg.categories = (cfg.categories || []).map((c) => ({ ...c, label: { de: (c.label && c.label.de || '').trim(), en: (c.label && c.label.en || '').trim(), ar: (c.label && c.label.ar || '').trim() } }))
    .filter((c) => PRESETS.some((p) => p.id === c.id) || c.label.de || c.label.en || c.label.ar);
}
$('btn-save').addEventListener('click', () => saveConfig());
$('btn-exit').addEventListener('click', async () => { await saveConfig(); if (native) native.exitSettings(); else location.href = 'index.html'; });
window.Kiosk_onBack = () => $('btn-exit').click();

(async function init() {
  cfg = await loadConfig();
  if (native) {
    try { platform = (await native.platform()) || native.kind || 'web'; } catch (e) { platform = native.kind || 'web'; }
    try { $('version').textContent = 'v' + (await native.appVersion()); } catch (e) {}
  }
  renderGeneral(); renderCats(); renderAmounts(); renderTexts(); renderProjects(); renderSlides(); refreshSumup(); refreshDashboard(); refreshPinState();
})();
