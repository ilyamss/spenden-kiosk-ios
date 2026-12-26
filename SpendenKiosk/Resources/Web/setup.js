'use strict';
/* First-launch wizard. Writes the same config document the kiosk and the settings page use.
 * Steps: name → logo → hadith → amounts → columns → categories → SumUp + PIN. Saves after every step. */
const native = window.KioskNative || null;
const $ = (id) => document.getElementById(id);
const PRESET_AMOUNTS = [5, 10, 15, 20, 25, 30, 50, 100, 200, 500, 1000];
const MAX_AMOUNTS = 12;
const STEPS = 7;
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
  if (step === 4) renderPreview();
  if (step === 6) refreshSumup();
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
  if (kind !== 'logo' || !path) return;
  cfg.org = cfg.org || {}; cfg.org.logo = path; $('s-logo-prev').src = path; save();
};

// ------------------------------------------------------------ 3 hadith
function collectHadith() {
  cfg.texts = cfg.texts || {}; ['de', 'en', 'ar'].forEach((l) => { cfg.texts[l] = cfg.texts[l] || {}; });
  cfg.texts.de.title = $('s-title').value.trim();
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

// ------------------------------------------------------------ 6 categories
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

// ------------------------------------------------------------ 7 sumup + pin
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
const collectors = [collectName, () => true, collectHadith, collectAmounts, () => true, collectCats, collectFinish];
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
  $('s-logo-prev').src = cfg.org.logo || 'logo-default.png';
  $('s-title').value = (cfg.texts.de && cfg.texts.de.title) || '';
  $('s-hadith-ar').value = (cfg.texts.de && cfg.texts.de.hadithArabic) || '';
  $('s-hadith-de').value = (cfg.texts.de && cfg.texts.de.hadithText) || '';
  renderChips(); renderCats(); show(0);
})();
