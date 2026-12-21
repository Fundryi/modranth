function (facts) {
  var MODE = 'pin';
  var origin = location.origin;
  if (window !== window.top || (origin !== 'http://tauri.localhost' && origin !== 'tauri://localhost')) return;

  var SIDEBAR_BREAKPOINT_PX = 1136;
  var NO_ADS_SIDEBAR_WIDTH = '300px';
  var PAGE_CONTEXT_KEY = Symbol.for('modrinth:pageContext');
  var I18N_KEY = '__VUE_I18N_SYMBOL__';
  var FALLBACK_WARNING = 'IPC custom protocol failed';
  var FLAG_DIRTY = 16;
  var FLAG_EVALUATED = 128;
  var READY_DELAY_MS = 5000;
  var NO_MOUNT_DELAY_MS = 20000;

  var filterOn = MODE === 'pin' || MODE === 'ipc-css';
  var answers = {};
  ['init_ads_window', 'hide_ads_window', 'update_ads_window_hold', 'open_ads_consent_preferences',
    'perform_ads_consent_action', 'get_ads_debug_state', 'record_ads_click', 'open_link'].forEach(function (name) {
    answers['plugin:ads|' + name] = null;
  });
  answers['plugin:ads|should_show_ads_consent_popup'] = false;

  var styles = {
    pin: [
      '.app-sidebar>.ad-parent,.app-sidebar>a[href="https://modrinth.plus?app"]{display:none!important}'
    ],
    'ipc-css': [
      '.app-sidebar>.ad-parent,.app-sidebar>a[href="https://modrinth.plus?app"]{display:none!important}',
      '#sidebar-teleport-target[style*="padding-bottom"]{padding-bottom:0!important}',
      '.sidebar-default-content>section[style*="padding-bottom"]{padding-bottom:.5rem!important}',
      '.app-sidebar .sidebar-scroll-fade.bottom-0[style*="height"]{height:2rem!important}',
      '.app-sidebar .sidebar-scroll-fade.bottom-0:not([data-modranth-fade="1"]){opacity:0!important}',
      '.overflow-y-auto.overscroll-contain[style*="max-height"][style*="250px"]{max-height:min(32rem,max(0px,calc(100dvh - 8rem)))!important}',
      'div.mt-6:has(>h2):has(+section #enable-telemetry-label){display:none!important}',
      '.app-grid-layout,.app-contents{--right-bar-width:300px!important}'
    ],
    off: []
  }[MODE] || [];

  var report = {
    mode: MODE,
    facts: facts,
    startedAt: performance.now(),
    tauriInternalsAtStart: typeof window.__TAURI_INTERNALS__ !== 'undefined',
    steps: {},
    ipcSeen: 0,
    ipcAnswered: {},
    adsPassedThrough: {},
    fallbackWarningSeen: false,
    mediaQueries: {},
    mountedAt: null,
    mountedVia: null,
    readyAt: null,
    errors: [],
    last: null
  };
  try {
    Object.defineProperty(window, '__modranthAds', { value: report, configurable: true });
  } catch (e) {
    window.__modranthAds = report;
  }

  function step(name, done, reason) {
    report.steps[name] = { done: !!done, at: performance.now(), reason: reason || null };
  }
  function fail(where, e) {
    report.errors.push(where + ': ' + (e && e.message ? e.message : String(e)));
  }
  function bump(counts, key) {
    counts[key] = (counts[key] || 0) + 1;
  }

  var realFetch = window.fetch;
  if (typeof realFetch !== 'function') {
    step('fetchFilter', false, 'window.fetch missing');
  } else {
    var requestUrl = function (input) {
      if (typeof input === 'string') return input;
      if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
      return input && typeof input.url === 'string' ? input.url : String(input);
    };
    var ipcCommand = function (url) {
      var match = /^(?:https?:\/\/ipc\.localhost|ipc:\/\/localhost)\/([^?#]*)/.exec(url);
      if (!match) return null;
      try { return decodeURIComponent(match[1]); } catch (e) { return match[1]; }
    };
    window.fetch = function (input) {
      var synthetic = null;
      try {
        var command = ipcCommand(requestUrl(input));
        if (command !== null) {
          report.ipcSeen++;
          if (filterOn && Object.prototype.hasOwnProperty.call(answers, command)) {
            synthetic = new Response(JSON.stringify(answers[command]), {
              status: 200,
              headers: { 'Tauri-Response': 'ok', 'Content-Type': 'application/json' }
            });
            bump(report.ipcAnswered, command);
          } else if (command.indexOf('plugin:ads|') === 0) {
            bump(report.adsPassedThrough, command);
          }
        }
      } catch (e) {
        synthetic = null;
        fail('fetch', e);
      }
      if (synthetic) return Promise.resolve(synthetic);
      return realFetch.apply(window, arguments);
    };
    step('fetchFilter', true, filterOn ? 'answering plugin:ads commands' : 'recording only');
  }

  var realWarn = console.warn;
  if (typeof realWarn === 'function') {
    console.warn = function (first) {
      try {
        if (typeof first === 'string' && first.indexOf(FALLBACK_WARNING) === 0 && !report.fallbackWarningSeen) {
          report.fallbackWarningSeen = true;
          step('ipcFallback', false, 'Tauri switched to postMessage; IPC filter inactive');
        }
      } catch (e) {
        fail('warn', e);
      }
      return realWarn.apply(console, arguments);
    };
    step('warnWatch', true);
  } else {
    step('warnWatch', false, 'console.warn missing');
  }

  var realMatchMedia = window.matchMedia;
  var isSidebarQuery = function (query) {
    var match = /^\s*\(\s*min-width\s*:\s*(\d+(?:\.\d+)?)px\s*\)\s*$/i.exec(String(query));
    return !!match && Number(match[1]) === SIDEBAR_BREAKPOINT_PX;
  };
  if (typeof realMatchMedia === 'function') {
    window.matchMedia = function (query) {
      var shim = false;
      try {
        shim = filterOn && isSidebarQuery(query);
        var seen = report.mediaQueries[String(query)] || (report.mediaQueries[String(query)] = { count: 0, shimmed: shim });
        seen.count++;
        if (shim && !report.steps.mediaShimHit) step('mediaShimHit', true, String(query));
      } catch (e) {
        shim = false;
        fail('matchMedia', e);
      }
      return realMatchMedia.call(window, shim ? 'not all' : query);
    };
    step('mediaShim', true, filterOn ? 'answering (min-width: ' + SIDEBAR_BREAKPOINT_PX + 'px) with not all' : 'recording only');
  } else {
    step('mediaShim', false, 'window.matchMedia missing');
  }

  var pinnedFalse = function () { return false; };
  var pinComputed = function (name, target) {
    var missing = [];
    if (!target || typeof target !== 'object') {
      missing.push('object');
    } else {
      if (typeof target.fn !== 'function') missing.push('fn');
      if (typeof target.flags !== 'number') missing.push('flags');
      if (!target.dep || typeof target.dep.trigger !== 'function') missing.push('dep.trigger');
    }
    if (missing.length) {
      step(name, false, 'missing ' + missing.join(','));
      return false;
    }
    if (target.fn === pinnedFalse) return true;
    var evaluated = (target.flags & FLAG_EVALUATED) !== 0;
    target.fn = pinnedFalse;
    if (evaluated) {
      target.flags = (target.flags | FLAG_DIRTY) & ~FLAG_EVALUATED;
      target.dep.trigger();
    }
    step(name, true, evaluated ? 'pinned after first read, re-triggered' : 'pinned before first read');
    return true;
  };

  var pageContextSeen = false;
  var onPageContext = function (context, via) {
    pageContextSeen = true;
    step('pageContext', true, via);
    if (MODE !== 'pin') return;
    if (!context || typeof context !== 'object') {
      step('pinShowAds', false, 'pageContext is not an object');
      step('pinAdConsentAvailable', false, 'pageContext is not an object');
      return;
    }
    pinComputed('pinShowAds', context.showAds);
    pinComputed('pinAdConsentAvailable', context.adConsentAvailable);
  };

  var rootComponent = function () {
    var container = document.querySelector('#app');
    var vnode = container && container._vnode;
    return vnode && vnode.component ? vnode.component : null;
  };
  var appObject = function () {
    var container = document.querySelector('#app');
    return container && container.__vue_app__ ? container.__vue_app__ : null;
  };

  var mounted = false;
  var afterMount = function (via) {
    if (mounted) return;
    mounted = true;
    report.mountedAt = performance.now();
    report.mountedVia = via;
    if (MODE === 'pin' && !pageContextSeen) {
      var root = rootComponent();
      var context = root && root.provides ? root.provides[PAGE_CONTEXT_KEY] : undefined;
      if (context) {
        step('postMountFallback', true, 'pinned from root provides after ' + via);
        onPageContext(context, 'post-mount');
      } else {
        step('postMountFallback', false, root ? 'pageContext not in root provides' : 'root component not reachable');
      }
    }
    setTimeout(ready, READY_DELAY_MS);
  };

  var onApp = function (app) {
    var missing = [];
    if (!app || typeof app !== 'object') missing.push('app');
    else {
      if (!app._context || !app._context.provides) missing.push('_context.provides');
      if (typeof app.mount !== 'function') missing.push('mount');
    }
    if (missing.length) {
      step('appCapture', false, 'missing ' + missing.join(','));
      return;
    }
    step('appCapture', true);
    var provides = app._context.provides;
    if (!Object.prototype.hasOwnProperty.call(provides, PAGE_CONTEXT_KEY)) {
      try {
        Object.defineProperty(provides, PAGE_CONTEXT_KEY, {
          configurable: true,
          enumerable: false,
          get: function () { return undefined; },
          set: function (value) {
            delete provides[PAGE_CONTEXT_KEY];
            Object.defineProperty(this, PAGE_CONTEXT_KEY, { value: value, writable: true, enumerable: true, configurable: true });
            try { onPageContext(value, 'provide setter'); } catch (e) { fail('pageContext', e); }
          }
        });
        step('provideSetter', true);
      } catch (e) {
        step('provideSetter', false, String(e));
      }
    }
    var realMount = app.mount;
    app.mount = function () {
      var result = realMount.apply(this, arguments);
      try { afterMount('app.mount'); } catch (e) { fail('afterMount', e); }
      return result;
    };
    step('mountWrap', true);
  };

  if (MODE === 'pin') {
    try {
      Object.defineProperty(Object.prototype, I18N_KEY, {
        configurable: true,
        enumerable: false,
        get: function () { return undefined; },
        set: function (value) {
          delete Object.prototype[I18N_KEY];
          Object.defineProperty(this, I18N_KEY, { value: value, writable: true, enumerable: true, configurable: true });
          try { onApp(this); } catch (e) { fail('onApp', e); }
        }
      });
      step('i18nSetter', true, 'armed');
    } catch (e) {
      step('i18nSetter', false, String(e));
    }
  }

  var styleElement = null;
  var ensureStyle = function () {
    if (styleElement || !styles.length) return;
    var parent = document.head || document.documentElement;
    if (!parent) return;
    styleElement = document.createElement('style');
    styleElement.setAttribute('data-modranth', 'ads-' + MODE);
    styleElement.textContent = styles.join('\n');
    parent.appendChild(styleElement);
    step('style', true, styles.length + ' rules');
  };

  var sidebarViewport = function () {
    var host = document.querySelector('.app-sidebar .app-sidebar-scrollable');
    if (!host) return null;
    return host.querySelector('[data-overlayscrollbars-viewport]') || host;
  };
  var bottomFadeNeeded = function (viewport) {
    var scrollHeight = viewport.scrollHeight;
    var clientHeight = viewport.clientHeight;
    return scrollHeight > clientHeight + 1 && viewport.scrollTop < scrollHeight - clientHeight - 1;
  };
  var observedViewport = null;
  var viewportObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(function () { scheduleFade(); }) : null;
  var fadeFrame = 0;
  var syncFade = function () {
    fadeFrame = 0;
    try {
      var fade = document.querySelector('.app-sidebar .sidebar-scroll-fade.bottom-0');
      var viewport = sidebarViewport();
      if (!fade || !viewport) return;
      if (viewport !== observedViewport && viewportObserver) {
        viewportObserver.disconnect();
        viewportObserver.observe(viewport);
        if (viewport.firstElementChild) viewportObserver.observe(viewport.firstElementChild);
        observedViewport = viewport;
      }
      var value = bottomFadeNeeded(viewport) ? '1' : '0';
      if (fade.getAttribute('data-modranth-fade') !== value) fade.setAttribute('data-modranth-fade', value);
      if (!report.steps.fadeSync) step('fadeSync', true);
    } catch (e) {
      fail('fadeSync', e);
    }
  };
  var scheduleFade = function () {
    if (MODE !== 'ipc-css' || fadeFrame) return;
    fadeFrame = requestAnimationFrame(syncFade);
  };
  if (MODE === 'ipc-css') {
    document.addEventListener('scroll', scheduleFade, { capture: true, passive: true });
    window.addEventListener('resize', scheduleFade, { passive: true });
  }

  var onMutations = function () {
    try {
      ensureStyle();
      if (!mounted && appObject()) afterMount('observer');
      scheduleFade();
    } catch (e) {
      fail('observer', e);
    }
  };
  ensureStyle();
  if (typeof MutationObserver === 'function') {
    new MutationObserver(onMutations).observe(document, { childList: true, subtree: true, characterData: true });
    step('observer', true);
  } else {
    step('observer', false, 'MutationObserver missing');
  }

  var visibility = function (element) {
    if (!element) return 'absent';
    return element.getClientRects().length ? 'visible' : 'hidden';
  };
  var pixels = function (value) {
    var number = parseFloat(value);
    return isNaN(number) ? null : number;
  };
  var near = function (actual, expected) {
    return actual !== null && expected !== null && Math.abs(actual - expected) < 1;
  };

  var snapshot = function () {
    var checks = {};
    var check = function (name, actual, expected, ok) {
      checks[name] = { actual: actual, expected: expected, ok: ok };
    };
    try {
      var rem = pixels(getComputedStyle(document.documentElement).fontSize) || 16;

      var slot = document.querySelector('.app-sidebar .ad-parent');
      check('adSlot', visibility(slot), 'absent or hidden', visibility(slot) !== 'visible');
      var upgrade = document.querySelector('.app-sidebar a[href="https://modrinth.plus?app"]');
      check('upgradeLink', visibility(upgrade), 'absent or hidden', visibility(upgrade) !== 'visible');

      var grid = document.querySelector('.app-contents') || document.querySelector('.app-grid-layout');
      var width = grid ? getComputedStyle(grid).getPropertyValue('--right-bar-width').trim() : null;
      check('sidebarWidthVar', width, NO_ADS_SIDEBAR_WIDTH, grid ? width === NO_ADS_SIDEBAR_WIDTH : null);
      var sidebar = document.querySelector('.app-sidebar');
      check('sidebarElementWidth', sidebar ? sidebar.getBoundingClientRect().width : null, 300,
        sidebar ? near(sidebar.getBoundingClientRect().width, 300) : null);

      var teleport = document.querySelector('#sidebar-teleport-target');
      var teleportPadding = teleport ? pixels(getComputedStyle(teleport).paddingBottom) : null;
      check('teleportPaddingBottom', teleportPadding, 0, teleport ? near(teleportPadding, 0) : null);

      var newsLink = document.querySelector('.sidebar-default-content > section a[href="https://modrinth.com/news"]');
      var news = newsLink ? newsLink.closest('.sidebar-default-content > section') : null;
      var newsPadding = news ? pixels(getComputedStyle(news).paddingBottom) : null;
      check('newsPaddingBottom', newsPadding, 0.5 * rem, news ? near(newsPadding, 0.5 * rem) : null);

      var fade = document.querySelector('.app-sidebar .sidebar-scroll-fade.bottom-0');
      var fadeHeight = fade ? pixels(getComputedStyle(fade).height) : null;
      check('bottomFadeHeight', fadeHeight, 2 * rem, fade ? near(fadeHeight, 2 * rem) : null);
      var viewport = sidebarViewport();
      var fadeOpacity = fade ? pixels(getComputedStyle(fade).opacity) : null;
      var expectedOpacity = viewport ? (bottomFadeNeeded(viewport) ? 1 : 0) : null;
      check('bottomFadeOpacity', fadeOpacity, expectedOpacity, fade && viewport ? fadeOpacity === expectedOpacity : null);

      var panel = null;
      var candidates = document.querySelectorAll('[role="dialog"] .overflow-y-auto.overscroll-contain');
      for (var i = 0; i < candidates.length; i++) {
        if ((candidates[i].getAttribute('style') || '').indexOf('max-height') >= 0) { panel = candidates[i]; break; }
      }
      var panelMax = panel ? pixels(getComputedStyle(panel).maxHeight) : null;
      var panelExpected = Math.min(32 * rem, Math.max(0, window.innerHeight - 8 * rem));
      checks.downloadPanelMaxHeight = {
        actual: panelMax,
        expected: panel ? panelExpected : null,
        inline: panel ? panel.getAttribute('style') : null,
        ok: panel ? near(panelMax, panelExpected) : null
      };

      var telemetry = document.querySelector('#enable-telemetry-label');
      var telemetrySection = telemetry ? telemetry.closest('section') : null;
      var consent = telemetrySection ? telemetrySection.previousElementSibling : null;
      if (consent && !(consent.matches('div.mt-6') && consent.querySelector(':scope > h2'))) consent = null;
      var heading = consent ? consent.querySelector(':scope > h2').textContent.trim() : null;
      var titleText = null;
      try {
        var app = appObject();
        var translate = app && app.config && app.config.globalProperties ? app.config.globalProperties.$t : null;
        if (typeof translate === 'function') titleText = translate('app.ads-consent.title');
      } catch (e) {
        titleText = null;
      }
      checks.consentSection = {
        actual: telemetry ? visibility(consent) : 'privacy settings not open',
        expected: 'absent or hidden',
        heading: heading,
        i18nTitle: titleText,
        headingMatchesI18n: heading !== null && titleText !== null ? heading === titleText : null,
        ok: telemetry ? visibility(consent) !== 'visible' : null
      };

      var initAds = report.adsPassedThrough['plugin:ads|init_ads_window'] || 0;
      check('initAdsReachedRust', initAds, 0, initAds === 0);
      check('ipcFilterActive', !report.fallbackWarningSeen && report.ipcSeen > 0, true, !report.fallbackWarningSeen && report.ipcSeen > 0);

      var root = rootComponent();
      var context = root && root.provides ? root.provides[PAGE_CONTEXT_KEY] : null;
      var observed = {};
      ['showAds', 'adConsentAvailable'].forEach(function (field) {
        var ref = context ? context[field] : null;
        observed[field] = ref && 'value' in ref ? ref.value : 'unreachable';
      });
      if (MODE === 'pin') {
        check('pageContextShowAds', observed.showAds, false, observed.showAds === false);
        check('pageContextAdConsentAvailable', observed.adConsentAvailable, false, observed.adConsentAvailable === false);
      }

      var clean = true;
      Object.keys(checks).forEach(function (name) {
        if (checks[name].ok === false) clean = false;
      });
      report.last = {
        at: performance.now(),
        mode: MODE,
        windowWidth: window.innerWidth,
        mountedAt: report.mountedAt,
        mountedVia: report.mountedVia,
        steps: report.steps,
        ipcSeen: report.ipcSeen,
        ipcAnswered: report.ipcAnswered,
        adsPassedThrough: report.adsPassedThrough,
        fallbackWarningSeen: report.fallbackWarningSeen,
        mediaQueries: report.mediaQueries,
        pageContext: observed,
        checks: checks,
        errors: report.errors,
        clean: clean
      };
    } catch (e) {
      fail('snapshot', e);
      report.last = { at: performance.now(), mode: MODE, checks: checks, errors: report.errors, clean: false };
    }
    return report.last;
  };
  report.snapshot = snapshot;

  var ready = function () {
    if (report.readyAt !== null) return;
    report.readyAt = performance.now();
    console.log('[modranth-ads]', JSON.stringify(snapshot()));
  };
  setTimeout(function () {
    if (!mounted) {
      step('mount', false, 'no mount seen within ' + NO_MOUNT_DELAY_MS + ' ms');
      ready();
    }
  }, NO_MOUNT_DELAY_MS);
}
