'use strict';
/* First-launch wizard. Writes the same config document the kiosk and the settings page use.
 * Steps: name → logo → hadith → amounts → columns → categories → SumUp + PIN. Saves after every step. */
const native = window.KioskNative || null;
const $ = (id) => document.getElementById(id);
const PRESET_AMOUNTS = [5, 10, 15, 20, 25, 30, 50, 100, 200, 500, 1000];
const MAX_AMOUNTS = 12;
const STEPS = 9;
const THEMES = { navy: '#1e3a8a', green: '#0f3d33', gold: '#a8740f', orange: '#d0640a', blue: '#1d4ed8', red: '#7a1029', black: '#1f2937' };
const HEX = /^#[0-9a-fA-F]{6}$/;
/** Images come from the app bundle or from the admin's imports only – never a remote URL out of the config. */
function safeSrc(v) { return (typeof v === 'string' && /^(?:\/(?:files|assets\/kiosk)\/)?[A-Za-z0-9._-]+$/.test(v)) ? v : ''; }
const SUB_COLORS = ['#c9a24a', '#1e3a8a', '#0f3d33', '#7a1029', '#d0640a', '#1f2937', '#ffffff'];
let cfg = null;
let step = 0;
let sumupLoggedIn = false;

async function loadConfig() {
  if (native) return JSON.parse(await native.getConfig());
  const saved = localStorage.getItem('kiosk-config');
  if (saved) return JSON.parse(saved);
  return (await fetch('default-config.json', { cache: 'no-store' })).json();
}
async function save() {
  const json = JSON.stringify(cfg);
  try { return native ? await native.saveConfig(json) : (localStorage.setItem('kiosk-config', json), true); } catch (e) { return false; }
}

// ------------------------------------------------------------ steps
function renderDots() {
  const d = $('dots'); d.replaceChildren();
  for (let i = 0; i < STEPS; i++) { const s = document.createElement('span'); s.className = 'dot' + (i === step ? ' on' : i < step ? ' done' : ''); d.append(s); }
}
function show(n) {
  step = Math.max(0, Math.min(STEPS - 1, n));
  document.querySelectorAll('.step').forEach((s) => s.classList.toggle('on', Number(s.dataset.step) === step));
  $('btn-back').style.visibility = step === 0 ? 'hidden' : 'visible';
  $('btn-next').textContent = step === STEPS - 1 ? 'Fertig – Kiosk starten' : 'Weiter';
  $('bar-msg').textContent = `Schritt ${step + 1} von ${STEPS}`;
  renderDots();
  if (step === 2) renderSubtitle();
  if (step === 4) renderPreview();
  if (step === 5) renderDesign();
  if (step === 6) renderSlideStep();
  if (step === 8) refreshSumup();
  document.querySelector('main').scrollTo(0, 0);
}

// ------------------------------------------------------------ 1 name
function collectName() {
  const name = $('s-name').value.trim();
  if (!name) { $('s-name-err').textContent = 'Bitte einen Namen eingeben.'; return false; }
  $('s-name-err').textContent = '';
  cfg.org = cfg.org || {}; cfg.org.name = name; cfg.org.address = $('s-address').value.trim();
  return true;
}

// ------------------------------------------------------------ 2 logo
$('s-logo-pick').addEventListener('click', () => { if (native) native.pickImage('logo'); else alert('Nur in der App.'); });
window.Kiosk_onImagePicked = function (kind, path) {
  if (!path) return;
  if (kind === 'logo') { cfg.org = cfg.org || {}; cfg.org.logo = path; $('s-logo-prev').src = path; }
  else if (kind === 'background') { cfg.background = cfg.background || {}; cfg.background.image = path; renderDesign(); }
  else if (kind === 'slide') { cfg.slides = cfg.slides || []; cfg.slides.push({ src: path }); renderSlideStep(); }   // shows the new thumbnail
  save();
};

// ------------------------------------------------------------ 3 hadith + subtitle ("Spende jetzt": text and colour)
function renderSubtitle() {
  const box = $('s-sub-colors'); box.replaceChildren();
  const auto = document.createElement('div'); auto.className = 'chip' + (!cfg.subtitleColor ? ' on' : ''); auto.textContent = 'Wie Akzent';
  auto.addEventListener('click', () => { cfg.subtitleColor = ''; renderSubtitle(); }); box.append(auto);
  SUB_COLORS.forEach((hex) => {
    const d = document.createElement('div'); d.className = 'dotc' + (cfg.subtitleColor === hex ? ' on' : '') + (hex === '#ffffff' ? ' light' : ''); d.style.background = hex; d.title = hex;
    d.addEventListener('click', () => { cfg.subtitleColor = hex; renderSubtitle(); }); box.append(d);
  });
  const pv = $('s-sub-prev'); pv.textContent = $('s-subtitle').value.trim();
  pv.style.color = HEX.test(cfg.subtitleColor || '') ? cfg.subtitleColor : (cfg.accentColor || '#c9a24a');
  pv.style.background = (cfg.background && HEX.test(cfg.background.color || '')) ? cfg.background.color : '#f7f3ea';
  pv.style.display = pv.textContent ? '' : 'none';
}
$('s-subtitle').addEventListener('input', renderSubtitle);
function collectHadith() {
  cfg.texts = cfg.texts || {}; ['de', 'en', 'ar'].forEach((l) => { cfg.texts[l] = cfg.texts[l] || {}; });
  cfg.texts.de.title = $('s-title').value.trim();
  const sub = $('s-subtitle').value.trim();
  if (!sub) ['de', 'en', 'ar'].forEach((l) => { cfg.texts[l].subtitle = ''; });   // no subtitle at all
  else cfg.texts.de.subtitle = sub;
  const ar = $('s-hadith-ar').value.trim(), de = $('s-hadith-de').value.trim();
  ['de', 'en', 'ar'].forEach((l) => { cfg.texts[l].hadithArabic = ar; });
  cfg.texts.de.hadithText = de;
  return true;
}

// ------------------------------------------------------------ 4 amounts
function amounts() { return (cfg.amounts || []).map(Number).filter((n) => n > 0); }
function setAmounts(list) { cfg.amounts = [...new Set(list)].sort((a, b) => a - b); renderChips(); }
function renderChips() {
  const box = $('s-amount-chips'); box.replaceChildren();
  const current = amounts();
  const all = [...new Set([...PRESET_AMOUNTS, ...current])].sort((a, b) => a - b);
  all.forEach((a) => {
    const c = document.createElement('div'); c.className = 'chip' + (current.includes(a) ? ' on' : ''); c.textContent = a + ' €';
    c.addEventListener('click', () => {
      const list = amounts();
      if (list.includes(a)) setAmounts(list.filter((x) => x !== a));
      else if (list.length >= MAX_AMOUNTS) { $('s-amount-err').textContent = `Maximal ${MAX_AMOUNTS} Beträge.`; return; }
      else setAmounts([...list, a]);
      $('s-amount-err').textContent = '';
    });
    box.append(c);
  });
}
$('s-amount-add').addEventListener('click', () => {
  const n = parseInt($('s-amount-new').value, 10);
  if (!(n >= 1 && n <= 1000)) { $('s-amount-err').textContent = 'Betrag zwischen 1 und 1000 €.'; return; }
  if (amounts().length >= MAX_AMOUNTS) { $('s-amount-err').textContent = `Maximal ${MAX_AMOUNTS} Beträge.`; return; }
  setAmounts([...amounts(), n]); $('s-amount-new').value = ''; $('s-amount-err').textContent = '';
});
function collectAmounts() {
  if (amounts().length < 1) { $('s-amount-err').textContent = 'Mindestens einen Betrag wählen.'; return false; }
  cfg.minAmount = 1; cfg.maxAmount = Math.max(1000, ...amounts());
  return true;
}

// ------------------------------------------------------------ 5 columns
document.querySelectorAll('.col-opt').forEach((o) => o.addEventListener('click', () => {
  cfg.amountColumns = Number(o.dataset.cols);
  document.querySelectorAll('.col-opt').forEach((x) => x.classList.toggle('on', x === o));
  renderPreview();
}));
function renderPreview() {
  const cols = [2, 3, 4].includes(Number(cfg.amountColumns)) ? Number(cfg.amountColumns) : 3;
  document.querySelectorAll('.col-opt').forEach((x) => x.classList.toggle('on', Number(x.dataset.cols) === cols));
  const p = $('s-preview'); p.style.setProperty('--pc', cols); p.replaceChildren();
  amounts().forEach((a) => { const s = document.createElement('span'); s.textContent = a + '€'; p.append(s); });
}

// ------------------------------------------------------------ 6 design
function renderDesign() {
  const box = $('s-colors'); box.replaceChildren();
  const current = cfg.buttonColor || '#1e3a8a';
  Object.entries(THEMES).forEach(([k, hex]) => {
    const c = document.createElement('div'); c.className = 'chip' + (current === hex || current === k ? ' on' : ''); c.textContent = k;
    c.style.background = hex; c.style.color = '#fff'; c.style.borderColor = (current === hex || current === k) ? '#111' : 'transparent';
    c.addEventListener('click', () => { cfg.buttonColor = hex; $('s-color-custom').value = ''; renderDesign(); }); box.append(c);
  });
  $('s-color-custom').value = (HEX.test(current) && !Object.values(THEMES).includes(current)) ? current : '';
  $('s-btn-text').value = cfg.buttonTextColor || '#ffffff';
  document.querySelectorAll('[data-shape]').forEach((c) => c.classList.toggle('on', (cfg.buttonShape || 'square') === c.dataset.shape));
  cfg.background = cfg.background || {};
  $('s-bg-color').value = cfg.background.color || '#f7f3ea';
  const bgImg = safeSrc(cfg.background.image);
  $('s-bg-prev').hidden = !bgImg; if (bgImg) $('s-bg-prev').src = bgImg;
  $('s-bg-info').textContent = cfg.background.image ? 'Hintergrundbild gesetzt.' : 'Kein Bild – Farbe mit Muster.';
  const pv = $('s-design-preview'); const hex = THEMES[current] || current;
  pv.style.background = cfg.background.color || '#f7f3ea';
  pv.querySelectorAll('span').forEach((sp) => { sp.style.background = hex; sp.style.color = cfg.buttonTextColor || '#fff'; sp.style.borderRadius = (cfg.buttonShape === 'round') ? '999px' : '10px'; sp.style.border = '2px solid ' + (cfg.accentColor || '#c9a24a'); });
}
$('s-color-custom').addEventListener('input', (e) => { const v = e.target.value.trim(); if (HEX.test(v)) { cfg.buttonColor = v; renderDesign(); } });
$('s-btn-text').addEventListener('change', (e) => { cfg.buttonTextColor = e.target.value; renderDesign(); });
document.querySelectorAll('[data-shape]').forEach((c) => c.addEventListener('click', () => { cfg.buttonShape = c.dataset.shape; renderDesign(); }));
$('s-bg-color').addEventListener('input', (e) => { const v = e.target.value.trim(); if (HEX.test(v)) { cfg.background = cfg.background || {}; cfg.background.color = v; renderDesign(); } });
$('s-bg-pick').addEventListener('click', () => { if (native) native.pickImage('background'); else alert('Nur in der App.'); });
$('s-bg-clear').addEventListener('click', () => {
  cfg.background = cfg.background || {};
  if (native && cfg.background.image && cfg.background.image.startsWith('/files/')) native.deleteFile(cfg.background.image);
  cfg.background.image = ''; renderDesign();
});
function collectDesign() { return true; }

// ------------------------------------------------------------ 7 slides
function slideObjects() { cfg.slides = (cfg.slides || []).map((x) => (typeof x === 'string' ? { src: x } : x)).filter((x) => x && safeSrc(x.src)); return cfg.slides; }
function renderSlideStep() {
  if (!$('s-slide-sec').value) $('s-slide-sec').value = cfg.slideSeconds || 6;
  if (!$('s-slide-max').value) $('s-slide-max').value = cfg.maxSlides || 5;
  // thumbnails: every chosen picture is visible immediately, with its position and a remove button
  const list = $('s-slide-list'); list.replaceChildren();
  slideObjects().forEach((sl, i) => {
    const item = document.createElement('div'); item.className = 'thumb-item';
    const img = document.createElement('img'); img.alt = `Bild ${i + 1}`; img.src = sl.src;
    const num = document.createElement('span'); num.className = 'num'; num.textContent = String(i + 1);
    const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', `Bild ${i + 1} entfernen`);
    x.addEventListener('click', () => { cfg.slides.splice(i, 1); if (native && sl.src.startsWith('/files/')) native.deleteFile(sl.src); renderSlideStep(); });
    item.append(img, num, x); list.append(item);
  });
  $('s-slide-count').textContent = `(${slideObjects().length} von max. ${cfg.maxSlides || 5})`;
  const max = cfg.maxSlides || 5;
  $('s-slide-add').disabled = slideObjects().length >= max;
  $('s-slide-add').textContent = slideObjects().length >= max ? `Maximum erreicht (${max})` : '+ Bild hinzufügen';
}
$('s-slide-add').addEventListener('click', () => { if (native) native.pickImage('slide'); else alert('Nur in der App.'); });
$('s-slide-max').addEventListener('change', () => { cfg.maxSlides = Math.min(10, Math.max(1, parseInt($('s-slide-max').value, 10) || 5)); renderSlideStep(); });
$('s-slide-sec').addEventListener('input', () => { cfg.slideSeconds = Math.min(60, Math.max(2, parseInt($('s-slide-sec').value, 10) || 6)); });
function collectSlides() {
  cfg.slideSeconds = Math.min(60, Math.max(2, parseInt($('s-slide-sec').value, 10) || 6));
  cfg.maxSlides = Math.min(10, Math.max(1, parseInt($('s-slide-max').value, 10) || 5));
  return true;
}

// ------------------------------------------------------------ 8 purposes
function renderCats() {
  const box = $('s-cats'); box.replaceChildren();
  (cfg.categories || []).forEach((c) => {
    const row = document.createElement('div'); row.className = 'switch';
    const l = document.createElement('div'); const b = document.createElement('span'); b.className = 'lbl'; b.textContent = (c.label && (c.label.de || c.label.en)) || c.id; l.append(b);
    const tg = document.createElement('label'); tg.className = 'toggle';
    const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = c.enabled !== false;
    inp.addEventListener('change', () => { c.enabled = inp.checked; });
    tg.append(inp, document.createElement('span')); row.append(l, tg); box.append(row);
  });
}
function collectCats() { return true; }

// ------------------------------------------------------------ 9 sumup + pin
async function refreshSumup() {
  const el = $('s-sumup-status');
  if (!native) { el.textContent = 'Nur in der App verfügbar.'; return; }
  let s = {}; try { s = JSON.parse(await native.sumupStatus()); } catch (e) {}
  sumupLoggedIn = !!s.loggedIn;
  el.className = 'status ' + (s.loggedIn ? 'ok' : 'bad');
  el.textContent = s.loggedIn ? ('✓ Angemeldet' + (s.merchantCode ? ' – Händler ' + s.merchantCode : '')) : '✕ Noch nicht angemeldet';
  if (s.readerActive === true) el.textContent += ' · Terminal verbunden';
  if (!s.affiliateKeySet) el.textContent += ' (Affiliate-Key fehlt – Einstellungen → SumUp → Erweitert)';
}
$('s-sumup-login').addEventListener('click', async () => { await save(); if (native) native.sumupLogin(); });
$('s-reader').addEventListener('click', () => { if (native) native.openReaderPage(); });
window.Kiosk_onResult = function (kind) { if (kind === 'login' || kind === 'logout' || kind === 'reader') refreshSumup(); };

async function collectFinish() {
  const a = $('s-pin').value, b = $('s-pin2').value;
  if (a || b) {
    if (a.length < 4 || a.length > 8 || !/^\d+$/.test(a)) { $('s-pin-err').textContent = 'PIN: 4–8 Ziffern.'; return false; }
    if (a !== b) { $('s-pin-err').textContent = 'PINs stimmen nicht überein.'; return false; }
    try { if (native) await native.setPin(a); } catch (e) {}
  }
  $('s-pin-err').textContent = '';
  await refreshSumup();
  // Real payments only once a SumUp account is connected; otherwise the kiosk stays in test mode.
  cfg.testMode = !sumupLoggedIn;
  cfg.setupDone = true;
  return true;
}

// ------------------------------------------------------------ navigation
const collectors = [collectName, () => true, collectHadith, collectAmounts, () => true, collectDesign, collectSlides, collectCats, collectFinish];
$('btn-next').addEventListener('click', async () => {
  $('btn-next').disabled = true;
  try {
    const ok = await collectors[step]();
    if (!ok) return;
    await save();
    if (step === STEPS - 1) { if (native) native.exitSettings(); else location.href = 'index.html'; return; }
    show(step + 1);
  } finally { $('btn-next').disabled = false; }
});
$('btn-back').addEventListener('click', () => show(step - 1));
window.Kiosk_onBack = () => { if (step > 0) show(step - 1); };

// ------------------------------------------------------------ init
(async function init() {
  cfg = await loadConfig();
  cfg.org = cfg.org || {}; cfg.texts = cfg.texts || { de: {}, en: {}, ar: {} };
  $('s-name').value = cfg.org.name || ''; $('s-address').value = cfg.org.address || '';
  $('s-logo-prev').src = safeSrc(cfg.org.logo) || 'logo-default.png';
  $('s-title').value = (cfg.texts.de && cfg.texts.de.title) || '';
  $('s-subtitle').value = (cfg.texts.de && cfg.texts.de.subtitle) || '';
  $('s-hadith-ar').value = (cfg.texts.de && cfg.texts.de.hadithArabic) || '';
  $('s-hadith-de').value = (cfg.texts.de && cfg.texts.de.hadithText) || '';
  renderChips(); renderCats(); show(0);
})();
