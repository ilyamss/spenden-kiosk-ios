'use strict';
/*
 * Native bridge adapter — the single place where the web UI touches the platform.
 *
 * Android: the app injects a synchronous JavascriptInterface as window.Kiosk.
 * iOS:     the app installs a WKScriptMessageHandlerWithReply named "kiosk";
 *          window.webkit.messageHandlers.kiosk.postMessage(...) returns a Promise.
 * Browser: neither exists → window.KioskNative is null and the pages fall back to
 *          default-config.json / localStorage so the UI can be previewed and tested.
 *
 * Every method of window.KioskNative returns a Promise, whatever the platform.
 * Return values mirror the Android KioskBridge: JSON *strings* for getConfig,
 * sumupStatus, getDonations, donationTotals; booleans for saveConfig, checkPin,
 * setPin, hasCustomPin, openSettings; plain strings for appVersion and platform.
 *
 * Native → web callbacks (both platforms call these on window):
 *   Kiosk_onResult(kind, json)        kind: 'payment' | 'login' | 'logout' | 'reader'
 *   Kiosk_onImagePicked(kind, path)   kind: 'logo' | 'background' | 'slide'; path '' when cancelled
 *   Kiosk_onBack()                    hardware/system back while on the settings page
 *
 * shareFile(name, base64, mime) hands generated report bytes (xlsx/pdf) to the platform share sheet.
 * pinStatus() → JSON {locked, seconds, failures}: the native PIN lock-out (5 wrong PINs → 30 s … 5 min).
 *
 * Access: the kiosk page may call getConfig, startPayment, prepareReader, openSettings(pin), pinStatus, openSetup
 * (first launch only). All other methods are refused by the native side unless the settings or the wizard are open.
 */
(function () {
  const METHODS = [
    'getConfig', 'saveConfig', 'checkPin', 'setPin', 'hasCustomPin', 'openSettings', 'openSetup', 'exitSettings',
    'pinStatus', 'pickImage', 'deleteFile', 'startPayment', 'prepareReader', 'sumupLogin', 'sumupLogout', 'sumupStatus',
    'openReaderPage', 'getDonations', 'donationTotals', 'shareDonations', 'shareFile', 'appVersion', 'platform',
  ];
  let impl = null;
  if (window.Kiosk && typeof window.Kiosk.getConfig === 'function') {
    impl = { kind: 'android' };
    METHODS.forEach((m) => {
      impl[m] = (...args) => {
        try {
          const fn = window.Kiosk[m];
          if (typeof fn !== 'function') return Promise.resolve(m === 'platform' ? 'android' : undefined);
          return Promise.resolve(fn.apply(window.Kiosk, args));
        } catch (e) { return Promise.reject(e); }
      };
    });
  } else if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.kiosk) {
    impl = { kind: 'ios' };
    METHODS.forEach((m) => {
      impl[m] = (...args) => window.webkit.messageHandlers.kiosk.postMessage({ method: m, args });
    });
  }
  window.KioskNative = impl;
})();
