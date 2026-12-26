'use strict';

const UI = {
  de: {
    dir: 'ltr', name: 'Deutsch', code: 'DE', support: 'Hilfe & Support', otherAmount: 'Anderer Betrag', projects: 'Die Moschee-Projekte', chooseAmount: 'Spendenbetrag wählen', terminal: 'Spenden-Terminal',
    sentTitle: 'Zahlung am Terminal', sentSub: 'Bitte Karte oder Smartphone an das Kartenterminal halten.',
    successTitle: 'Baraka Allahu Feek', successSub: 'Ihre Spende wurde erfolgreich abgeschlossen. Vielen Dank!',
    retryTitle: 'Erneut versuchen', retrySub: 'Zahlung nicht abgeschlossen. Bitte erneut versuchen.',
    errorTitle: 'Terminal nicht erreichbar', errorSub: 'Bitte später erneut versuchen oder einen Mitarbeiter fragen.',
    notLoggedTitle: 'Kiosk nicht eingerichtet', notLoggedSub: 'Bitte einen Mitarbeiter fragen (SumUp-Anmeldung fehlt).',
    retryBtn: 'Erneut versuchen', homeBtn: 'Startseite', modalTitle: 'Betrag eingeben (€)',
    amountRange: (a, b) => `Bitte einen Betrag zwischen ${a} € und ${b} € eingeben.`,
    testMode: 'TESTMODUS – es wird kein Geld abgebucht', supportTitle: 'Kontakt', emailLabel: 'E-Mail', phoneLabel: 'Telefon',
    close: 'Schließen', cancel: 'Abbrechen', noProjects: 'Bald mehr Informationen.',
    confirmTitle: 'Spende bestätigen', confirmYes: 'Jetzt spenden', confirmNo: 'Abbrechen',
    confirmWarn: 'Mit „Jetzt spenden“ wird das Kartenterminal gestartet. Bitte nur fortfahren, wenn Sie wirklich spenden möchten – nicht zum Ausprobieren drücken.',
    pinWrong: 'Falsche PIN',
  },
  en: {
    dir: 'ltr', name: 'English', code: 'EN', support: 'Help & Support', otherAmount: 'Other amount', projects: 'Mosque projects', chooseAmount: 'Choose an amount', terminal: 'Donation terminal',
    sentTitle: 'Payment on the terminal', sentSub: 'Please tap your card or phone on the card terminal.',
    successTitle: 'Baraka Allahu Feek', successSub: 'Your donation was successful. Thank you!',
    retryTitle: 'Try again', retrySub: 'Payment not completed. Please try again.',
    errorTitle: 'Terminal not reachable', errorSub: 'Please try again later or ask a staff member.',
    notLoggedTitle: 'Kiosk not set up', notLoggedSub: 'Please ask a staff member (SumUp login missing).',
    retryBtn: 'Try again', homeBtn: 'Home', modalTitle: 'Enter amount (€)',
    amountRange: (a, b) => `Please enter an amount between ${a} € and ${b} €.`,
    testMode: 'TEST MODE – no money will be charged', supportTitle: 'Contact', emailLabel: 'Email', phoneLabel: 'Phone',
    close: 'Close', cancel: 'Cancel', noProjects: 'More information coming soon.',
    confirmTitle: 'Confirm donation', confirmYes: 'Donate now', confirmNo: 'Cancel',
    confirmWarn: '“Donate now” starts the card terminal. Please continue only if you really want to donate – not just to try it out.',
    pinWrong: 'Wrong PIN',
  },
  ar: {
    dir: 'rtl', name: 'العربية', code: 'AR', support: 'مساعدة ودعم', otherAmount: 'مبلغ آخر', projects: 'مشاريع المسجد', chooseAmount: 'اختر مبلغ التبرع', terminal: 'جهاز التبرع',
    sentTitle: 'الدفع على الجهاز', sentSub: 'المرجو تقريب البطاقة أو الهاتف من جهاز الدفع.',
    successTitle: 'بارك الله فيك', successSub: 'تم استلام تبرعك بنجاح. جزاك الله خيرا',
    retryTitle: 'أعد المحاولة', retrySub: 'لم يتم إتمام الدفع. يمكنك المحاولة مرة أخرى.',
    errorTitle: 'تعذر الاتصال بجهاز الدفع', errorSub: 'المرجو المحاولة لاحقا أو طلب المساعدة من أحد المسؤولين.',
    notLoggedTitle: 'الجهاز غير مهيأ', notLoggedSub: 'المرجو طلب المساعدة من أحد المسؤولين.',
    retryBtn: 'أعد المحاولة', homeBtn: 'القائمة الرئيسية', modalTitle: 'أدخل المبلغ (€)',
    amountRange: (a, b) => `المرجو إدخال مبلغ بين ${a} € و ${b} €.`,
    testMode: 'وضع تجريبي – لن يتم خصم أي مبلغ', supportTitle: 'تواصل معنا', emailLabel: 'البريد الإلكتروني', phoneLabel: 'الهاتف',
    close: 'إغلاق', cancel: 'إلغاء', noProjects: 'المزيد من المعلومات قريبا.',
    confirmTitle: 'تأكيد التبرع', confirmYes: 'تبرع الآن', confirmNo: 'إلغاء',
    confirmWarn: 'بالضغط على «تبرع الآن» يبدأ جهاز الدفع. المرجو المتابعة فقط إذا كنت تريد التبرع فعلا، وليس للتجربة.',
    pinWrong: 'الرمز غير صحيح',
  },
};
const LANG_ORDER = ['de', 'en', 'ar'];
const THEMES = { navy: '#1e3a8a', green: '#0f3d33', gold: '#a8740f', orange: '#d0640a', blue: '#1d4ed8', red: '#7a1029', black: '#1f2937' };
const DEFAULT_THEME = { buttonColor: '#1e3a8a', buttonTextColor: '#ffffff', accentColor: '#c9a24a', buttonShape: 'square', backgroundColor: '#f7f3ea', textColor: '#1a2238' };
const ICONS = {
  mosque: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 21V12h16v9"/><path d="M8 21v-5a4 4 0 0 1 8 0v5"/><path d="M6 12c0-4 3-6 6-8 3 2 6 4 6 8"/><path d="M12 2v2"/></svg>',
  build: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-6h6v6"/><path d="M12 4V2"/></svg>',
  zakat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5h3.5a2 2 0 0 1 0 4H9.5h4a2 2 0 0 1 0 4H9"/></svg>',
  services: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 21s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/></svg>',
  hands: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12l4-4 5 3 5-3 4 4-7 8h-4z"/></svg>',
  funeral: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v18M6 9h12M5 21h14"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/></svg>',
};

// Test hooks: the native app (or a test harness) may inject window.__KIOSK_TEST before this script runs.
const TEST = window.__KIOSK_TEST || {};
const RETRY_IDLE_MS = TEST.retryIdleMs || 30000;
const HOME_IDLE_MS = TEST.homeIdleMs || 90000;
const PAYMENT_TIMEOUT_MS = TEST.paymentTimeoutMs || 180000;
const SUCCESS_MS = TEST.successMs || 6000;

let config = null;
let currentLang = 'de';
let currentCat = null;
let currentAmount = null;
let retryKind = 'retry';
let busy = false;
let resetTimer = null;
let idleTimer = null;
let payTimer = null;
let customStr = '';
let pinStr = '';
let logoTaps = [];

const $ = (id) => document.getElementById(id);
const native = window.KioskNative || null;   // see bridge.js — every method returns a Promise

// -------------------------------------------------------------- config
async function loadConfig() {
  if (native) return JSON.parse(await native.getConfig());
  const r = await fetch('default-config.json', { cache: 'no-store' });
  return r.json();
}
function L() { return UI[currentLang]; }
function t(key) {
  const o = (config.labels && config.labels[currentLang]) || {};
  return (typeof o[key] === 'string' && o[key].trim()) ? o[key] : UI[currentLang][key];
}

// -------------------------------------------------------------- theme
function hexToRgb(h) { const i = parseInt(h.slice(1), 16); return [(i >> 16) & 255, (i >> 8) & 255, i & 255]; }
function colorOf(v, fallback) { const c = v || fallback; const hex = THEMES[c] || (/^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback); return hex; }
function shade(hex, f) { const [r, g, b] = hexToRgb(hex); return `rgb(${Math.round(r * f)}, ${Math.round(g * f)}, ${Math.round(b * f)})`; }
/** Theme from config: button colour/text, accent (gold), shape, background colour or image. */
function applyTheme() {
  const root = document.documentElement.style;
  const btn = colorOf(config.buttonColor, DEFAULT_THEME.buttonColor);
  root.setProperty('--btn', btn); root.setProperty('--btn-2', shade(btn, 0.72));
  root.setProperty('--btn-text', colorOf(config.buttonTextColor, DEFAULT_THEME.buttonTextColor));
  root.setProperty('--accent', colorOf(config.accentColor, DEFAULT_THEME.accentColor));
  root.setProperty('--ink', colorOf(config.textColor, DEFAULT_THEME.textColor));
  const bg = config.background || {};
  root.setProperty('--bg', colorOf(bg.color, DEFAULT_THEME.backgroundColor));
  document.body.dataset.shape = config.buttonShape === 'round' ? 'round' : 'square';
  if (bg.image) { document.body.style.backgroundImage = `url("${bg.image}")`; document.body.classList.add('has-bg-image'); }
  else { document.body.style.backgroundImage = ''; document.body.classList.remove('has-bg-image'); }
}

// -------------------------------------------------------------- flags / language
function makeFlag(lang) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'flag'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('aria-hidden', 'true');
  if (lang === 'de') { s.setAttribute('viewBox', '0 0 5 3'); s.innerHTML = '<rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#DD0000"/><rect y="2" width="5" height="1" fill="#FFCE00"/>'; }
  else if (lang === 'en') { s.setAttribute('viewBox', '0 0 60 30'); s.innerHTML = '<rect width="60" height="30" fill="#012169"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" stroke-width="2"/><path d="M30,0 V30 M0,15 H60" stroke="#fff" stroke-width="10"/><path d="M30,0 V30 M0,15 H60" stroke="#C8102E" stroke-width="6"/>'; }
  else { s.setAttribute('viewBox', '0 0 5 3'); s.innerHTML = '<rect width="5" height="3" fill="#0f3d33"/><text x="2.5" y="2.25" text-anchor="middle" font-size="2.2" fill="#fff" font-weight="700">ع</text>'; }
  return s;
}
function langs() { const l = (config.languages || LANG_ORDER).filter((x) => UI[x]); return l.length ? l : ['de']; }
function buildLangMenu() {
  const seg = $('lang-seg'); seg.replaceChildren();
  langs().forEach((lang) => {
    const b = document.createElement('button'); b.className = 'lang-item'; b.dataset.lang = lang; b.setAttribute('aria-label', UI[lang].name);
    const n = document.createElement('span'); n.textContent = UI[lang].code;
    b.append(makeFlag(lang), n);
    b.addEventListener('click', () => applyLang(lang));
    seg.append(b);
  });
  seg.style.visibility = langs().length > 1 ? 'visible' : 'hidden';
}
function applyLang(lang) {
  currentLang = UI[lang] ? lang : 'de';
  const i = L();
  const tx = (config.texts && config.texts[currentLang]) || {};
  document.documentElement.lang = currentLang; document.documentElement.dir = i.dir;
  document.querySelectorAll('.lang-item').forEach((el) => el.classList.toggle('active', el.dataset.lang === currentLang));
  $('t-choose').textContent = t('chooseAmount'); $('topline-text').textContent = t('terminal') + ((config.org && config.org.name) ? ' · ' + config.org.name : '');
  $('t-title').textContent = tx.title || ''; $('t-sub').textContent = tx.subtitle || '';
  $('t-hadith-ar').textContent = tx.hadithArabic || ''; $('t-hadith').textContent = currentLang === 'ar' ? '' : (tx.hadithText || '');
  $('support-label').textContent = t('support'); const cb = $('btn-custom'); if (cb) cb.querySelector('span').textContent = t('otherAmount');
  $('btn-projects').textContent = ((config.projects && config.projects[currentLang]) || []).length ? t('projects') : '';
  $('t-sent-title').textContent = t('sentTitle'); $('t-sent-sub').textContent = t('sentSub');
  $('t-success-title').textContent = t('successTitle'); $('t-success-sub').textContent = t('successSub');
  $('t-retry-title').textContent = t(retryKind + 'Title'); $('t-retry-sub').textContent = t(retryKind + 'Sub');
  $('btn-retry-now').textContent = t('retryBtn'); $('btn-back-home').textContent = t('homeBtn');
  $('t-modal-title').textContent = t('modalTitle'); $('btn-close-custom').textContent = t('cancel');
  $('t-support-title').textContent = t('supportTitle'); $('t-email-label').textContent = t('emailLabel'); $('t-phone-label').textContent = t('phoneLabel');
  $('btn-close-support').textContent = t('close'); $('t-projects-title').textContent = t('projects'); $('btn-close-projects').textContent = t('close');
  $('test-banner').textContent = t('testMode');
  $('t-confirm-title').textContent = t('confirmTitle'); $('t-confirm-warn').textContent = t('confirmWarn');
  $('btn-confirm-yes').textContent = t('confirmYes'); $('btn-confirm-no').textContent = t('confirmNo');
  renderCats(); renderProjects(); renderCaptions();
  if (currentCat) { $('sending-cat').textContent = catLabel(currentCat); $('confirm-cat').textContent = catLabel(currentCat); }
  if (slider.imgs.length) showSlide(slider.index);
  if ($('custom-error').textContent) showCustomError();
}

// -------------------------------------------------------------- categories
function enabledCats() { return (config.categories || []).filter((c) => c && c.enabled !== false); }
function catLabel(c) { if (!c) return ''; const l = c.label || {}; return l[currentLang] || l.de || l.en || c.id; }
function renderCats() {
  const box = $('cats'); box.replaceChildren();
  const cats = enabledCats();
  if (!currentCat || !cats.some((c) => c.id === currentCat.id)) currentCat = cats[0] || null;
  if (cats.length < 2) return;
  cats.forEach((c) => {
    const b = document.createElement('button'); b.className = 'cat' + (currentCat && c.id === currentCat.id ? ' sel' : '');
    b.innerHTML = ICONS[c.icon] || ICONS.star;
    const s = document.createElement('span'); s.textContent = catLabel(c); b.append(s);
    b.addEventListener('click', () => { currentCat = c; renderCats(); });
    box.append(b);
  });
}

// -------------------------------------------------------------- amounts / support / projects
function renderAmounts() {
  const box = $('amounts'); box.replaceChildren();
  const cols = [2, 3, 4].includes(Number(config.amountColumns)) ? Number(config.amountColumns) : 2;
  document.documentElement.style.setProperty('--amt-cols', cols);
  box.dataset.cols = cols;
  (config.amounts || []).forEach((a) => {
    const b = document.createElement('button'); b.className = 'amt'; b.textContent = `${a} €`;
    b.addEventListener('click', () => askConfirm(a)); box.append(b);
  });
  const c = document.createElement('button'); c.className = 'custom-btn'; c.id = 'btn-custom';
  const label = document.createElement('span'); label.textContent = t('otherAmount');
  c.append(label);
  c.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>');
  c.addEventListener('click', () => { if (busy) return; customStr = ''; $('custom-error').textContent = ''; updateCustomDisplay(); openModal('custom-modal'); });
  box.append(c);
}
function renderSupport() {
  const s = config.support || {};
  $('support-email').textContent = s.email || '–'; $('support-phone').textContent = s.phone || '–';
  $('support-btn').style.visibility = (s.email || s.phone) ? 'visible' : 'hidden';
}
function renderProjects() {
  const ul = $('proj-list'); ul.replaceChildren();
  const list = (config.projects && config.projects[currentLang]) || [];
  (list.length ? list : [t('noProjects')]).forEach((p) => { const li = document.createElement('li'); li.textContent = p; ul.append(li); });
}
function renderOrg() {
  const o = config.org || {};
  $('logo').src = o.logo || 'logo-default.png';
  $('footer-text').textContent = o.address || '';
}

// -------------------------------------------------------------- slider
const slider = { imgs: [], index: 0, timer: null, items: [] };
function slideItems() {
  const max = Math.max(1, Math.min(10, Number(config.maxSlides) || 5));
  return (config.slides || []).map((x) => (typeof x === 'string' ? { src: x } : x)).filter((x) => x && x.src).slice(0, max);
}
function capText(v) { if (!v) return ''; if (typeof v === 'string') return v; return v[currentLang] || v.de || v.en || ''; }
function showSlide(i) {
  const n = slider.imgs.length; if (!n) return;
  slider.index = (i + n) % n;
  const dirK = document.documentElement.dir === 'rtl' ? 1 : -1;
  $('slides').style.transform = `translateX(${dirK * slider.index * 100}%)`;
  document.querySelectorAll('.dot').forEach((d, k) => d.classList.toggle('on', k === slider.index));
}
function restartSlideTimer() {
  clearInterval(slider.timer);
  if (slider.imgs.length > 1) slider.timer = setInterval(() => showSlide(slider.index + 1), Math.max(2, Number(config.slideSeconds) || 6) * 1000);
}
function renderCaptions() {
  document.querySelectorAll('.slide').forEach((el, k) => {
    const it = slider.items[k]; if (!it) return;
    const title = capText(it.title), text = capText(it.text), note = capText(it.note);
    const cap = el.querySelector('.caption');
    el.classList.toggle('captioned', !!(title || text || note));
    cap.querySelector('.c-title').textContent = title; cap.querySelector('.c-text').textContent = text; cap.querySelector('.c-note').textContent = note;
  });
}
function loadSlides() {
  const items = slideItems();
  const wrap = $('slider');
  if (!items.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = '';
  const box = $('slides'), dots = $('dots'); box.replaceChildren(); dots.replaceChildren(); slider.imgs = []; slider.items = items;
  items.forEach((it) => {
    const el = document.createElement('div'); el.className = 'slide';
    const img = document.createElement('img'); img.alt = ''; img.draggable = false; img.src = it.src; el.append(img); slider.imgs.push(img);
    const cap = document.createElement('div'); cap.className = 'caption';
    cap.innerHTML = '<div class="c-title"></div><div class="c-text"></div><div class="c-note"></div>';
    el.append(cap); box.append(el);
    const d = document.createElement('span'); d.className = 'dot'; dots.append(d);
  });
  dots.style.display = items.length < 2 ? 'none' : '';
  renderCaptions(); showSlide(0); restartSlideTimer();
  let startX = null;
  wrap.onpointerdown = (e) => { startX = e.clientX; };
  wrap.onpointerup = (e) => {
    if (startX === null) return; const dx = e.clientX - startX; startX = null;
    if (Math.abs(dx) < 40) return;
    const rtl = document.documentElement.dir === 'rtl';
    showSlide(slider.index + ((dx < 0) !== rtl ? 1 : -1)); restartSlideTimer();
  };
  wrap.onpointercancel = () => { startX = null; };
}

// -------------------------------------------------------------- modals / screens
function openModal(id) { $(id).classList.add('open'); }
function closeModal(id) { $(id).classList.remove('open'); }
function closeAllModals() { document.querySelectorAll('.modal.open').forEach((m) => m.classList.remove('open')); }
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m && m.id !== 'custom-modal' && m.id !== 'pin-modal') closeModal(m.id); }));
function showScreen(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active')); $(id).classList.add('active'); }
function clearTimers() { clearTimeout(resetTimer); clearTimeout(payTimer); resetTimer = null; payTimer = null; }
function goHome() { clearTimers(); busy = false; showScreen('screen-home'); }
function showRetry(kind) {
  clearTimers(); busy = false; retryKind = kind; applyLang(currentLang); showScreen('screen-retry');
  resetTimer = setTimeout(goHome, RETRY_IDLE_MS);
}
function showSuccess() {
  clearTimers(); busy = false; showScreen('screen-success');
  resetTimer = setTimeout(() => { goHome(); applyLang(config.defaultLanguage || 'de'); }, SUCCESS_MS);
}
function bumpIdle() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (busy) return bumpIdle();
    closeAllModals();
    if ($('screen-home').classList.contains('active')) applyLang(config.defaultLanguage || 'de');
    else goHome();
  }, HOME_IDLE_MS);
}
['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, bumpIdle, { passive: true }));

// -------------------------------------------------------------- payment
function askConfirm(amount) {
  if (busy) return;
  const a = Number(amount);
  if (!Number.isFinite(a) || a < (config.minAmount || 1) || a > (config.maxAmount || 500)) return;
  currentAmount = a;
  if (config.confirmBeforePayment === false) return startPayment(a);
  $('confirm-amount').textContent = `${a} €`; $('confirm-cat').textContent = catLabel(currentCat);
  openModal('confirm-modal');
}
function startPayment(amount) {
  if (busy) return;
  busy = true; clearTimers(); closeAllModals();
  currentAmount = amount;
  $('sending-amount').textContent = `${amount} €`; $('sending-cat').textContent = catLabel(currentCat);
  applyLang(currentLang); showScreen('screen-sending');
  payTimer = setTimeout(() => { if (busy) showRetry('retry'); }, PAYMENT_TIMEOUT_MS);
  const title = ((config.org && config.org.name) ? config.org.name + ' – ' : '') + (catLabel(currentCat) || 'Spende');
  const catId = currentCat ? currentCat.id : 'donation';
  if (native) native.startPayment(Math.round(amount * 100), title.slice(0, 60), catId);
  else setTimeout(() => window.Kiosk_onResult('payment', JSON.stringify({ ok: true, resultCode: 1 })), 2500);
}
// Payment result from the native layer. `failure` is the platform-independent reason
// (see docs/state-machine.md): notLoggedIn | readerUnavailable | noConnectivity | timeout |
// sdkBusy | duplicateId | declined | cancelled | unknown. `resultCode` is the raw SDK code.
const FAILURE_SCREEN = {
  notLoggedIn: 'notLogged', readerUnavailable: 'error', noConnectivity: 'error', timeout: 'error',
  sdkBusy: 'error', duplicateId: 'retry', declined: 'retry', cancelled: 'retry', unknown: 'retry',
};
window.Kiosk_onResult = function (kind, json) {
  if (kind !== 'payment') return;
  let r = {}; try { r = JSON.parse(json); } catch (e) {}
  if (!busy) return;
  if (r.ok) return showSuccess();
  if (r.failure && FAILURE_SCREEN[r.failure]) return showRetry(FAILURE_SCREEN[r.failure]);
  const rc = Number(r.resultCode);                                        // legacy Android codes
  if (rc === 8 || rc === 10 || rc === 5) return showRetry('notLogged');
  if (rc === 6) return showRetry('error');
  showRetry('retry');
};

// -------------------------------------------------------------- custom amount keypad
function updateCustomDisplay() { const n = parseInt(customStr || '0', 10); $('custom-display').textContent = `${Number.isFinite(n) ? n : 0} €`; }
function showCustomError() { $('custom-error').textContent = L().amountRange(config.minAmount || 1, config.maxAmount || 500); }
function buildKeypad(boxId, onKey) {
  const box = $(boxId); box.replaceChildren();
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].forEach((k) => {
    const b = document.createElement('button'); b.className = 'key' + (k === 'C' ? ' clr' : ''); b.textContent = k;
    b.addEventListener('click', () => onKey(k)); box.append(b);
  });
}
buildKeypad('keypad', (k) => {
  $('custom-error').textContent = '';
  const maxLen = String(Math.floor(config ? (config.maxAmount || 500) : 500)).length;
  if (k === 'C') customStr = ''; else if (k === '⌫') customStr = customStr.slice(0, -1);
  else if (customStr.length < maxLen && (customStr !== '' || k !== '0')) customStr += k;
  updateCustomDisplay();
});
$('btn-close-custom').addEventListener('click', () => closeModal('custom-modal'));
$('btn-confirm-custom').addEventListener('click', () => {
  const n = parseInt(customStr, 10);
  if (!Number.isFinite(n) || n < (config.minAmount || 1) || n > (config.maxAmount || 500)) return showCustomError();
  closeModal('custom-modal'); askConfirm(n);
});
$('btn-confirm-yes').addEventListener('click', () => startPayment(currentAmount));
$('btn-confirm-no').addEventListener('click', () => closeModal('confirm-modal'));
$('btn-retry-now').addEventListener('click', () => { if (currentAmount) { busy = false; startPayment(currentAmount); } else goHome(); });
$('btn-back-home').addEventListener('click', goHome);
$('support-btn').addEventListener('click', () => openModal('support-modal'));
$('btn-projects').addEventListener('click', () => { if ($('btn-projects').textContent) openModal('projects-modal'); });
document.addEventListener('contextmenu', (e) => e.preventDefault());

// -------------------------------------------------------------- admin PIN (tap logo 5x)
function renderPin() { $('pin-dots').textContent = '●'.repeat(pinStr.length) + '○'.repeat(Math.max(0, 4 - pinStr.length)); }
buildKeypad('pin-keypad', (k) => {
  $('pin-error').textContent = '';
  if (k === 'C') pinStr = ''; else if (k === '⌫') pinStr = pinStr.slice(0, -1); else if (pinStr.length < 8) pinStr += k;
  renderPin();
});
$('logo').addEventListener('click', () => {
  const now = Date.now(); logoTaps = logoTaps.filter((x) => now - x < 3000); logoTaps.push(now);
  if (logoTaps.length >= 5) { logoTaps = []; pinStr = ''; renderPin(); $('pin-error').textContent = ''; openModal('pin-modal'); }
});
$('btn-pin-ok').addEventListener('click', async () => {
  if (!native) { closeModal('pin-modal'); location.href = 'settings.html'; return; }
  const ok = await native.openSettings(pinStr).catch(() => false);
  if (ok) closeModal('pin-modal');
  else { $('pin-error').textContent = L().pinWrong; pinStr = ''; renderPin(); }
});

// -------------------------------------------------------------- init
(async function init() {
  try { config = await loadConfig(); } catch (e) { config = { amounts: [5, 10, 20], texts: {}, categories: [] }; }
  // First launch: the setup wizard (setup.html) collects name, logo, hadith, amounts, layout and the SumUp login.
  if (native && !config.setupDone) { native.openSetup(); return; }
  $('test-banner').classList.toggle('show', !!config.testMode);
  $('net').classList.toggle('off', !navigator.onLine);
  window.addEventListener('online', () => $('net').classList.remove('off'));
  window.addEventListener('offline', () => $('net').classList.add('off'));
  applyTheme(); renderOrg(); renderAmounts(); renderSupport(); buildLangMenu();
  applyLang(config.defaultLanguage || 'de'); loadSlides(); bumpIdle();
  if (native && !config.testMode) setTimeout(() => native.prepareReader(), 1500);
})();
