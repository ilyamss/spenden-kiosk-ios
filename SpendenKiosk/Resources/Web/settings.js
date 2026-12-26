'use strict';
const native = window.KioskNative || null;   // see bridge.js — every method returns a Promise
const $ = (id) => document.getElementById(id);
let platform = 'web';
const THEMES = { green: '#0f3d33', gold: '#a8740f', orange: '#d0640a', blue: '#1e3a8a', red: '#7a1029' };
const LANGS = { de: 'Deutsch', en: 'English', ar: 'العربية' };
const PRESETS = [
  { id: 'masjid', icon: 'mosque', label: { de: 'Moschee-Spende', en: 'Mosque donation', ar: 'التبرع للمسجد' } },
  { id: 'newmosque', icon: 'build', label: { de: 'Neue Moschee', en: 'New mosque', ar: 'المسجد الجديد' } },
  { id: 'zakat', icon: 'zakat', label: { de: 'Zakat', en: 'Zakah', ar: 'الزكاة' } },
  { id: 'services', icon: 'services', label: { de: 'Dienste & Gebühren', en: 'Services', ar: 'الخدمات' } },
  { id: 'sadaqa', icon: 'heart', label: { de: 'Sadaqa', en: 'Sadaqah', ar: 'صدقة' } },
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
  if (b.dataset.tab === 'donations') refreshDonations();
}));

// ------------------------------------------------------------ general
function renderGeneral() {
  const o = cfg.org || {};
  $('org-name').value = o.name || ''; $('org-address').value = o.address || '';
  $('logo-prev').src = o.logo || 'logo-default.png';
  const sw = $('swatches'); sw.replaceChildren();
  Object.entries(THEMES).forEach(([k, hex]) => {
    const d = document.createElement('div'); d.className = 'sw' + (cfg.buttonColor === k ? ' on' : ''); d.style.background = hex; d.title = k;
    d.addEventListener('click', () => { cfg.buttonColor = k; $('color-custom').value = ''; renderGeneral(); }); sw.append(d);
  });
  $('color-custom').value = /^#/.test(cfg.buttonColor || '') ? cfg.buttonColor : '';
  const chips = $('lang-chips'); chips.replaceChildren();
  const active = cfg.languages || ['de', 'en', 'ar'];
  Object.entries(LANGS).forEach(([k, name]) => {
    const c = document.createElement('div'); c.className = 'chip' + (active.includes(k) ? ' on' : ''); c.textContent = name;
    c.addEventListener('click', () => {
      let l = (cfg.languages || ['de', 'en', 'ar']).slice();
      if (l.includes(k)) { if (l.length > 1) l = l.filter((x) => x !== k); } else l.push(k);
      cfg.languages = ['de', 'en', 'ar'].filter((x) => l.includes(x));
      if (!cfg.languages.includes(cfg.defaultLanguage)) cfg.defaultLanguage = cfg.languages[0];
      renderGeneral();
    });
    chips.append(c);
  });
  $('default-lang').value = cfg.defaultLanguage || 'de';
  $('opt-test').checked = !!cfg.testMode; $('opt-confirm').checked = cfg.confirmBeforePayment !== false;
  $('opt-lock').checked = cfg.lockTask !== false; $('opt-autostart').checked = cfg.autoStart !== false;
  // Android-only switches; on iOS the kiosk lock is Single App Mode / Guided Access (see deployment guide).
  document.querySelectorAll('.android-only').forEach((el) => { el.style.display = platform === 'ios' ? 'none' : ''; });
  document.querySelectorAll('.ios-only').forEach((el) => { el.style.display = platform === 'ios' ? '' : 'none'; });
}
$('btn-logo').addEventListener('click', () => { if (native) native.pickImage('logo'); else alert('Nur in der App.'); });
$('btn-logo-reset').addEventListener('click', () => { cfg.org = cfg.org || {}; cfg.org.logo = '/assets/kiosk/logo-default.png'; renderGeneral(); });
$('color-custom').addEventListener('input', (e) => { const v = e.target.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(v)) { cfg.buttonColor = v; document.querySelectorAll('.sw').forEach((s) => s.classList.remove('on')); } });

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
  cfg.texts = cfg.texts || {}; cfg.projects = cfg.projects || {};
  const tx = cfg.texts[textLang] || {};
  const f = $('text-forms'); f.replaceChildren();
  const mk = (label, id, val, multi) => {
    const l = document.createElement('label'); l.textContent = label; f.append(l);
    const i = document.createElement(multi ? 'textarea' : 'input'); if (!multi) i.type = 'text'; i.id = id; i.value = val || '';
    if (textLang === 'ar' || id === 't-hadithArabic') i.style.direction = 'rtl'; f.append(i);
  };
  mk('Überschrift', 't-title', tx.title); mk('Unterzeile (farbig)', 't-subtitle', tx.subtitle);
  mk('Hadith (arabisch)', 't-hadithArabic', tx.hadithArabic); mk('Hadith (Übersetzung)', 't-hadithText', tx.hadithText, true);
  mk('Projekte (eine Zeile pro Projekt)', 't-projects', (cfg.projects[textLang] || []).join('\n'), true);
  $('sup-email').value = (cfg.support && cfg.support.email) || ''; $('sup-phone').value = (cfg.support && cfg.support.phone) || '';
}
function collectTexts() {
  if (!$('t-title')) return;
  cfg.texts[textLang] = { title: $('t-title').value, subtitle: $('t-subtitle').value, hadithArabic: $('t-hadithArabic').value, hadithText: $('t-hadithText').value };
  cfg.projects[textLang] = $('t-projects').value.split('\n').map((s) => s.trim()).filter(Boolean);
}

// ------------------------------------------------------------ slides
function renderSlides() {
  const g = $('slide-grid'); g.replaceChildren();
  cfg.slides = cfg.slides || [];
  cfg.slides.forEach((src, i) => {
    const d = document.createElement('div'); d.className = 'slide';
    const img = document.createElement('img'); img.src = src; d.append(img);
    const x = document.createElement('button'); x.className = 'btn red sm'; x.textContent = '✕';
    x.addEventListener('click', () => { cfg.slides.splice(i, 1); if (native && src.startsWith('/files/')) native.deleteFile(src); renderSlides(); });
    d.append(x); g.append(d);
  });
  $('slide-sec').value = cfg.slideSeconds || 6;
}
$('btn-slide-add').addEventListener('click', () => { if (native) native.pickImage('slide'); else alert('Nur in der App.'); });
window.Kiosk_onImagePicked = function (kind, path) {
  if (!path) return;
  if (kind === 'logo') { cfg.org = cfg.org || {}; cfg.org.logo = path; renderGeneral(); }
  else { cfg.slides = cfg.slides || []; cfg.slides.push(path); renderSlides(); }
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

// ------------------------------------------------------------ donations
function eur(c) { return (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 }) + ' €'; }
async function refreshDonations() {
  if (!native) return;
  let t = {}; try { t = JSON.parse(await native.donationTotals()); } catch (e) {}
  $('tot-today').textContent = eur(t.todayCents || 0); $('tot-all').textContent = eur(t.allCents || 0); $('tot-count').textContent = t.count || 0;
  let rows = []; try { rows = JSON.parse(await native.getDonations(100)); } catch (e) {}
  const tb = $('don-rows'); tb.replaceChildren();
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    const d = new Date(r.ts).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    [d, eur(r.amountCents) + (r.test ? ' (Test)' : ''), r.category || '', r.txCode || ''].forEach((v) => { const td = document.createElement('td'); td.textContent = v; tr.append(td); });
    tb.append(tr);
  });
}
$('btn-export').addEventListener('click', () => { if (native) native.shareDonations(); });

// ------------------------------------------------------------ security
$('btn-pin-save').addEventListener('click', async () => {
  const a = $('pin-new').value, b = $('pin-new2').value;
  if (a.length < 4 || a.length > 8 || !/^\d+$/.test(a)) { $('pin-msg').textContent = '4–8 Ziffern.'; return; }
  if (a !== b) { $('pin-msg').textContent = 'PINs stimmen nicht überein.'; return; }
  let ok = true; try { ok = native ? await native.setPin(a) : true; } catch (e) { ok = false; }
  $('pin-msg').textContent = ok ? '✓ PIN gespeichert' : 'Fehler'; $('pin-new').value = ''; $('pin-new2').value = '';
});

// ------------------------------------------------------------ collect & save
function collect() {
  cfg.org = cfg.org || {}; cfg.org.name = $('org-name').value.trim(); cfg.org.address = $('org-address').value.trim();
  const cc = $('color-custom').value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(cc)) cfg.buttonColor = cc;
  cfg.defaultLanguage = $('default-lang').value;
  cfg.testMode = $('opt-test').checked; cfg.confirmBeforePayment = $('opt-confirm').checked;
  cfg.lockTask = $('opt-lock').checked; cfg.autoStart = $('opt-autostart').checked;
  cfg.minAmount = Math.max(1, parseInt($('amt-min').value, 10) || 1);
  cfg.maxAmount = Math.max(cfg.minAmount, parseInt($('amt-max').value, 10) || 500);
  cfg.amounts = (cfg.amounts || []).filter((a) => a >= cfg.minAmount && a <= cfg.maxAmount);
  collectTexts();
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
  renderGeneral(); renderCats(); renderAmounts(); renderTexts(); renderSlides(); refreshSumup(); refreshDonations();
})();
