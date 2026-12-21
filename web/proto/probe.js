function (facts) {
  var startedAt = performance.now();
  var origin = location.origin;
  var top = window === window.top;
  var record = {
    at: startedAt,
    href: location.href,
    origin: origin,
    top: top,
    facts: facts,
    tauriInternalsDefined: typeof window.__TAURI_INTERNALS__ !== 'undefined',
    appContext: false,
    firstIpcRequest: null,
    firstAdsInit: null,
    i18nSetterFired: null,
    localStorageSet: null,
    errors: []
  };
  try {
    Object.defineProperty(window, '__modranthProbe', { value: record, configurable: true });
  } catch (e) {
    window.__modranthProbe = record;
  }
  var appOrigin = origin === 'http://tauri.localhost' || origin === 'tauri://localhost';
  if (!appOrigin || !top) {
    console.log('[modranth-probe]', 'ran, not the app frame', JSON.stringify(record));
    return;
  }
  record.appContext = true;

  var originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    var requestUrl = function (input) {
      if (typeof input === 'string') return input;
      if (input instanceof URL) return input.href;
      return input && typeof input.url === 'string' ? input.url : String(input);
    };
    var isIpc = function (url) {
      return url.indexOf('http://ipc.localhost/') === 0 || url.indexOf('ipc://localhost/') === 0;
    };
    var command = function (url) {
      var rest = url.slice(url.indexOf('localhost/') + 'localhost/'.length).split(/[?#]/)[0];
      try { return decodeURIComponent(rest); } catch (e) { return rest; }
    };
    window.fetch = function (input) {
      try {
        var url = requestUrl(input);
        if (isIpc(url)) {
          var now = performance.now();
          if (!record.firstIpcRequest) {
            record.firstIpcRequest = { at: now, url: url };
            console.log('[modranth-probe]', 'first IPC request', now, url);
          }
          if (!record.firstAdsInit && command(url) === 'plugin:ads|init_ads_window') {
            record.firstAdsInit = { at: now, url: url };
            console.log('[modranth-probe]', 'first init_ads_window', now, url);
          }
        }
      } catch (e) {
        record.errors.push('fetch: ' + e);
      }
      return originalFetch.apply(this, arguments);
    };
  }

  var key = '__VUE_I18N_SYMBOL__';
  try {
    Object.defineProperty(Object.prototype, key, {
      configurable: true,
      enumerable: false,
      get: function () { return undefined; },
      set: function (value) {
        delete Object.prototype[key];
        Object.defineProperty(this, key, { value: value, writable: true, enumerable: true, configurable: true });
        record.i18nSetterFired = { at: performance.now() };
        console.log('[modranth-probe]', 'i18n setter fired', record.i18nSetterFired.at);
      }
    });
  } catch (e) {
    record.errors.push('i18n: ' + e);
  }

  try {
    record.localStorageSet = new Date().toISOString();
    localStorage.setItem('modranth:probe', record.localStorageSet);
  } catch (e) {
    record.localStorageSet = null;
    record.errors.push('localStorage: ' + e);
  }

  console.log('[modranth-probe]', JSON.stringify(record));
}
