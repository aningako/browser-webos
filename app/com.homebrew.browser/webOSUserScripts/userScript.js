// Browser Plus (by aning) - a web browser for the LG TV with a built-in ad blocker, TV view and more.
// webOS injects this file into every page the app opens (and index.html loads it for the start screen).
// Parts: 1 settings (shared by all sites via a file on the TV)  2 ad blocker  3 popup/redirect guard
//        4 remote control (D-pad focus, colour keys, Back)  5 screens (start, address bar, menu, toast)
(function () {
  'use strict';
  if (window.__aningBrowser) return;
  window.__aningBrowser = true;

  var VERSION = '1.10.7';
  var TOP = window.top === window;
  var LOCAL = location.protocol === 'file:';
  var HOST = LOCAL ? '' : location.hostname.replace(/^www\./, '');

  /* ============================== 1. settings ============================== */
  // Each website has its own localStorage, so the real copy is a file on the TV written through the
  // Homebrew Channel (root). localStorage only caches it so a page starts with the last known values.
  var DIR = '/media/developer/aning-browser';
  var DEF = {
    t: 0, adblock: true, allow: [], hidden: {}, zoom: {}, blocked: 0, engine: 'google', lgImported: false, clip: '', skipAds: true, clickPlay: true, tabs: [], tabCur: 0, tabJump: '',
    tv: { on: false, src: 'ext://hdmi:1', size: 1, pos: 0, ch: '' },
    bm: [
      { u: 'https://www.google.com/', t: 'Google' },
      { u: 'https://www.youtube.com/', t: 'YouTube' },
      { u: 'https://www.facebook.com/', t: 'Facebook' },
      { u: 'https://en.wikipedia.org/', t: 'Wikipedia' },
      { u: 'https://www.reddit.com/', t: 'Reddit' },
      { u: 'https://x.com/', t: 'X' },
      { u: 'https://shopee.ph/', t: 'Shopee' },
      { u: 'https://www.lazada.com.ph/', t: 'Lazada' },
      { u: 'https://www.accuweather.com/', t: 'Weather' },
      { u: 'https://www.speedtest.net/', t: 'Speedtest' }
    ],
    hist: []
  };
  var S = clone(DEF);
  try { var c = JSON.parse(localStorage.getItem('aningBrowser') || 'null'); if (c && c.t) S = Object.assign(clone(DEF), c); } catch (e) {}
  var listeners = [];
  var ui = {};
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function b64(s) { return btoa(unescape(encodeURIComponent(s))); }

  function luna(uri, params, cb) {
    try {
      var b = new PalmServiceBridge();
      b.onservicecallback = function (r) { try { r = JSON.parse(r); } catch (e) { r = {}; } if (cb) cb(r); };
      b.call(uri, JSON.stringify(params || {}));
      return true;
    } catch (e) { if (cb) cb({}); return false; }
  }
  function sh(cmd, cb) { return luna('luna://org.webosbrew.hbchannel.service/exec', { command: cmd }, cb); }

  function fixTv() { S.tv = Object.assign(clone(DEF.tv), S.tv || {}); }
  fixTv();
  function cacheLocal() { try { localStorage.setItem('aningBrowser', JSON.stringify(S)); } catch (e) {} }
  var saveT = null;
  function save() {
    S.t = Date.now();
    cacheLocal();
    clearTimeout(saveT);
    saveT = setTimeout(writeFile, 700);
  }
  // Nothing may be written before the shared file has been read: a site visited for the first time starts
  // with default settings, and writing those would wipe the real bookmarks / history (bug in 1.0-1.4.2).
  var fileReady = false, pendingWrite = false, whenReady = [];
  function onFileReady(fn) { if (fileReady) fn(); else whenReady.push(fn); }
  function writeFile() {
    clearTimeout(saveT); saveT = null;
    if (!fileReady) { pendingWrite = true; return; }
    if (S.hist.length > 150) S.hist.length = 150;
    sh('mkdir -p ' + DIR + ' && echo ' + b64(JSON.stringify(S)) + ' | base64 -d > ' + DIR + '/state.tmp && mv ' + DIR + '/state.tmp ' + DIR + '/state.json');
  }
  function loadFile() {
    var ok = sh('cat ' + DIR + '/state.json 2>/dev/null', function (r) {
      var f; try { f = JSON.parse(r.stdoutString || 'null'); } catch (e) { f = null; }
      var first = !fileReady;
      if (f && f.t && (first || f.t > S.t)) {   // on the first read the file always wins
        var counted = S.blocked;               // keep counting while the file was loading
        S = Object.assign(clone(DEF), f);
        S.blocked = Math.max(S.blocked, counted);
        fixTv();
        cacheLocal();
        listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
      }
      if (first) {
        fileReady = true;
        var q = whenReady; whenReady = [];
        q.forEach(function (fn) { try { fn(); } catch (e) {} });
        if (pendingWrite) { pendingWrite = false; writeFile(); }
      }
    });
    if (!ok) { fileReady = true; }   // no TV services (desktop test): local copy only
  }
  // a page brought back with Back (from the browser's page cache) still has old values in memory
  function refresh() {
    try { var c = JSON.parse(localStorage.getItem('aningBrowser') || 'null'); if (c && c.t > S.t) { var n = S.blocked; S = Object.assign(clone(DEF), c); S.blocked = Math.max(S.blocked, n); } } catch (e) {}
    loadFile();
  }
  if (TOP) {
    loadFile();
    window.addEventListener('pageshow', function (e) { if (e.persisted) { refresh(); if (ui.visit) ui.visit(); } });
  }

  /* ============================== 2. ad blocker ============================== */
  var AD_DOMAINS = ['33across.com', 'adblade.com', 'adcash.com', 'adform.net', 'adition.com', 'adnxs.com', 'adroll.com',
    'ads.linkedin.com', 'ads.twitter.com', 'ads.yahoo.com', 'adsafeprotected.com', 'adservice.google.com', 'adskeeper.co.uk',
    'adskeeper.com', 'adsrvr.org', 'adsterra.com', 'advertising.com', 'amazon-adsystem.com', 'analytics.twitter.com',
    'bidswitch.net', 'bidvertiser.com', 'casalemedia.com', 'chitika.com', 'clickadu.com', 'content.ad', 'contextweb.com',
    'crazyegg.com', 'criteo.com', 'criteo.net', 'districtm.io', 'doubleclick.net', 'doubleverify.com', 'dtscout.com',
    'emxdgt.com', 'exoclick.com', 'exosrv.com', 'flashtalking.com', 'fullstory.com', 'googleadservices.com',
    'googlesyndication.com', 'googletagservices.com', 'gumgum.com', 'hilltopads.net', 'histats.com', 'hotjar.com',
    'iasds01.com', 'indexww.com', 'infolinks.com', 'innovid.com', 'juicyads.com', 'lijit.com', 'media.net', 'mgid.com',
    'moatads.com', 'mouseflow.com', 'nativo.com', 'onaudience.com', 'onclickads.net', 'openx.net', 'outbrain.com',
    'popads.net', 'popcash.net', 'propellerads.com', 'propellerclick.com', 'pubmatic.com', 'quantcount.com', 'quantserve.com',
    'reatasesetitoefa.com', 'revcontent.com', 'rubiconproject.com', 'scorecardresearch.com', 'serving-sys.com',
    'sharethrough.com', 'smartadserver.com', 'sonobi.com', 'sovrn.com', 'spotx.tv', 'spotxchange.com', 'springserve.com',
    'static.ads-twitter.com', 'taboola.com', 'teads.tv', 'trafficjunky.net', 'trafficstars.com', 'tremorhub.com',
    'triplelift.com', 'tynt.com', 'undertone.com', 'yieldlab.net', 'yieldmo.com', 'zedo.com', 'zergnet.com',
    // extra popunder / adult-site networks
    'pemsrv.com', 'trafficfactory.biz', 'tsyndicate.com', 'realsrv.com', 'a-ads.com', 'adtng.com', 'magsrv.com',
    'popmyads.com', 'clickaine.com', 'adspyglass.com', 'ad-maven.com', 'admaven.com', 'onclkds.com', 'galaksion.com',
    // pop-under chain seen on the TV 2026-12-02
    'u5s5.com', 'viiukuhe.com', 'ethnicexpressions.org', 'cardiaccrystaleternity.com', 'ay267.com',
    // 1.8.0: more pop-up / video-ad networks
    'adsco.re', 'clickadilla.com', 'cpmstar.com', 'vidoomy.com', 'aniview.com', 'connatix.com', 'primis.tech', 'playwire.com',
    'adthrive.com', 'ezoic.net', 'richaudience.com', 'improvedigital.com', 'smartyads.com', 'bidgear.com', 'admixer.net',
    'adnium.com', 'plugrush.com', 'ero-advertising.com', 'trafficforce.com', 'highperformanceformat.com',
    'profitabledisplaynetwork.com', 'monetag.com', 'mc.yandex.ru'];
  var AD_PATHS = ['/pagead/', '/adsbygoogle.js', '/ads.js?', '/prebid', '/gpt.js', '/adframe.', '/ad_banner', '/advert.',
    '/doubleclick/', 'lzcod=', '/popunder.gif', '/_xa/deep_click', '/_xa/deep_pixel', 'mVoluumId=', 'voluumtrk', '/redirect?zoneid=', '/floater?cs=', 'connect.facebook.net/en_US/fbevents.js', 'yifymedia.info/display', '/afu.php?zoneid=', '/rdl/e/mitb/',
    '/vast?', '/vast.php', 'vast.xml', '/vpaid'];   // video ad requests: the player then skips the ad
  var COSMETIC = 'ins.adsbygoogle,.adsbygoogle,[id^="google_ads_iframe"],[id^="div-gpt-ad"],[id^="google_ads_"],' +
    'iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],iframe[src*="amazon-adsystem.com"],iframe[id^="aswift_"],' +
    '.trc_rbox_container,.OUTBRAIN,[data-google-query-id],[data-ad-slot],[data-adunit],[data-ad-unit],.ad-slot,.ad-banner,' +
    '.ad-container,.advertisement,.sponsored-ad,amp-ad,amp-embed[type="taboola"],shreddit-ad-post,shreddit-comments-page-ad,shreddit-sidebar-ad,[data-promoted="true"],' +
    // TrafficJunky / ad-delivery frames (ad written straight into the frame, no address to block) + native promo tiles
    'iframe[data-spot-id],iframe[avm-id],iframe[data-avm-id],iframe[srcdoc*="Ad delivery system"],div:has(> iframe[data-spot-id]),' +
    '.js_promoItem,.js-nativeTjVideoGrid,li:has(> iframe[data-spot-id]){display:none!important}';

  function blockingOn() { return !LOCAL && S.adblock && S.allow.indexOf(HOST) < 0; }
  var pageBlocked = 0;
  function bump() {
    pageBlocked++; S.blocked++;
    try { document.documentElement.dataset.aningBlocked = pageBlocked; } catch (e) {}
    if (ui.shield) ui.shield();
  }
  var blockedList = [];   // what was blocked on this page (debug: window.__aningBlockedList)
  try { Object.defineProperty(window, '__aningBlockedList', { get: function () { return blockedList.slice(); } }); } catch (e) {}
  function isAd(url) {
    var r = isAd0(url);
    if (r && blockedList.length < 300) blockedList.push(String(url).slice(0, 200));
    return r;
  }
  function isAd0(url) {
    if (!url || !blockingOn()) return false;
    var u; try { u = new URL(url, location.href); } catch (e) { return false; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    var h = u.hostname;
    for (var i = 0; i < AD_DOMAINS.length; i++) {
      var d = AD_DOMAINS[i];
      if (h === d || h.slice(-d.length - 1) === '.' + d) return true;
    }
    var s = h + u.pathname + u.search;
    for (var j = 0; j < AD_PATHS.length; j++) if (s.indexOf(AD_PATHS[j]) >= 0) return true;
    return false;
  }

  // network calls made by scripts
  var realFetch = window.fetch;
  if (realFetch) window.fetch = function (input, init) {
    var url = input && input.url ? input.url : input;
    if (isAd(String(url))) { bump(); return Promise.reject(new TypeError('Failed to fetch')); }
    return realFetch.apply(this, arguments);
  };
  var xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url) { this.__ad = isAd(String(url)); return xo.apply(this, arguments); };
  XMLHttpRequest.prototype.send = function () {
    if (!this.__ad) return xs.apply(this, arguments);
    bump();
    var x = this;   // fail the request instead of leaving it hanging forever
    setTimeout(function () {
      try { Object.defineProperty(x, 'readyState', { value: 4 }); Object.defineProperty(x, 'status', { value: 0 }); } catch (e) {}
      ['readystatechange', 'error', 'loadend'].forEach(function (t) { try { x.dispatchEvent(new Event(t)); } catch (e) {} });
    }, 0);
  };
  if (navigator.sendBeacon) {
    var sb = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function (url) { if (isAd(String(url))) { bump(); return true; } return sb.apply(null, arguments); };
  }

  // <script>, <iframe>, <img> pointing at ad servers
  function guardSrc(proto) {
    var d = Object.getOwnPropertyDescriptor(proto, 'src');
    if (!d || !d.set) return;
    Object.defineProperty(proto, 'src', {
      configurable: true, enumerable: d.enumerable, get: d.get,
      set: function (v) { if (isAd(String(v))) { bump(); adFail(this); return; } d.set.call(this, v); }
    });
  }
  function adFail(el) { setTimeout(function () { try { el.dispatchEvent(new Event('error')); } catch (e) {} }, 0); }
  [HTMLScriptElement.prototype, HTMLIFrameElement.prototype, HTMLImageElement.prototype].forEach(guardSrc);
  var setAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (n, v) {
    if ((n === 'src' || n === 'SRC') && /^(SCRIPT|IFRAME|IMG)$/.test(this.tagName) && isAd(String(v))) { bump(); adFail(this); return; }
    return setAttr.apply(this, arguments);
  };

  // ad nodes that were in the HTML before this script ran, or slip in later
  function sweep(root) {
    if (!blockingOn() || !root.querySelectorAll) return;
    var list = root.querySelectorAll('script[src],iframe[src],img[src],a[href]');
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.tagName === 'A') {
        // links that go straight to an ad server: hide the link (and its small box)
        if (isAd(el.href) && !el.__adHidden) { el.__adHidden = true; el.style.setProperty('display', 'none', 'important'); bump(); }
      } else if (isAd(el.getAttribute('src'))) { el.remove(); bump(); }
    }
  }
  var cssEl = null;
  function applyCss() {
    if (!document.documentElement) return;
    if (!cssEl) { cssEl = document.createElement('style'); cssEl.id = 'aning-adblock-css'; }
    var user = (S.hidden[HOST] || []).join(',');
    cssEl.textContent = blockingOn() ? COSMETIC + (user ? user + '{display:none!important}' : '') : '';
    if (!cssEl.isConnected) (document.head || document.documentElement).appendChild(cssEl);
  }
  function startCleaner() {
    applyCss(); sweep(document);
    new MutationObserver(function (ms) {
      if (!blockingOn()) return;
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) {
        var n = ms[i].addedNodes[j];
        if (n.nodeType !== 1) continue;
        if (n === cssEl || n.id === 'aning-browser') continue;
        if (/^(SCRIPT|IFRAME|IMG)$/.test(n.tagName) && isAd(n.getAttribute('src'))) { n.remove(); bump(); continue; }
        if (n.firstElementChild) sweep(n);
      }
      if (!cssEl || !cssEl.isConnected) applyCss();
    }).observe(document.documentElement, { childList: true, subtree: true });
  }
  listeners.push(applyCss);

  /* ============================== 3. popup + redirect guard ============================== */
  var lastClick = { t: 0, href: null };
  function abs(u) { try { return new URL(u, location.href); } catch (e) { return null; } }
  function site(h) { return h.split('.').slice(-2).join('.'); }
  function sameSite(u) { return LOCAL || u.origin === location.origin || site(u.hostname) === site(location.hostname); }
  var OAUTH = /(^|\.)(accounts\.google\.com|facebook\.com|appleid\.apple\.com|login\.microsoftonline\.com|login\.live\.com)$/;

  function noteClick(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    lastClick = { t: Date.now(), href: a ? abs(a.getAttribute('href')) : null };
  }
  function isCatcher(el) {   // big invisible box laid over the page to steal the first click
    if (!el || el === document.body || el === document.documentElement || el.closest('#aning-browser')) return false;
    var r = el.getBoundingClientRect();
    if (r.width < innerWidth * 0.6 || r.height < innerHeight * 0.6) return false;
    var cs = getComputedStyle(el);
    var clear = cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent';
    var invisible = parseFloat(cs.opacity) < 0.1 || (clear && !el.textContent.trim() && !el.querySelector('img,video,canvas,iframe'));
    var link = el.tagName === 'A' ? abs(el.getAttribute('href')) : null;
    return invisible && (cs.position === 'fixed' || cs.position === 'absolute') && (!link || !sameSite(link));
  }
  function guardClick(e) {
    if (!blockingOn()) return;
    noteClick(e);
    var el = e.target && e.target.closest ? (e.target.closest('a') || e.target) : null;
    if (el && isCatcher(el)) {
      e.preventDefault(); e.stopImmediatePropagation();
      el.remove(); bump();
      var under = document.elementFromPoint(e.clientX, e.clientY);
      if (under && e.type === 'click') under.click();
    }
  }
  ['pointerdown', 'mousedown', 'click'].forEach(function (t) { window.addEventListener(t, guardClick, true); });

  var realOpen = window.open;
  // Looks like a popup that opened: ads that open a pop-under from their X only close themselves
  // when the popup "worked" (closed:true reads as "popup blocked" and the ad stays put).
  function fakeWin() {
    return { closed: false, opener: null, focus: function () {}, blur: function () {}, close: function () { this.closed = true; }, postMessage: function () {},
      document: { write: function () {}, close: function () {} }, location: { href: 'about:blank', assign: function () {}, replace: function () {} } };
  }
  // The TV app has one window: a link that opens a new tab is opened in this tab instead.
  window.open = function (url) {
    var u = url ? abs(url) : null;
    if (!u || u.protocol === 'javascript:' || u.href === 'about:blank') return fakeWin();
    var clicked = lastClick.href && Date.now() - lastClick.t < 1500 && lastClick.href.origin === u.origin && lastClick.href.pathname === u.pathname;
    if (blockingOn() && !sameSite(u) && !clicked) { bump(); return fakeWin(); }
    if (OAUTH.test(u.hostname)) { toast('Sign-in popups can\'t open on the TV - use the site\'s email/password login'); return fakeWin(); }
    go(u.href);
    return fakeWin();
  };
  try { Object.defineProperty(window, 'open', { configurable: false, writable: false, value: window.open }); } catch (e) {}
  // window.close() from a site must not close the whole app
  var realClose = window.close.bind(window);
  try { window.close = function () {}; } catch (e) {}

  function allowedLink(a) {
    var u = abs(a.getAttribute('href') || '');
    if (!u || u.protocol === 'javascript:' || sameSite(u)) return true;
    return lastClick.href && Date.now() - lastClick.t < 1500 && lastClick.href.href === u.href && a.isConnected;
  }
  var realAClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (blockingOn() && !allowedLink(this)) { bump(); return; }
    return realAClick.call(this);
  };
  window.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    if (blockingOn() && !e.isTrusted && !allowedLink(a)) { e.preventDefault(); e.stopImmediatePropagation(); bump(); return; }
    // target=_blank links: open here (there are no tabs) - but never an ad link laid over the page/player,
    // which in a normal browser would only open a background tab and here would replace the video.
    if (a.target && a.target !== '_self' && a.target !== '_top' && a.target !== '_parent' && !e.defaultPrevented) {
      var u = abs(a.getAttribute('href'));
      if (u && u.protocol !== 'javascript:') {
        e.preventDefault();
        if (blockingOn() && !sameSite(u) && (isAd(u.href) || overlayLink(a, e))) { bump(); navLog('blocked new-tab ad link', u.href); a.style.setProperty('display', 'none', 'important'); clickPlay(e.clientX, e.clientY); toast('Blocked an ad link (' + u.hostname + ')', 3000); return; }
        navLog('opened new-tab link here', u.href);
        go(u.href);
      }
    }
  }, false);

  // An ad link sitting on top of the video player or covering a big part of the page, or a link with
  // nothing visible in it: the user meant to click what is underneath.
  function overlayLink(a, e) {
    try {
      var r = a.getBoundingClientRect();
      if (r.width * r.height > innerWidth * innerHeight * 0.25) return true;
      if (!a.innerText.trim() && !a.querySelector('img,svg,picture')) return true;
      var under = document.elementsFromPoint(e.clientX, e.clientY);
      for (var i = 0; i < under.length; i++) if (under[i].tagName === 'VIDEO' || /player/i.test(under[i].className || '')) return !a.closest('[class*=player] [class*=title]');
    } catch (x) {}
    return false;
  }
  // last navigations on this site (debug: read localStorage aningNavLog through the inspector)
  function navLog(what, url) {
    try { var l = JSON.parse(localStorage.getItem('aningNavLog') || '[]'); l.push([new Date().toTimeString().slice(0, 8), what, String(url).slice(0, 160)]); localStorage.setItem('aningNavLog', JSON.stringify(l.slice(-30))); } catch (x) {}
  }

  // the page sending this tab to an ad site by itself ("everything I click is an ad")
  var downHref = null, downT = 0, blockedDest = null, blockedT = 0, lastPointer = null;
  window.addEventListener('pointerdown', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    downHref = a ? abs(a.getAttribute('href')) : null; downT = Date.now();
    lastPointer = { clientX: e.clientX, clientY: e.clientY };
  }, true);
  var allowNav = false;
  if (TOP && !LOCAL && window.navigation) {
    navigation.addEventListener('navigate', function (e) {
      if (allowNav || !blockingOn() || !e.cancelable || e.hashChange || e.downloadRequest) return;
      if (e.navigationType === 'traverse' || e.navigationType === 'reload') return;   // Back / Forward / reload
      var dest = abs(e.destination.url);
      if (!dest || dest.protocol === 'javascript:' || sameSite(dest)) return;
      if (isAd(dest.href)) { e.preventDefault(); bump(); navLog('blocked ad navigation', dest.href); return; }
      var recent = Date.now() - downT < 2000;
      if (e.userInitiated && recent && downHref && downHref.href === dest.href) {   // real click on a real link
        var da = e.sourceElement && e.sourceElement.closest ? e.sourceElement.closest('a[href]') : null;
        if (da && lastPointer && overlayLink(da, lastPointer)) { e.preventDefault(); bump(); da.style.setProperty('display', 'none', 'important'); navLog('blocked overlay ad link', dest.href); toast('Blocked an ad link (' + dest.hostname + ')', 3000); return; }
        navLog('allowed click', dest.href); return;
      }
      if (keyNavT && Date.now() - keyNavT < 2000) return;                                 // OK on a link (our D-pad focus)
      if (e.userInitiated && !recent) return;                                              // keyboard / typed
      if (e.formData) return;
      e.preventDefault(); bump(); navLog('blocked redirect', dest.href);
      blockedDest = dest.href; blockedT = Date.now();
      toast('Blocked a redirect to ' + dest.hostname + '  (YELLOW menu > Go to the blocked redirect)', 6000);
    });
  }
  function go(url) { allowNav = true; location.href = url; }

  /* ============================== 3b. video helpers ============================== */
  // Work on every site: press "Skip Ad" buttons, put back a player video that got lost behind a blocked ad,
  // and start a video when you click / press OK on it and the site's player does nothing.
  var SKIP_SEL = '.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button,.videoAdUiSkipButton,.ima-skip-button,' +
    '.mgp_adRollSkipButton.mgp_skippable,.vjs-ad-skip,.jw-skip.jw-skippable,.fp-ad-skip,' +
    '[class*="skip-ad"],[class*="skipAd"],[class*="SkipAd"],[class*="ad-skip"],[class*="adSkip"],[class*="AdSkip"],[id*="skip-ad"],[id*="skipAd"],[id*="skip_ad"]';
  var SKIP_TXT = /^\s*(skip|skip\s+ads?|skip\s+this\s+ad|laktawan(\s+ang\s+ad)?)\s*[>»›▶⏭]*\s*$/i;
  var COUNTDOWN = /\bin\s*\d|\d+\s*s(ec)?\b|^\s*\d+\s*$/i;
  var AD_MEDIA = /pre_videos|preroll|\/vast|vpaid|creatives|trafficjunky|adtng\.com|doubleclick|googlesyndication/i;
  function shown(e) {
    if (!e.isConnected || e.disabled || e.getAttribute('aria-disabled') === 'true') return false;
    var r = e.getBoundingClientRect(); if (r.width < 8 || r.height < 8) return false;
    var cs = getComputedStyle(e);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05 && cs.pointerEvents !== 'none';
  }
  function press(e) {   // players often ignore el.click(): send the whole pointer sequence
    var r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) {
      try { e.dispatchEvent(t.charAt(0) === 'p' ? new PointerEvent(t, Object.assign({ pointerType: 'mouse', isPrimary: true }, o)) : new MouseEvent(t, o)); } catch (x) {}
    });
  }
  function nearVideo(e) {
    var r = e.getBoundingClientRect(), vs = document.getElementsByTagName('video');
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i].getBoundingClientRect();
      if (v.width > 150 && r.left < v.right + 40 && r.right > v.left - 40 && r.top < v.bottom + 40 && r.bottom > v.top - 40) return true;
    }
    return false;
  }
  var skipLast = new WeakMap(), skipToastT = 0;
  function skipAds() {
    if (!S.skipAds || !blockingOn() || document.hidden || !document.getElementsByTagName('video').length) return;
    var found = [];
    Array.prototype.forEach.call(document.querySelectorAll(SKIP_SEL), function (e) { found.push([e, true]); });
    Array.prototype.forEach.call(document.querySelectorAll('button,[role=button],[class*=skip],[class*=Skip],[id*=skip]'), function (e) {
      var t = (e.innerText || e.getAttribute('aria-label') || '').trim();
      if (t.length < 30 && SKIP_TXT.test(t)) found.push([e, false]);
    });
    found.forEach(function (f) {
      var e = f[0], t = (e.innerText || '').trim();
      if (!shown(e) || (t && COUNTDOWN.test(t) && !SKIP_TXT.test(t))) return;
      if (!f[1] && !nearVideo(e)) return;                       // a plain "Skip" button far from any video is not an ad
      if (Date.now() - (skipLast.get(e) || 0) < 2000) return;
      skipLast.set(e, Date.now());
      press(e);
      navLog('pressed skip ad', location.href);
      if (TOP && Date.now() - skipToastT > 10000) { skipToastT = Date.now(); if (typeof toast === 'function') try { toast('Skipped an ad', 2000); } catch (x) {} }
    });
  }

  // Some players take their video out of the page to show an ad first. When the ad is blocked the
  // swap is never undone: the real video plays on outside the page (sound, black box). Put it back.
  var knownVids = [];
  function noteVideo(v) { if (knownVids.indexOf(v) < 0) { knownVids.push(v); if (knownVids.length > 40) knownVids.shift(); } }
  var realCreate = Document.prototype.createElement;
  Document.prototype.createElement = function (tag) {
    var e = realCreate.apply(this, arguments);
    if (typeof tag === 'string' && tag.toLowerCase() === 'video') noteVideo(e);
    return e;
  };
  function isAdMedia(v) { var s = v.currentSrc || v.src || ''; return AD_MEDIA.test(s) || isAd0(s); }
  function restoreLostVideo() {
    if (!blockingOn() || document.hidden) return;
    Array.prototype.forEach.call(document.getElementsByTagName('video'), noteVideo);
    knownVids.forEach(function (v) {
      var lost = !v.isConnected && !v.paused && !v.ended && v.readyState > 1 && !isAdMedia(v);
      if (!lost) { v.__lostSeen = 0; return; }
      if (!v.__lostSeen) { v.__lostSeen = Date.now(); return; }       // give the player 2 s to put it back itself
      if (Date.now() - v.__lostSeen < 2000) return;
      var vs = document.getElementsByTagName('video');
      for (var i = 0; i < vs.length; i++) if (!vs[i].paused && vs[i].readyState > 1 && vs[i].getBoundingClientRect().width > 100) return;   // something is showing
      var holder = null, best = 0;
      for (var j = 0; j < vs.length; j++) {
        var h = vs[j];
        if (h.readyState > 0 || h.currentSrc) continue;          // only an empty stand-in
        var box = h.parentElement, r = box ? box.getBoundingClientRect() : null;
        if (r && r.width * r.height > best) { best = r.width * r.height; holder = h; }
      }
      if (!holder || best < 200 * 120) return;
      holder.replaceWith(v);
      v.style.setProperty('display', 'block', 'important');
      v.style.setProperty('visibility', 'visible', 'important');
      v.style.width = '100%'; v.style.height = '100%';
      v.__lostSeen = 0;
      navLog('put the player video back (ad was blocked) at ' + Math.round(v.currentTime) + 's', location.href);
    });
  }

  // Click / OK on a video that stays paused: start it (or press the player's own big play button)
  var PLAY_SEL = '.vjs-big-play-button,.jw-display-icon-display,.plyr__control--overlaid,.mgp_playIcon,.ytp-large-play-button,' +
    '[class*="big-play"],[class*="bigPlay"],[class*="play-button"],[class*="playButton"],[aria-label="Play"],button[title="Play"]';
  function videoAt(x, y) {
    var els = document.elementsFromPoint(x, y);
    for (var i = 0; i < els.length; i++) if (els[i].tagName === 'VIDEO') return els[i];
    var vs = document.getElementsByTagName('video');   // the player's control layers sit on top of it
    for (var j = 0; j < vs.length; j++) { var r = vs[j].getBoundingClientRect(); if (r.width > 300 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return vs[j]; }
    return null;
  }
  var downVid = null, downPaused = false;
  function clickPlay(x, y) {
    if (!S.clickPlay) return;
    var v = videoAt(x, y);
    if (!v || v.getBoundingClientRect().width < Math.min(300, innerWidth * 0.25) || isAdMedia(v)) return;
    var wasPaused = v === downVid ? downPaused : v.paused;
    if (!wasPaused || v.ended) return;                      // it was playing: this click is your pause
    setTimeout(function () {
      if (!v.isConnected || !v.paused || v.ended) return;   // the site's player handled it
      if (v.readyState === 0 && !v.currentSrc) {            // not loaded yet: use the player's own play button
        var box = v.closest('[class*=player],[id*=player],[class*=Player],[class*=video]') || v.parentElement;
        var b = box && Array.prototype.filter.call(box.querySelectorAll(PLAY_SEL), shown)[0];
        if (b) { press(b); return; }
      }
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      navLog('started video on click', location.href);
    }, 600);
  }
  window.addEventListener('pointerdown', function (e) {
    if (!e.isTrusted) return;
    downVid = videoAt(e.clientX, e.clientY); downPaused = downVid ? downVid.paused : false;
  }, true);
  window.addEventListener('click', function (e) {
    if (!e.isTrusted || (e.target && e.target.closest && e.target.closest('#aning-browser'))) return;
    clickPlay(e.clientX, e.clientY);
  }, true);

  // ---- close buttons that do nothing: you click an ad's X and it stays, because its click handler wanted
  // a popup / redirect we blocked, or was never wired up. If it is still there shortly after, hide its box.
  var CLOSE_TXT = /^\s*(×|✕|✖|✗|╳|x|close|close ad|close ads|dismiss|isara)\s*$/i;
  var CLOSE_ATTR = /close|dismiss|(^|[\s_-])x-?(btn|button)|(btn|button)-x([\s_-]|$)/i;
  function closeBtnOf(el) {
    for (var i = 0; el && el.nodeType === 1 && i < 4 && el !== document.body && el !== document.documentElement; i++, el = el.parentElement) {
      var r = el.getBoundingClientRect();
      if (r.width > 110 || r.height > 110) return null;
      var lab = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '') + ' ' + (el.getAttribute('alt') || '');
      if (CLOSE_TXT.test(el.textContent || '') || /\b(close|dismiss|isara)\b/i.test(lab) || CLOSE_ATTR.test((el.getAttribute('class') || '') + ' ' + (el.id || ''))) return el;
    }
    return null;
  }
  function bigMainVideo(box) {   // never hide the site's own player
    var vs = box.getElementsByTagName('video');
    for (var i = 0; i < vs.length; i++) if (vs[i].getBoundingClientRect().width > innerWidth * 0.5 && !isAdMedia(vs[i])) return true;
    return false;
  }
  function floatBox(el) {   // the floating thing the button belongs to: fixed/sticky, or an absolute layer on top
    var abs0 = null;
    for (var p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      var cs = getComputedStyle(p);
      if (cs.position === 'fixed' || cs.position === 'sticky') return p;
      if (!abs0 && cs.position === 'absolute' && (parseInt(cs.zIndex, 10) || 0) >= 10) abs0 = p;
    }
    return abs0;
  }
  function hideBox(box, why) {
    if (!box || box.closest('#aning-browser') || box === document.body || bigMainVideo(box)) return false;
    box.style.setProperty('display', 'none', 'important');
    navLog('closed ad box (' + why + ')', location.href);
    // a dimmed backdrop left behind, and the page scroll the ad locked
    setTimeout(function () {
      var top = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
      for (var p = top; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
        var cs = getComputedStyle(p), r = p.getBoundingClientRect();
        if (cs.position === 'fixed' && r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9 && !p.innerText.trim() && !p.querySelector('video,iframe,img,canvas') && !p.closest('#aning-browser')) {
          p.style.setProperty('display', 'none', 'important'); break;
        }
      }
      [document.documentElement, document.body].forEach(function (e) { if (e && getComputedStyle(e).overflowY === 'hidden') e.style.setProperty('overflow', 'auto', 'important'); });
    }, 50);
    if (TOP) toast('Closed it', 1500);
    return true;
  }
  window.addEventListener('click', function (e) {
    if (!e.isTrusted || !blockingOn() || !e.target || !e.target.closest || e.target.closest('#aning-browser')) return;
    var x = e.clientX, y = e.clientY, btn = null, how = 'X did nothing';
    // what was clicked, plus what is under it (a see-through layer can sit on top of the X)
    var stack = [e.target].concat(Array.prototype.slice.call(document.elementsFromPoint(x, y), 0, 8));
    for (var i = 0; i < stack.length && !btn; i++) btn = closeBtnOf(stack[i]);
    if (!btn) for (var j = 0; j < stack.length && !btn; j++) if (cornerX(stack[j], x, y)) { btn = stack[j]; how = 'corner X'; }
    if (!btn) return;
    var box0 = floatBox(btn), before = snap(btn, box0);
    setTimeout(function () {
      if (!btn.isConnected || !shown(btn)) return;   // the site closed it itself
      if (snap(btn, box0) !== before) return;        // the site reacted (menu toggle, etc.): leave it alone
      var box = floatBox(btn);
      if (box && hideBox(box, how)) return;
      if (!TOP && !box) try { window.parent.postMessage({ aningCloseFrame: 1 }, '*'); } catch (x) {}   // the whole ad is this frame
    }, 700);
  }, true);
  // countdown numbers and a box sliding in don't count as "the site reacted"
  function snap(btn, box) {
    var b = box && box.getBoundingClientRect();
    return btn.outerHTML.replace(/\d+/g, '#').replace(/style="[^"]*"/g, '') + '|' + (b ? Math.round(b.width) + 'x' + Math.round(b.height) : '');
  }
  // a small thing in the top-right corner of a floating box (an X drawn as a picture/icon with no label),
  // or of a small ad frame's page
  function cornerX(el, x, y) {
    if (!el || el.nodeType !== 1 || el === document.body || el === document.documentElement || el.closest('#aning-browser')) return false;
    var r = el.getBoundingClientRect();
    if (r.width > 64 || r.height > 64 || r.width < 6 || r.height < 6) return false;
    if (el.closest('a[href]') && sameSite(abs(el.closest('a[href]').getAttribute('href')) || location)) return false;   // a real link of the site
    var box = floatBox(el), b;
    if (box) {
      b = box.getBoundingClientRect();
      if (b.top <= 5 && b.width >= innerWidth * 0.9 && b.height < innerHeight * 0.25) return false;   // the site's own top bar
    } else if (!TOP && innerWidth <= 970 && innerHeight <= 600) b = { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight };
    else return false;
    if (b.width < 80 || b.height < 40) return false;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2, pad = 30;
    return cx >= b.right - Math.max(70, b.width * 0.2) && cx <= b.right + pad && cy >= b.top - pad && cy <= b.top + Math.max(60, b.height * 0.3);
  }
  window.addEventListener('message', function (e) {   // a child frame's X: hide that frame (or the floating box it sits in)
    if (!e.data || e.data.aningCloseFrame !== 1 || !e.source) return;
    var fs = document.querySelectorAll('iframe,frame');
    for (var i = 0; i < fs.length; i++) if (fs[i].contentWindow === e.source) {
      var f = fs[i], r = f.getBoundingClientRect();
      if (r.width > innerWidth * 0.5 && r.height > innerHeight * 0.5 && !floatBox(f)) return;   // a big embedded player frame, not an ad
      hideBox(floatBox(f) || f, 'X in ad frame');
      return;
    }
  });

  function startVideoHelpers() {
    setInterval(function () { skipAds(); restoreLostVideo(); }, 800);
  }

  // panic inside player frames: 0 here asks the top page; the top page tells us to hide / restore our videos
  var framePanic = [];
  window.addEventListener('message', function (e) {
    if (!e.data || typeof e.data.aningPanicSet !== 'boolean') return;
    var vs = document.getElementsByTagName('video'), i;
    if (e.data.aningPanicSet) {
      framePanic = [];
      for (i = 0; i < vs.length; i++) { var v = vs[i]; framePanic.push({ v: v, play: !v.paused, mute: v.muted }); try { v.pause(); v.muted = true; v.style.setProperty('visibility', 'hidden', 'important'); } catch (x) {} }
    } else {
      framePanic.forEach(function (r) { try { r.v.style.removeProperty('visibility'); r.v.muted = r.mute; if (r.play) { var p = r.v.play(); if (p && p.catch) p.catch(function () {}); } } catch (x) {} });
      framePanic = [];
    }
  });
  if (!TOP) ['keydown', 'keyup'].forEach(function (t) {
    window.addEventListener(t, function (e) {
      if (e.keyCode !== 48) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (t === 'keydown' && !e.repeat) try { window.top.postMessage({ aningPanicKey: 1 }, '*'); } catch (x) {}
    }, true);
  });

  /* ============================== 4 + 5. screens and remote control ============================== */
  var keyNavT = 0;
  if (!TOP) { onReady(startCleaner); onReady(startVideoHelpers); return; }   // frames only get the ad blocker + video helpers

  function onReady(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn); else fn(); }

  var host, root, layer = null, cur = null, startBase = LOCAL;
  var startSig = '';
  var CSS_UI = [
    ':host{all:initial}',
    '#bar,#menu,#start,#chip{pointer-events:auto}',
    '#chip{position:fixed;display:none;gap:6px;z-index:7;background:#161b22;border:1px solid #58a6ff;border-radius:10px;padding:5px}',
    '#chip button{background:#21262d;color:#e6edf3;border:0;border-radius:7px;font-size:18px;padding:7px 16px}',
    '#chip button:hover,#chip button.on{background:#1f6feb}',
    '*{box-sizing:border-box;font-family:"LG Smart UI","Segoe UI",Roboto,Arial,sans-serif}',
    '.f:focus,.f.on{outline:3px solid #58a6ff;outline-offset:2px}',
    '#toast{position:fixed;left:50%;bottom:36px;transform:translateX(-50%);background:#161b22;color:#e6edf3;padding:12px 20px;border-radius:12px;font-size:20px;border:1px solid #30363d;max-width:1100px;display:none;z-index:6}',
    '#bar{position:fixed;left:0;right:0;top:0;height:64px;background:#0d1117f2;border-bottom:1px solid #30363d;display:flex;align-items:center;gap:8px;padding:0 12px;z-index:2}',
    '#bar button{background:#21262d;color:#e6edf3;border:0;border-radius:10px;height:44px;min-width:48px;font-size:22px;padding:0 12px}',
    '#bar input{flex:1;height:44px;border-radius:22px;border:1px solid #30363d;background:#010409;color:#e6edf3;font-size:20px;padding:0 18px}',
    '#bar button{display:inline-flex;align-items:center;justify-content:center;gap:7px;flex:none}',
    '#bar svg{width:24px;height:24px;display:block;flex:none;pointer-events:none}',
    '#bar .sh{font-size:16px;white-space:nowrap}',
    '#bar ~ #tv{top:88px}',
    '#start{position:fixed;inset:0;background:#0d1117;color:#e6edf3;overflow:auto;padding:56px 90px;z-index:1}',
    '#start h1{margin:0 0 6px;font-size:40px;font-weight:600;letter-spacing:.5px}',
    '#start h1 b{color:#58a6ff}',
    '#start .sub{color:#8b949e;font-size:18px;margin-bottom:26px}',
    '#start input{width:100%;height:60px;border-radius:30px;border:1px solid #30363d;background:#010409;color:#e6edf3;font-size:24px;padding:0 28px}',
    '#start h2{font-size:20px;color:#8b949e;font-weight:500;margin:30px 0 12px}',
    '.tiles{display:grid;grid-template-columns:repeat(6,1fr);gap:14px}',
    '.tile{background:#161b22;border:1px solid #30363d;border-radius:14px;height:112px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#e6edf3;font-size:17px;padding:6px;text-align:center;overflow:hidden}',
    '.tile .ic{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700;color:#fff;background-size:cover}',
    '.row{display:block;width:100%;text-align:left;background:#161b22;border:1px solid #30363d;border-radius:10px;color:#e6edf3;font-size:18px;padding:10px 16px;margin-bottom:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.row small{color:#8b949e;margin-left:10px}',
    '.keys{margin-top:30px;color:#8b949e;font-size:16px;display:flex;gap:22px;flex-wrap:wrap}',
    '.k{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:6px;vertical-align:-1px}',
    '#menu{position:fixed;right:0;top:0;bottom:0;width:460px;background:#0d1117f7;border-left:1px solid #30363d;color:#e6edf3;padding:28px 22px;overflow:auto;z-index:2}',
    '#menu h3{margin:0 0 4px;font-size:26px}',
    '#menu .sub{color:#8b949e;font-size:16px;margin-bottom:18px;word-break:break-all;white-space:pre-line}',
    '#menu .row{font-size:19px}',
    '#menu .row b{float:right;color:#58a6ff}',
    '#tv{position:fixed;background:transparent;outline:3px solid #30363d;z-index:5}',
    '#tv video{width:100%;height:100%;display:block;object-fit:contain}',
    '#tv span{position:absolute;left:8px;top:6px;color:#fff;font-size:14px;text-shadow:0 1px 3px #000;opacity:.85}',
    '#help{position:fixed;right:0;top:0;bottom:0;width:760px;background:#0d1117f7;border-left:1px solid #30363d;color:#e6edf3;padding:28px 34px;overflow:auto;z-index:2;font-size:18px;line-height:1.5;pointer-events:auto}',
    '#help h3{margin:0 0 2px;font-size:28px}#help h3 b{color:#58a6ff}#help h4{margin:22px 0 6px;font-size:20px;color:#58a6ff}',
    '#help p{margin:6px 0;color:#c9d1d9}#help ul{margin:4px 0 4px 22px;padding:0;color:#c9d1d9}#help li{margin:3px 0}',
    '#help .ver{color:#8b949e;font-size:15px}#help kbd{display:inline-block;min-width:64px;padding:1px 8px;border-radius:5px;font:600 14px sans-serif;color:#fff;text-align:center;margin-right:8px}',
    '#pick{position:fixed;left:0;right:0;top:0;padding:12px;background:#b62324;color:#fff;font-size:20px;text-align:center;z-index:4}'
  ].join('');

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) { if (k === 'text') e.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') e[k] = attrs[k]; else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function mount() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.id = 'aning-browser';
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
    root = host.attachShadow({ mode: 'open' });
    root.appendChild(el('style', { text: CSS_UI }));
    root.appendChild(el('div', { id: 'toast' }));
    document.documentElement.appendChild(host);
  }
  function setLayer(node) {
    if (typeof hideChip === 'function') hideChip();
    if (layer) layer.remove();
    layer = node;
    // the overlay host never takes clicks itself: only the bar / menu / start screen do (CSS below),
    // so the web page underneath stays clickable with the pointer
    if (node) root.appendChild(node);
    cur = null;
  }
  var toastT;
  function toast(msg, ms) {
    if (!root) return;
    var t = root.getElementById('toast');
    t.textContent = msg; t.style.display = 'block';
    clearTimeout(toastT); toastT = setTimeout(function () { t.style.display = 'none'; }, ms || 3000);
  }

  // ---------- URL / search ----------
  var ENGINES = { google: 'https://www.google.com/search?q=', duckduckgo: 'https://duckduckgo.com/?q=', bing: 'https://www.bing.com/search?q=' };
  function toUrl(q) {
    q = (q || '').trim();
    if (!q) return null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(q)) return q;
    if (/^[^\s]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(q) || /^localhost(:\d+)?/.test(q) || /^\d+\.\d+\.\d+\.\d+/.test(q)) return 'https://' + q;
    return (ENGINES[S.engine] || ENGINES.google) + encodeURIComponent(q);
  }
  function openUrl(url) { if (url) { setLayer(null); toast('Opening ' + url.replace(/^https?:\/\//, '').slice(0, 60) + '...', 8000); go(url); } }

  // ---------- start screen ----------
  var COLORS = ['#e5534b', '#57ab5a', '#c69026', '#539bf5', '#b083f0', '#e0823d', '#39c5cf', '#f778ba'];
  function iconFor(b, i) {
    var u = abs(b.u);
    var ic = el('div', { class: 'ic', text: (b.t || '?').charAt(0).toUpperCase() });
    ic.style.background = COLORS[i % COLORS.length];
    if (u) {
      var img = new Image();
      img.onload = function () { if (img.naturalWidth > 16) { ic.textContent = ''; ic.style.background = '#fff url("' + img.src + '") center/70% no-repeat'; } };
      setTimeout(function () { img.src = 'https://www.google.com/s2/favicons?sz=64&domain=' + u.hostname; }, 600);   // draw the screen first
    }
    return ic;
  }
  function showStart(exitOnBack) {
    mount();
    var box = el('input', { class: 'f', type: 'text', placeholder: 'Search ' + S.engine.replace(/^./, function (c) { return c.toUpperCase(); }) + ' or type a website', spellcheck: 'false' });
    box.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); openUrl(toUrl(box.value)); } });
    var tiles = el('div', { class: 'tiles' }, S.bm.map(function (b, i) {
      return el('button', { class: 'tile f', onclick: function () { openUrl(b.u); } }, [iconFor(b, i), el('div', { text: b.t })]);
    }));
    var recent = S.hist.slice(0, 6).map(function (h) {
      return el('button', { class: 'row f', onclick: function () { openUrl(h.u); } }, [document.createTextNode(h.t || h.u), el('small', { text: (abs(h.u) || {}).hostname || '' })]);
    });
    var keys = el('div', { class: 'keys' }, [
      key('#e5534b', 'RED  start screen'), key('#57ab5a', 'GREEN  address bar'), key('#c69026', 'YELLOW  menu / settings / help'), key('#539bf5', 'BLUE  TV view on / off'),
      el('span', { text: 'Ad blocker: ' + (S.adblock ? 'ON' : 'OFF') + '  -  ' + S.blocked.toLocaleString() + ' ads & trackers blocked' })]);
    var page = el('div', { id: 'start' }, [
      el('h1', {}, [document.createTextNode('Browser '), el('b', { text: 'Plus' })]),
      el('div', { class: 'sub', text: LOCAL ? 'by aning  -  ad blocker, TV view, copy & paste  -  YELLOW menu > Help for everything it can do' : 'You are on ' + HOST + ' - press Back to return to it' }),
      box, el('h2', { text: 'Bookmarks' }), tiles,
      recent.length ? el('h2', { text: 'Recently visited' }) : null
    ].concat(recent).concat([keys]));
    setLayer(page);
    page.__exit = exitOnBack === true;
    try { startSig = JSON.stringify([S.bm, S.hist.slice(0, 6), S.adblock]); } catch (e) {}
    focusOn(S.bm.length ? tiles.firstChild : box);
  }
  function key(c, t) { var k = el('span', { class: 'k' }); k.style.background = c; return el('span', {}, [k, document.createTextNode(t)]); }

  // ---------- address bar ----------
  // Drawn icons, not text symbols: the TV font has no reload / menu symbol (they showed as an empty box).
  var ICONS = {
    back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', reload: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.4M20 4v5.4h-5.4',
    home: 'M3.5 11.5L12 4l8.5 7.5M6 9.5V20h4.5v-5.5h3V20H18V9.5', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
    shield: 'M12 3l7.5 2.8v5.4c0 4.6-3.1 8-7.5 9.8-4.4-1.8-7.5-5.2-7.5-9.8V5.8z', menu: 'M4 6.5h16M4 12h16M4 17.5h16'
  };
  function icon(name, color, filled) {
    var NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    var a = { d: ICONS[name], fill: filled ? color : 'none', stroke: color || '#e6edf3', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
    v.setAttribute('viewBox', '0 0 24 24');
    for (var k in a) p.setAttribute(k, a[k]);
    v.appendChild(p);
    return v;
  }
  function showBar(noType) {
    mount();
    var input = el('input', { class: 'f', type: 'text', spellcheck: 'false' });
    input.value = LOCAL ? '' : location.href;
    input.addEventListener('keydown', function (e) { if (e.keyCode === 13) { e.preventDefault(); openUrl(toUrl(input.value)); } });
    function btn(ic, label, fn) { return el('button', { class: 'f', onclick: fn, 'aria-label': label }, [ic]); }
    var bar = el('div', { id: 'bar' }, [
      btn(icon('back'), 'Back', function () { setLayer(null); history.back(); }),
      btn(icon('fwd'), 'Forward', function () { setLayer(null); history.forward(); }),
      btn(icon('reload'), 'Reload', function () { setLayer(null); location.reload(); }),
      btn(icon('home'), 'Start screen', function () { showStart(); }),
      input,
      btn(isBookmarked() ? icon('star', '#e3b341', true) : icon('star'), 'Bookmark', function () { toggleBookmark(); showBar(true); }),
      el('button', { class: 'f sh', onclick: showMenu, 'aria-label': 'Ad blocker' }, [icon('shield', '#57d364'), el('span', { text: '' + (blockingOn() ? pageBlocked : 'off') })]),
      btn(icon('menu'), 'Menu', showMenu)
    ]);
    setLayer(bar);
    focusOn(input);
    if (!noType) input.focus();   // opened with the pointer: no keyboard until you click the box
    input.addEventListener('focus', updateChip);
    input.addEventListener('select', updateChip);
    updateChip();
    try { input.select(); } catch (e) {}
  }
  ui.shield = function () {
    if (!layer || layer.id !== 'bar') return;
    var b = layer.querySelector('.sh span'); if (b) b.textContent = blockingOn() ? pageBlocked : 'off';
  };

  // ---------- bookmarks / history ----------
  function isBookmarked() { return !LOCAL && S.bm.some(function (b) { return b.u === location.href; }); }
  function toggleBookmark() {
    if (LOCAL) return;
    if (isBookmarked()) { S.bm = S.bm.filter(function (b) { return b.u !== location.href; }); toast('Bookmark removed'); }
    else { S.bm.push({ u: location.href, t: (document.title || HOST).slice(0, 40) }); toast('Bookmarked: ' + (document.title || HOST).slice(0, 60)); }
    save();
  }
  ui.visit = function () { recordVisit(); };
  function recordVisit() {
    if (LOCAL || !/^https?:$/.test(location.protocol)) return;
    var u = location.href, t = (document.title || HOST).slice(0, 90);
    S.hist = S.hist.filter(function (h) { return h.u !== u; });
    S.hist.unshift({ u: u, t: t, at: Date.now() });
    save();
  }

  // ---------- menu ----------
  function showMenu() {
    mount();
    needInputs();
    var keep = -1;   // after changing a setting, stay on the same row
    if (layer && layer.id === 'menu' && cur) keep = Array.prototype.indexOf.call(layer.querySelectorAll('.row'), cur);
    var rows = [];
    function row(label, val, fn) { rows.push(el('button', { class: 'row f', onclick: fn }, [document.createTextNode(label), val != null ? el('b', { text: val }) : null])); }
    var siteOn = S.allow.indexOf(HOST) < 0;
    fixTabs(); row('Tabs', S.tabs.length + ' open', showTabs);
    if (!LOCAL) {
      row('Ad blocker on ' + HOST, siteOn ? 'ON' : 'OFF', function () {
        if (siteOn) S.allow.push(HOST); else S.allow = S.allow.filter(function (h) { return h !== HOST; });
        save(); writeFile(); toast('Reloading...'); setTimeout(function () { location.reload(); }, 400);
      });
      row('Hide an ad on this page...', null, startPick);
      var n = (S.hidden[HOST] || []).length;
      if (n) row('Show ads I hid on this site', n + ' hidden', function () { delete S.hidden[HOST]; save(); applyCss(); showMenu(); toast('Hidden items restored'); });
      if (blockedDest) row('Go to the blocked redirect', null, function () { go(blockedDest); });
      row('Zoom', Math.round((S.zoom[HOST] || 1) * 100) + '%', function () {
        var z = [0.75, 0.9, 1, 1.1, 1.25, 1.5], i = z.indexOf(S.zoom[HOST] || 1);
        S.zoom[HOST] = z[(i + 1) % z.length]; if (S.zoom[HOST] === 1) delete S.zoom[HOST];
        save(); applyZoom(); showMenu();
      });
      row(isBookmarked() ? 'Remove bookmark' : 'Bookmark this page', null, function () { toggleBookmark(); showMenu(); });
      row('Copy page address', null, function () { copyText(location.href); closeLayer(); });
    }
    row('TV view', S.tv.on ? 'ON' : 'OFF', function () { S.tv.on = !S.tv.on; save(); writeFile(); tvStart(); if (S.tv.on) { closeLayer(); toast('TV view ON - BLUE turns it on and off', 3000); } else showMenu(); });
    row('TV view source', tvName(S.tv.src), function () {
      var i = tvSources.map(function (x) { return x.src; }).indexOf(S.tv.src);
      S.tv.src = tvSources[(i + 1) % tvSources.length].src; S.tv.on = true; save(); tvStart(); showMenu();
    });
    if (isAntenna()) row('TV view channel  (or CH+ / CH-)', chLabel(S.tv.ch), function () { tvChannel(1); setTimeout(showMenu, 300); });
    if (S.tv.on) {
      row('TV view size', TV_SIZE_NAMES[S.tv.size], function () { S.tv.size = (S.tv.size + 1) % TV_SIZES.length; save(); tvStart(); showMenu(); });
      row('TV view position', TV_POS[S.tv.pos], function () { S.tv.pos = (S.tv.pos + 1) % TV_POS.length; save(); tvStart(); showMenu(); });
    }
    row('History', S.hist.length + '', showHistory);
    row('Manage bookmarks', S.bm.length + '', showBookmarks);
    row('Settings', null, showSettings);
    row('Help & About', null, showHelp);
    row('Exit Browser Plus', null, exitApp);
    var m = el('div', { id: 'menu' }, [el('h3', { text: 'Menu' }),
      el('div', { class: 'sub', text: (LOCAL ? 'Start screen' : location.href.slice(0, 120)) + '\n' + (blockingOn() ? pageBlocked + ' blocked on this page, ' : '') + S.blocked.toLocaleString() + ' total' })].concat(rows));
    setLayer(m);
    focusOn(rows[keep >= 0 && keep < rows.length ? keep : 0]);
  }
  // ---------- settings ----------
  var clearArm = 0;
  var inputsLoaded = false;
  function needInputs() { if (!inputsLoaded) { inputsLoaded = true; loadInputs(); } }
  function showSettings() {
    needInputs();
    var keep = -1;
    if (layer && layer.__name === 'settings' && cur) keep = Array.prototype.indexOf.call(layer.querySelectorAll('.row'), cur);
    var rows = [];
    function row(label, val, fn) { rows.push(el('button', { class: 'row f', onclick: fn }, [document.createTextNode(label), val != null ? el('b', { text: val }) : null])); }
    var hiddenAll = 0; for (var h in S.hidden) hiddenAll += S.hidden[h].length;
    row('Ad blocker everywhere', S.adblock ? 'ON' : 'OFF', function () { S.adblock = !S.adblock; save(); writeFile(); applyCss(); showSettings(); toast('Ad blocker ' + (S.adblock ? 'ON' : 'OFF') + ' - takes effect on the next page', 3000); });
    row('Sites where the ad blocker is off', S.allow.length ? S.allow.length + ' - OK turns it back on' : 'none', function () {
      if (!S.allow.length) return;
      S.allow = []; save(); writeFile(); showSettings(); toast('Ad blocker is back on for every site', 2500);
    });
    row('Skip video ads automatically', S.skipAds ? 'ON' : 'OFF', function () { S.skipAds = !S.skipAds; save(); writeFile(); showSettings(); });
    row('Start a video when I click / OK it', S.clickPlay ? 'ON' : 'OFF', function () { S.clickPlay = !S.clickPlay; save(); writeFile(); showSettings(); });
    row('Search engine', S.engine.replace(/^./, function (c) { return c.toUpperCase(); }), function () { var k = Object.keys(ENGINES); S.engine = k[(k.indexOf(S.engine) + 1) % k.length]; save(); showSettings(); });
    row('TV view source', tvName(S.tv.src), function () { var i = tvSources.map(function (x) { return x.src; }).indexOf(S.tv.src); S.tv.src = tvSources[(i + 1) % tvSources.length].src; save(); if (S.tv.on) tvStart(); showSettings(); });
    row('TV view size', TV_SIZE_NAMES[S.tv.size], function () { S.tv.size = (S.tv.size + 1) % TV_SIZES.length; save(); if (S.tv.on) tvStart(); showSettings(); });
    row('TV view position', TV_POS[S.tv.pos], function () { S.tv.pos = (S.tv.pos + 1) % TV_POS.length; save(); if (S.tv.on) tvStart(); showSettings(); });
    row('Import bookmarks from LG Web Browser', null, function () { importLgBookmarks(false); });
    row('Ads I hid by hand (all sites)', hiddenAll ? hiddenAll + ' - OK shows them again' : 'none', function () { if (!hiddenAll) return; S.hidden = {}; save(); writeFile(); applyCss(); showSettings(); toast('All hidden items restored', 2500); });
    row(Date.now() - clearArm < 4000 ? 'Press OK again to clear history' : 'Clear browsing history', S.hist.length + ' pages', function () {
      if (Date.now() - clearArm < 4000) { S.hist = []; save(); writeFile(); clearArm = 0; toast('History cleared', 2000); }
      else clearArm = Date.now();
      showSettings();
    });
    row('Ads & trackers blocked so far', S.blocked.toLocaleString(), function () {});
    row('Help & About', null, showHelp);
    var m = el('div', { id: 'menu' }, [el('h3', { text: 'Settings' }), el('div', { class: 'sub', text: 'Browser Plus ' + VERSION + '  -  saved for every website' })].concat(rows));
    setLayer(m);
    m.__name = 'settings';
    focusOn(rows[keep >= 0 && keep < rows.length ? keep : 0]);
  }

  // ---------- help & about ----------
  function showHelp() {
    var h = el('div', { id: 'help' });
    function kbd(c, t) { var k = el('kbd', { text: t }); k.style.background = c; return k; }
    function li(parts) { var l = el('li'); parts.forEach(function (x) { l.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); }); return l; }
    function ul(items) { return el('ul', {}, items.map(function (x) { return li([].concat(x)); })); }
    [
      el('h3', {}, [document.createTextNode('Browser '), el('b', { text: 'Plus' })]),
      el('div', { class: 'ver', text: 'Version ' + VERSION + '  -  created by aning' }),
      el('h4', { text: 'Why Browser Plus?' }),
      el('p', { text: 'I made Browser Plus because the TV\'s built-in LG Web Browser lacks the features I need: it has no real ad blocker, sites full of pop-ups and redirect ads take over every click, you cannot copy and paste text, and its TV view does not work the way I want. Browser Plus runs on the same engine (Chrome 120) and adds:' }),
      ul([
        'Ad blocker - blocks ad and tracker servers, pop-ups, pop-unders, fake "click anywhere" layers and ad redirects; hides leftover ad boxes',
        'Hide any ad yourself - point at it and press OK (YELLOW menu > Hide an ad on this page)',
        'Video helpers - presses "Skip Ad" for you, starts a video when you click or OK it, and brings back a player video lost behind a blocked ad',
        'TV view - live TV (antenna) or HDMI in a corner window on top of any website, with CH+ / CH-',
        'Copy, paste and search selected text, on every site (even sites that block selecting)',
        'Tabs - up to 6 pages to switch between (YELLOW > Tabs); each one remembers where you were, even the video time',
        'Bookmarks and history shared by all sites, plus import from the LG Web Browser',
        'Remote-friendly: arrows jump between links, colour buttons for everything, per-site zoom',
        'Frees the TV\'s tuner, video decoders and memory as soon as you leave or close it'
      ]),
      el('h4', { text: 'Remote buttons' }),
      ul([[kbd('#e5534b', 'RED'), 'Start screen (bookmarks, recent pages, search)'], [kbd('#57ab5a', 'GREEN'), 'Address bar: type a website or search words'],
        [kbd('#c69026', 'YELLOW'), 'Menu: ad blocker for this site, hide an ad, zoom, bookmarks, history, Settings, Help'],
        [kbd('#539bf5', 'BLUE'), 'TV view on / off'], [kbd('#30363d', 'BACK'), 'Previous page; on the first page press twice to exit'],
        [kbd('#30363d', '0'), 'Panic: Matrix rain covers the screen at once, videos pause and mute; 0 again brings everything back'],
        [kbd('#30363d', 'CH + / -'), 'TV view channel (antenna); otherwise scrolls the page'], [kbd('#30363d', 'ARROWS'), 'Move between links and buttons; OK opens']]),
      el('h4', { text: 'How to' }),
      ul([
        'Address bar without colour buttons: hold the pointer at the very top edge of the screen, or press UP at the top of a page.',
        'Back / Forward / Reload / Home: open the address bar (GREEN) - the buttons are on its left.',
        'Copy: hold OK and drag over the text, let go, then click Copy. Paste: click into a text box and click Paste.',
        'Bookmark a page: star in the address bar, or YELLOW menu > Bookmark this page. Delete one: YELLOW > Manage bookmarks, select it, press RED.',
        'A site looks broken: YELLOW > Ad blocker on this site > OFF (the page reloads without blocking).',
        'TV view source, size and position: YELLOW > Settings. While a website video plays, TV view steps aside and comes back when you pause.',
        'Blocked redirect you actually wanted: YELLOW > Go to the blocked redirect.'
      ]),
      el('h4', { text: 'Good to know' }),
      ul([
        'Links that would open a new tab open in the same page (the TV gives an app one window).',
        'The TV allows one picture and one sound at a time, so TV view and a website video cannot play together.',
        'Ads written straight into a page can flash for a moment before they are removed.'
      ]),
      el('p', { class: 'ver', text: 'Browser Plus ' + VERSION + ' - created by aning, built with the help of Claude. Personal app, not made or supported by LG.' })
    ].forEach(function (x) { h.appendChild(x); });
    setLayer(h);
    h.__name = 'help';
    toast('UP / DOWN scroll  -  BACK closes', 2500);
  }

  function listScreen(title, items, onOpen, onDel) {
    var rows = items.map(function (it, i) {
      var b = el('button', { class: 'row f', onclick: function () { onOpen(it); } }, [document.createTextNode(it.t || it.u), el('small', { text: (abs(it.u) || {}).hostname || '' })]);
      b.__del = function () { onDel(i); };
      return b;
    });
    var m = el('div', { id: 'menu' }, [el('h3', { text: title }), el('div', { class: 'sub', text: 'OK opens  -  RED deletes the selected one' })].concat(rows.length ? rows : [el('div', { class: 'sub', text: 'Empty' })]));
    setLayer(m);
    if (rows.length) focusOn(rows[0]);
  }
  function showHistory() { listScreen('History', S.hist, function (h) { openUrl(h.u); }, function (i) { S.hist.splice(i, 1); save(); showHistory(); }); }
  function showBookmarks() { listScreen('Bookmarks', S.bm, function (b) { openUrl(b.u); }, function (i) { S.bm.splice(i, 1); save(); showBookmarks(); }); }

  // ---------- tabs ----------
  // The TV gives the app one window, so a "tab" is a saved page: switching opens it again and brings back
  // where you were (scroll position, video time). Only the open tab uses memory, so tabs add no lag.
  var MAX_TABS = 6;
  function fixTabs() {
    if (!Array.isArray(S.tabs)) S.tabs = [];
    if (!S.tabs.length) S.tabs.push(LOCAL ? { u: '', t: 'New tab' } : { u: location.href, t: (document.title || HOST).slice(0, 90) });
    if (!(S.tabCur >= 0 && S.tabCur < S.tabs.length)) S.tabCur = 0;
  }
  function fmtTime(s) { s = Math.round(s); var h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x; }
  function tabVisit() {   // the page that just opened belongs to the open tab
    if (LOCAL || !/^https?:$/.test(location.protocol)) return;
    fixTabs();
    var t = S.tabs[S.tabCur];
    if (t.u !== location.href) { t.u = location.href; t.y = 0; t.v = 0; }
    t.t = (document.title || HOST).slice(0, 90);
    save();
  }
  function tabRemember(write) {   // where you are on this page (kept in memory; written to the file on leave)
    if (LOCAL || !Array.isArray(S.tabs)) return;
    var t = S.tabs[S.tabCur]; if (!t || t.u !== location.href) return;
    var v = activeVideo();
    t.y = Math.round(window.scrollY || 0);
    if (v && !isAdMedia(v) && v.currentTime > 0) t.v = v.ended ? 0 : Math.round(v.currentTime);
    if (document.title) t.t = document.title.slice(0, 90);
    if (write) save(); else cacheLocal();
  }
  function tabRestore() {   // just switched to this tab: scroll back and continue the video
    var t = Array.isArray(S.tabs) && S.tabs[S.tabCur];
    if (LOCAL || !t || S.tabJump !== location.href || t.u !== location.href) return;
    S.tabJump = ''; save();
    if (t.y > 0) { var n = 0; (function sc() { window.scrollTo(0, t.y); if (Math.abs((window.scrollY || 0) - t.y) > 50 && ++n < 12) setTimeout(sc, 500); })(); }
    if (t.v > 5) {
      var want = t.v, done = false;
      var seek = function (e) {
        var v = e.target;
        if (done || !v || v.tagName !== 'VIDEO' || isAdMedia(v) || v.getBoundingClientRect().width < innerWidth * 0.3 || !(v.duration > want + 5)) return;
        done = true; v.currentTime = want; toast('Continuing from ' + fmtTime(want), 2500);
      };
      ['loadedmetadata', 'playing'].forEach(function (ev) { document.addEventListener(ev, seek, true); });
      toast('Video continues from ' + fmtTime(want) + ' when it starts', 3000);
    }
  }
  function switchTab(i) {
    tabRemember(false); fixTabs();
    var t = S.tabs[i]; if (!t) return;
    S.tabCur = i; S.tabJump = t.u || ''; save(); writeFile();
    setLayer(null);
    if (!t.u) { showStart(); return; }
    if (t.u === location.href) { tabRestore(); return; }
    toast('Opening ' + (t.t || t.u).slice(0, 60) + '...', 8000);
    go(t.u);
  }
  function newTab() {
    tabRemember(false); fixTabs();
    if (S.tabs.length >= MAX_TABS) { toast('Up to ' + MAX_TABS + ' tabs - close one with RED', 3000); return; }
    S.tabs.push({ u: '', t: 'New tab' }); S.tabCur = S.tabs.length - 1; save(); writeFile();
    showStart();
  }
  function closeTab(i) {
    fixTabs();
    if (S.tabs.length <= 1) { toast('This is the last tab', 2000); return; }
    var wasCur = i === S.tabCur;
    S.tabs.splice(i, 1);
    if (i < S.tabCur) S.tabCur--;
    if (wasCur) { switchTab(Math.min(i, S.tabs.length - 1)); return; }
    save(); writeFile(); showTabs();
  }
  function showTabs() {
    tabRemember(false); fixTabs();
    var rows = S.tabs.map(function (t, i) {
      var sub = t.u ? ((abs(t.u) || {}).hostname || '') + (t.v > 5 ? '  -  video at ' + fmtTime(t.v) : '') : 'start screen';
      var b = el('button', { class: 'row f', onclick: function () { switchTab(i); } }, [document.createTextNode((i === S.tabCur ? '▶ ' : '') + (t.t || t.u || 'New tab')), el('small', { text: sub })]);
      b.__del = function () { closeTab(i); };
      return b;
    });
    if (S.tabs.length < MAX_TABS) rows.push(el('button', { class: 'row f', onclick: newTab }, [document.createTextNode('+ New tab')]));
    var m = el('div', { id: 'menu' }, [el('h3', { text: 'Tabs' }), el('div', { class: 'sub', text: 'OK switches (the page opens again where you left it)  -  RED closes the selected tab' })].concat(rows));
    setLayer(m);
    focusOn(rows[S.tabCur] || rows[0]);
  }
  setInterval(function () { if (!document.hidden) tabRemember(false); }, 5000);
  window.addEventListener('pagehide', function () { tabRemember(true); writeFile(); }, true);

  function applyZoom() {
    if (LOCAL) return;
    var z = S.zoom[HOST];
    document.documentElement.style.zoom = z && z !== 1 ? String(z) : '';
  }
  listeners.push(applyZoom);

  // ---------- pick an ad to hide ----------
  var picking = null;
  function startPick() {
    setLayer(el('div', { id: 'pick', text: 'Point at the ad with the remote and press OK  (UP = bigger area, Back = cancel)' }));
    picking = { el: null, box: document.createElement('div') };
    picking.box.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #ff4d4d;background:#ff4d4d33;display:none';
    document.documentElement.appendChild(picking.box);
    var c = cur && !root.contains(cur) ? cur : document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    pickSet(c);
  }
  function pickSet(e) {
    if (!picking || !e || e === document.documentElement || e === document.body || e === host) return;
    picking.el = e;
    var r = e.getBoundingClientRect(), b = picking.box.style;
    b.display = 'block'; b.left = r.left + 'px'; b.top = r.top + 'px'; b.width = r.width + 'px'; b.height = r.height + 'px';
  }
  function pickContainer(e) {
    var pick = null;
    for (var n = e; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var pos = getComputedStyle(n).position; if (pos === 'fixed' || pos === 'sticky') pick = n;
    }
    return pick || e;
  }
  function looksRandom(s) { return /\d{3,}/.test(s) || /^[a-z0-9]{12,}$/i.test(s) || s.length > 40; }
  function selectorFor(e) {
    if (e.id && /^[A-Za-z][\w-]*$/.test(e.id) && !looksRandom(e.id)) return '#' + CSS.escape(e.id);
    var tag = e.tagName.toLowerCase();
    var cls = Array.prototype.filter.call(e.classList, function (c) { return !looksRandom(c); }).slice(0, 3);
    if (cls.length) {
      var sel = tag + cls.map(function (c) { return '.' + CSS.escape(c); }).join('');
      var n = document.querySelectorAll(sel).length;
      if (n >= 1 && n <= 3) return sel;
    }
    var parts = [];
    for (var x = e; x && x !== document.body && x.parentElement; x = x.parentElement)
      parts.unshift(x.tagName.toLowerCase() + ':nth-child(' + (Array.prototype.indexOf.call(x.parentElement.children, x) + 1) + ')');
    return 'body > ' + parts.join(' > ');
  }
  function endPick(hide) {
    if (!picking) return;
    var t = picking.el;
    picking.box.remove(); picking = null; setLayer(null);
    if (hide && t) {
      var sel = selectorFor(t);
      (S.hidden[HOST] = S.hidden[HOST] || []).push(sel);
      save(); applyCss(); t.style.setProperty('display', 'none', 'important');
      toast('Hidden. Undo: YELLOW menu > Show ads I hid on this site');
    }
  }
  function pickEvent(e) {
    if (!picking) return;
    if (e.type === 'mousemove') { pickSet(pickContainer(e.target)); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'click') { if (e.target) pickSet(pickContainer(e.target)); endPick(true); }
  }
  ['mousemove', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'contextmenu'].forEach(function (t) { window.addEventListener(t, pickEvent, true); });

  // ---------- D-pad focus ----------
  var FOCUSABLE = 'a[href],button,input:not([type=hidden]),select,textarea,summary,video,[tabindex]:not([tabindex="-1"]),[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[onclick],[contenteditable=""],[contenteditable=true]';
  var pageCss = null;
  function markCss() {
    if (pageCss) return;
    pageCss = document.createElement('style');
    pageCss.textContent = '[data-aning-focus]{outline:4px solid #58a6ff!important;outline-offset:2px!important;border-radius:4px}';
    (document.head || document.documentElement).appendChild(pageCss);
  }
  function visible(e, r) {
    if (r.width < 4 || r.height < 4) return false;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
    var cs = getComputedStyle(e);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.05;
  }
  function candidates() {
    var list = layer ? layer.querySelectorAll('.f') : document.querySelectorAll(FOCUSABLE);
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!layer && (e.closest('#aning-browser') || e.disabled)) continue;
      var r = e.getBoundingClientRect();
      if (!visible(e, r)) continue;
      // skip a wrapper when it has a focusable child (focus the real link/button instead)
      if (!layer && e.tagName !== 'A' && e.tagName !== 'BUTTON' && e.querySelector('a[href],button')) continue;
      out.push({ e: e, r: r });
    }
    return out;
  }
  function focusOn(e) {
    if (cur && cur.removeAttribute) { cur.removeAttribute('data-aning-focus'); if (cur.classList) cur.classList.remove('on'); }
    cur = e;
    if (!e) return;
    if (layer) { e.classList.add('on'); if (e.tagName !== 'INPUT') { try { e.focus({ preventScroll: false }); } catch (x) {} } else e.scrollIntoView({ block: 'nearest' }); return; }
    markCss();
    e.setAttribute('data-aning-focus', '');
    try { if (!/^(INPUT|TEXTAREA)$/.test(e.tagName) && !e.isContentEditable && (/^(A|BUTTON|SELECT|SUMMARY)$/.test(e.tagName) || e.tabIndex >= 0)) e.focus({ preventScroll: true }); else if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (x) {}
    var r = e.getBoundingClientRect();
    if (r.top < 70 || r.bottom > innerHeight - 30) e.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  function move(dir) {   // dir: 0 left 1 up 2 right 3 down
    if (cur && !cur.isConnected) cur = null;
    var list = candidates();
    var from;
    if (cur) from = cur.getBoundingClientRect();
    else {
      if (!list.length) return false;
      // nothing selected yet: start from the first visible item near the top
      list.sort(function (a, b) { return (a.r.top - b.r.top) || (a.r.left - b.r.left); });
      focusOn(list[0].e); return true;
    }
    var cx = from.left + from.width / 2, cy = from.top + from.height / 2;
    var best = null, bestD = 1e9;
    list.forEach(function (c) {
      if (c.e === cur || cur.contains(c.e) || c.e.contains(cur)) return;
      var r = c.r, x = r.left + r.width / 2, y = r.top + r.height / 2, main, side;
      if (dir === 0) { if (r.right > from.left + 2 && x >= cx) return; main = cx - Math.min(x, r.right); side = overlapGap(from.top, from.bottom, r.top, r.bottom); }
      if (dir === 2) { if (r.left < from.right - 2 && x <= cx) return; main = Math.max(x, r.left) - cx; side = overlapGap(from.top, from.bottom, r.top, r.bottom); }
      if (dir === 1) { if (r.bottom > from.top + 2 && y >= cy) return; main = cy - Math.min(y, r.bottom); side = overlapGap(from.left, from.right, r.left, r.right); }
      if (dir === 3) { if (r.top < from.bottom - 2 && y <= cy) return; main = Math.max(y, r.top) - cy; side = overlapGap(from.left, from.right, r.left, r.right); }
      var d = main + side * 3;
      if (d < bestD) { bestD = d; best = c.e; }
    });
    if (best) { focusOn(best); return true; }
    return false;
  }
  function overlapGap(a1, a2, b1, b2) { return Math.max(0, Math.max(a1, b1) - Math.min(a2, b2)); }
  function scrollPage(dir, amount) {
    var dy = dir === 1 ? -1 : dir === 3 ? 1 : 0, dx = dir === 0 ? -1 : dir === 2 ? 1 : 0;
    var t = scroller(cur);
    t.scrollBy({ left: dx * innerWidth * 0.5, top: dy * innerHeight * (amount || 0.4), behavior: 'smooth' });
  }
  function scroller(e) {   // the element that actually scrolls (some sites scroll a div, not the page)
    for (var n = e; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      var cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 10) return n;
    }
    var se = document.scrollingElement || document.documentElement;
    if (se.scrollHeight > innerHeight + 10) return window;
    var big = null;   // page itself doesn't scroll: find the biggest scrolling box
    document.querySelectorAll('body *').forEach(function (n) {
      if (big || n.clientHeight < innerHeight * 0.5) return;
      var cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 10) big = n;
    });
    return big || window;
  }
  function typing() {
    var a = layer ? root.activeElement : document.activeElement;
    return a && (a.tagName === 'TEXTAREA' || a.isContentEditable || (a.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|range|file|color|image|reset)$/i.test(a.type)));
  }
  function activeVideo() {
    var vs = document.querySelectorAll('video'), best = null;
    for (var i = 0; i < vs.length; i++) { var r = vs[i].getBoundingClientRect(); if (r.width > 200 && (!best || r.width > best.getBoundingClientRect().width)) best = vs[i]; }
    return best;
  }

  // ---------- TV view: live TV / HDMI in a window while browsing (same video tags LG's own apps use) ----------
  var TV_SIZES = [[320, 180], [448, 252], [640, 360]], TV_SIZE_NAMES = ['Small', 'Medium', 'Large'];
  var TV_POS = ['Bottom right', 'Top right', 'Top left', 'Bottom left'];
  var tvSources = [{ src: 'ext://hdmi:1', t: 'HDMI 1' }, { src: 'ext://hdmi:2', t: 'HDMI 2' }, { src: 'ext://hdmi:3', t: 'HDMI 3' }, { src: 'tv://', t: 'Antenna TV' }];
  var tvBox = null, tvChannels = [];
  function tvName(src) { for (var i = 0; i < tvSources.length; i++) if (tvSources[i].src === src) return tvSources[i].t; return src; }
  function loadInputs() {   // the HDMI inputs that really have something plugged in
    sh('luna-send -n 1 luna://com.webos.service.eim/getAllInputStatus \'{}\'', function (r) {
      var d; try { d = JSON.parse(r.stdoutString || '{}'); } catch (e) { return; }
      var list = [];
      (d.devices || []).forEach(function (x) {
        var m = /^(HDMI|AV|COMPONENT)_?(\d*)$/.exec(x.id || '');
        if (m && x.connected) list.push({ src: 'ext://' + (m[1] === 'COMPONENT' ? 'comp' : m[1].toLowerCase()) + ':' + (m[2] || 1), t: x.label || x.id });
      });
      list.push({ src: 'tv://', t: 'Antenna TV' });
      if (list.length > 1) tvSources = list;
    });
  }
  // Antenna channels: the video opens plain "tv://", then the broadcast service is told which channel to
  // tune, using the video's mediaId as the broadcast id (same as LG's channel editor).
  function loadChannels(cb) {
    var got = [];
    var modes = ['Terrestrial', 'Cable', 'Satellite'], left = modes.length;
    // homebrew apps are denied this call, so it goes through the Homebrew Channel (root) like the other TV calls
    modes.forEach(function (m) {
      sh('luna-send -n 1 luna://com.webos.service.iepg/getChannelList \'' + JSON.stringify({ channelMode: m, channelGroup: ['All'], type: 0, sort: 0 }) + '\'', function (x) {
        var r; try { r = JSON.parse(x.stdoutString || '{}'); } catch (e) { r = {}; }
        (r.channelList || []).forEach(function (c) {
          if (c.TV !== false && !c.skipped && !c.Invisible) got.push({ id: c.channelId, num: c.channelNumber || '', name: c.channelName || '' });
        });
        if (--left === 0) { tvChannels = got; if (cb) cb(); }
      });
    });
  }
  function chLabel(id) {
    for (var i = 0; i < tvChannels.length; i++) if (tvChannels[i].id === id) return (tvChannels[i].num + ' ' + tvChannels[i].name).trim();
    return 'Antenna TV';
  }
  function tune() { if (tvBox) tvLaunch(tvParams()); }
  function tvChannel(step) {
    if (!tvChannels.length) { loadChannels(function () { if (tvChannels.length) tvChannel(step); else toast('No antenna channels found - run a channel scan in the TV settings', 5000); }); return; }
    var i = -1;
    for (var k = 0; k < tvChannels.length; k++) if (tvChannels[k].id === S.tv.ch) i = k;
    var c = tvChannels[(i + step + tvChannels.length) % tvChannels.length];
    S.tv.ch = c.id; save();
    tune();
    toast('TV view: ' + chLabel(c.id), 2000);
  }
  function isAntenna() { return S.tv && S.tv.on && S.tv.src.indexOf('tv://') === 0; }

  // The TV picture lives in a separate small app (com.homebrew.browsertv) that floats above the browser in
  // the same window group: websites are not allowed to open live TV / HDMI, a local app page is. It also keeps
  // playing while the browser moves between pages.
  var TVAPP = 'com.homebrew.browsertv';
  function tvLaunch(params) {
    var p = { id: TVAPP, params: params };
    luna('luna://com.webos.applicationManager/launch', p, function (r) {
      if (r.returnValue === false) sh("luna-send -n 1 luna://com.webos.applicationManager/launch '" + JSON.stringify(p) + "'");
    });
  }
  function tvParams() {
    var sz = TV_SIZES[S.tv.size] || TV_SIZES[1], p = S.tv.pos || 0, m = 24, top = p === 1 || p === 2;
    var x = (p === 0 || p === 1) ? innerWidth - m - sz[0] : m, y = top ? m : innerHeight - m - sz[1];
    var ant = S.tv.src.indexOf('tv://') === 0;
    return { src: S.tv.src, ch: ant ? S.tv.ch || '' : '', fx: x / innerWidth, fy: y / innerHeight, fw: sz[0] / innerWidth, fh: sz[1] / innerHeight,
      label: ant ? chLabel(S.tv.ch) + '   CH+/CH- changes channel' : tvName(S.tv.src) };
  }
  function tvStart() {
    if (!S.tv || !S.tv.on) { tvStop(); return; }
    if (typeof pageVideoPlaying === 'function' && pageVideoPlaying()) { tvStop(); tvSuspended = true; toast('TV view will show when the video is paused', 3500); return; }
    tvBox = true;
    tvLaunch(tvParams());
  }
  function tvStop() {
    if (!tvBox) return;
    tvBox = null;
    luna('luna://com.webos.applicationManager/closeByAppId', { id: TVAPP }, function (r) {
      if (r.returnValue === false) sh("luna-send -n 1 luna://com.webos.applicationManager/closeByAppId '{\"id\":\"" + TVAPP + "\"}'");
    });
  }
  function tvSetLabel() { if (tvBox) tvLaunch(tvParams()); }

  // The TV gives this app one picture output and one sound output. While a website video plays, TV view
  // steps aside (otherwise the video plays where you can't see or hear it); it comes back ~3 s after the
  // video is paused or ends.
  var tvSuspended = false, tvResumeT = null;
  function pageVideoPlaying() {
    var vs = document.querySelectorAll('video');
    for (var i = 0; i < vs.length; i++) if (!vs[i].paused && !vs[i].ended && vs[i].readyState > 1) return true;
    return false;
  }
  document.addEventListener('play', function (e) {
    if (!e.target || e.target.tagName !== 'VIDEO') return;
    clearTimeout(tvResumeT);
    if (S.tv && S.tv.on && tvBox) { tvStop(); tvSuspended = true; toast('TV view paused while this video plays', 3000); }
  }, true);
  ['pause', 'ended', 'emptied'].forEach(function (t) {
    document.addEventListener(t, function (e) {
      if (!e.target || e.target.tagName !== 'VIDEO' || !tvSuspended) return;
      clearTimeout(tvResumeT);
      tvResumeT = setTimeout(function () {
        if (tvSuspended && S.tv && S.tv.on && !pageVideoPlaying()) { tvSuspended = false; tvStart(); }
      }, 3000);
    }, true);
  });
  listeners.push(function () { if (!!tvBox !== !!(S.tv && S.tv.on)) tvStart(); });

  // ---------- import bookmarks from LG's own Web Browser ----------
  // It keeps them in a Chromium-style JSON file with the titles and URLs base64-encoded.
  var LG_BOOKMARKS = '/mnt/lg/cache/webbrowser/chrome/Default/Bookmarks';
  function unb64(x) {
    try { var t = decodeURIComponent(escape(atob(x))); if (/^[\x20-￿]*$/.test(t)) return t; } catch (e) {}
    return x;
  }
  function importLgBookmarks(quiet) {
    sh('cat ' + LG_BOOKMARKS + ' 2>/dev/null', function (r) {
      var d; try { d = JSON.parse(r.stdoutString || ''); } catch (e) { d = null; }
      if (!d) { if (!quiet) toast('No bookmarks found in the LG Web Browser'); return; }
      var found = [];
      (function walk(n) {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (n.url) {
          var u = unb64(n.url);
          if (/^https?:\/\//i.test(u)) found.push({ u: u, t: (unb64(n.title || '') || (abs(u) || {}).hostname || u).slice(0, 40) });
        }
        Object.keys(n).forEach(function (k) { if (k !== 'url' && k !== 'title') walk(n[k]); });
      })(d);
      var added = 0;
      found.forEach(function (b) { if (!S.bm.some(function (x) { return x.u === b.u; })) { S.bm.push(b); added++; } });
      S.lgImported = true; save(); writeFile();
      if (!quiet || added) toast(added ? 'Imported ' + added + ' bookmark' + (added > 1 ? 's' : '') + ' from the LG Web Browser' : 'LG Web Browser bookmarks are already here (' + found.length + ')', 4000);
      if (layer && (layer.id === 'start' || layer.id === 'menu')) { if (layer.id === 'start') showStart(layer.__exit); }
    });
  }

  // ---------- copy & paste ----------
  // Select text by holding OK on the Magic Remote and moving the pointer: a Copy button pops up next to it.
  // Click into any text box: a Paste button pops up. The copied text is kept in the shared settings,
  // so it can be pasted on any website and in the address bar.
  var chip = null, chipFor = null;
  function chipEl() {
    if (!chip) {
      chip = el('div', { id: 'chip' });
      // keep the text box focused / the selection alive while the chip is clicked
      ['pointerdown', 'mousedown'].forEach(function (t) { chip.addEventListener(t, function (e) { e.preventDefault(); }); });
      root.appendChild(chip);
    }
    return chip;
  }
  function hideChip() { if (chip) chip.style.display = 'none'; chipFor = null; }
  function showChip(rect, buttons) {
    var c = chipEl();
    c.replaceChildren.apply(c, buttons.map(function (b) { return el('button', { text: b[0], onclick: function (e) { e.stopPropagation(); b[1](); } }); }));
    c.style.display = 'flex';
    var w = c.offsetWidth || 160, h = c.offsetHeight || 44;
    var x = Math.max(8, Math.min(innerWidth - w - 8, rect.left + rect.width / 2 - w / 2));
    var y = rect.top - h - 10;
    if (y < 70) y = rect.bottom + 10;
    c.style.left = x + 'px'; c.style.top = Math.min(innerHeight - h - 8, y) + 'px';
  }
  function editable(e) {
    return e && (e.tagName === 'TEXTAREA' || e.isContentEditable || (e.tagName === 'INPUT' && /^(text|search|url|email|tel|password|number|)$/i.test(e.type || '')));
  }
  function deepActive() { var a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; }
  function selectedText() {
    var a = deepActive();
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') && a.selectionStart !== a.selectionEnd) {
      try { return { text: a.value.slice(a.selectionStart, a.selectionEnd), rect: a.getBoundingClientRect() }; } catch (e) {}
    }
    var sel = (layer && root.getSelection ? root.getSelection() : null) || getSelection();
    var t = sel && sel.rangeCount ? sel.toString() : '';
    if (!t.trim()) { sel = getSelection(); t = sel && sel.rangeCount ? sel.toString() : ''; }
    if (!t.trim()) return null;
    return { text: t, rect: sel.getRangeAt(0).getBoundingClientRect() };
  }
  function copyText(t) {
    S.clip = t; save();
    try { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(function () {}); } catch (e) {}
    toast('Copied: ' + (t.length > 60 ? t.slice(0, 60) + '...' : t), 2500);
  }
  function pasteInto(e, t) {
    try { e.focus(); } catch (x) {}
    if (e.isContentEditable) { document.execCommand('insertText', false, t); return; }
    var a = e.selectionStart, b = e.selectionEnd;
    if (a == null) { e.value += t; }
    else e.setRangeText(t, a, b, 'end');
    e.dispatchEvent(new Event('input', { bubbles: true }));
    e.dispatchEvent(new Event('change', { bubbles: true }));
  }
  var chipT = null;
  function updateChip() {
    clearTimeout(chipT);
    chipT = setTimeout(function () {
      if (picking) return hideChip();
      var st = selectedText();
      var a = deepActive();
      if (st) {
        var btns = [['Copy', function () { copyText(st.text); try { getSelection().removeAllRanges(); } catch (e) {} hideChip(); }]];
        if (editable(a) && S.clip) btns.push(['Paste', function () { pasteInto(a, S.clip); hideChip(); }]);
        if (!editable(a) && st.text.trim().length < 200) btns.push(['Search', function () { hideChip(); openUrl((ENGINES[S.engine] || ENGINES.google) + encodeURIComponent(st.text.trim())); }]);
        showChip(st.rect, btns);
      } else if (editable(a) && S.clip) {
        chipFor = a;
        showChip(a.getBoundingClientRect(), [['Paste', function () { pasteInto(a, S.clip); hideChip(); }], ['Select all', function () { try { a.select(); } catch (e) { document.execCommand('selectAll'); } updateChip(); }]]);
      } else hideChip();
    }, 250);
  }
  // Many sites switch text selection off (user-select:none, or cancelling 'selectstart'). Turn it back on,
  // except on controls where dragging must keep working (video, sliders, buttons, canvas).
  function allowSelect() {
    if (document.getElementById('aning-select')) return;
    var st = document.createElement('style');
    st.id = 'aning-select';
    st.textContent = 'html body,html body *:not(video):not(canvas):not(button):not(input[type=range]):not([role=slider]):not([draggable=true]){-webkit-user-select:text!important;user-select:text!important}';
    (document.head || document.documentElement).appendChild(st);
  }
  window.addEventListener('selectstart', function (e) { e.stopImmediatePropagation(); }, true);
  onReady(allowSelect);
  document.addEventListener('selectionchange', updateChip);
  document.addEventListener('focusin', updateChip, true);
  document.addEventListener('focusout', function () { setTimeout(function () { if (!editable(deepActive()) && !selectedText()) hideChip(); }, 200); }, true);
  window.addEventListener('scroll', function () { if (chip && chip.style.display !== 'none') hideChip(); }, true);

  // ---------- keys ----------
  var backT = 0;
  function onKey(e) {
    var k = e.keyCode;
    if (panicKeyDown(e)) return;
    if (panicOn) { e.preventDefault(); e.stopImmediatePropagation(); return; }   // only 0 lifts the curtain
    if (picking) {
      if (k === 461 || k === 27 || k === 8) { e.preventDefault(); e.stopImmediatePropagation(); endPick(false); return; }
      if (k === 38 && picking.el && picking.el.parentElement && picking.el.parentElement !== document.body) { e.preventDefault(); e.stopImmediatePropagation(); pickSet(picking.el.parentElement); return; }
      if (k === 13) { e.preventDefault(); e.stopImmediatePropagation(); endPick(true); return; }
      return;
    }
    var handled = true;
    switch (k) {
      case 403: if (layer && layer.id === 'menu' && cur && cur.__del) cur.__del(); else showStart(); break;                                            // RED
      case 404: if (layer && layer.id === 'bar') setLayer(null); else showBar(); break;   // GREEN
      case 405:                                                                // YELLOW = menu
        if (layer && layer.id === 'menu') closeLayer(); else showMenu();
        break;
      case 33: case 34: if (layer && layer.id === 'help') { layer.scrollBy({ top: (k === 34 ? 1 : -1) * 600, behavior: 'smooth' }); break; } handled = false; break;
      case 406:                                                                // BLUE = TV view on / off
        S.tv.on = !S.tv.on; save(); writeFile();
        if (S.tv.on) { tvSuspended = false; tvStart(); if (tvBox) toast('TV view ON (' + (isAntenna() ? chLabel(S.tv.ch) : tvName(S.tv.src)) + ')  -  BLUE turns it off', 3000); }
        else { tvSuspended = false; tvStop(); toast('TV view OFF', 2000); }
        if (layer && layer.id === 'menu') showMenu();
        break;
      case 461: case 27: back(); break;                                        // Back
      default: handled = false;
    }
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); return; }

    var dir = { 37: 0, 38: 1, 39: 2, 40: 3 }[k];
    if (layer && (k === 33 || k === 34) && isAntenna()) { e.preventDefault(); e.stopImmediatePropagation(); tvChannel(k === 33 ? 1 : -1); if (layer.id === 'menu') setTimeout(showMenu, 300); return; }
    if (layer) {
      if (dir != null) {
        if (typing() && (dir === 0 || dir === 2)) return;   // move the text cursor
        if (typing()) root.activeElement.blur();
        e.preventDefault(); e.stopImmediatePropagation();
        if (!move(dir) && (layer.id === 'start' || layer.id === 'help')) layer.scrollBy({ top: (dir === 3 ? 1 : dir === 1 ? -1 : 0) * 300, behavior: 'smooth' });
        return;
      }
      if (k === 13 && cur && !typing()) { e.preventDefault(); e.stopImmediatePropagation(); if (cur.tagName === 'INPUT') cur.focus(); else cur.click(); }
      return;
    }
    // ---- on the web page ----
    if ((k === 33 || k === 34) && isAntenna()) { e.preventDefault(); e.stopImmediatePropagation(); tvChannel(k === 33 ? 1 : -1); return; }   // CH+ / CH- = TV view channel
    if (k === 33 || k === 34) { e.preventDefault(); scrollPage(k === 33 ? 1 : 3, 0.85); return; }   // CH+ / CH- scroll the page
    var v = activeVideo();
    if (v && (k === 415 || k === 19 || k === 417 || k === 412)) {
      e.preventDefault();
      if (k === 415) v.play(); else if (k === 19) v.paused ? v.play() : v.pause();
      else v.currentTime = Math.max(0, v.currentTime + (k === 417 ? 10 : -10));
      return;
    }
    if (dir != null) {
      if (typing()) { if (dir === 0 || dir === 2) return; document.activeElement.blur(); }
      if (cur && cur.tagName === 'VIDEO' && (dir === 0 || dir === 2)) {
        e.preventDefault(); e.stopImmediatePropagation(); cur.currentTime = Math.max(0, cur.currentTime + (dir === 2 ? 10 : -10)); return;
      }
      e.preventDefault(); e.stopImmediatePropagation();
      if (!move(dir)) {
        var se = scroller(cur);
        var atTop = se === window ? (window.scrollY || 0) <= 0 : se.scrollTop <= 0;
        if (dir === 1 && atTop) showBar(true); else scrollPage(dir);
      }
      return;
    }
    if (k === 13 && cur && cur.isConnected && !typing()) {
      e.preventDefault(); e.stopImmediatePropagation();
      keyNavT = Date.now();
      lastClick = { t: Date.now(), href: cur.closest('a[href]') ? abs(cur.closest('a[href]').getAttribute('href')) : null };
      if (cur.tagName === 'VIDEO') { cur.paused ? cur.play() : cur.pause(); return; }
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(cur.tagName) || cur.isContentEditable) { cur.focus(); if (cur.tagName !== 'SELECT') return; }
      var cr = cur.getBoundingClientRect(), cv = videoAt(cr.left + cr.width / 2, cr.top + cr.height / 2);
      downVid = cv; downPaused = cv ? cv.paused : false;
      cur.click();
      if (cv) clickPlay(cr.left + cr.width / 2, cr.top + cr.height / 2);
    }
  }
  function closeLayer() { setLayer(null); }
  function back() {
    if (layer) {
      if (layer.id === 'start') { if (startBase || layer.__exit) exitPrompt(); else closeLayer(); return; }
      closeLayer(); if (startBase) showStart(); return;
    }
    var fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    if (LOCAL) { showStart(); return; }
    // (navigation.canGoBack only knows this site's own pages, so use history.length)
    if (history.length <= 1) { showStart(true); toast('Press Back again to exit'); backT = Date.now(); return; }
    var before = location.href;
    history.back();
    setTimeout(function () { if (location.href === before && !document.hidden) { showStart(true); toast('Press Back again to exit'); backT = Date.now(); } }, 1200);
  }
  function exitPrompt() {
    if (Date.now() - backT < 2500) return exitApp();
    backT = Date.now(); toast('Press Back again to exit');
  }
  function exitApp() {
    writeFile();
    unloadMedia();
    tvBox = true; tvStop();   // always close the TV window, even if it was paused
    setTimeout(function () {
      try { realClose(); } catch (e) {}
      sh("luna-send -n 1 luna://com.webos.applicationManager/closeByAppId '{\"id\":\"com.homebrew.browser\"}'");
    }, 300);
  }
  // PAUSE GUARD: on video sites the TV's own media player sometimes pauses a playing video by itself
  // (no remote input, no pause() from the page).
  // A pause of the main video with no remote input in the last 3 s is undone; your own pauses are kept.
  var lastInput = 0, resumes = [];
  ['keydown', 'keyup', 'pointerdown', 'mousedown', 'wheel', 'touchstart'].forEach(function (t) { window.addEventListener(t, function () { lastInput = Date.now(); }, true); });
  document.addEventListener('pause', function (e) {
    var v = e.target;
    if (!v || v.tagName !== 'VIDEO' || v.ended || document.hidden || picking) return;
    if (Date.now() - lastInput < 3000) return;                       // you paused it
    if (v.getBoundingClientRect().width < innerWidth * 0.3) return;   // only the main player, not previews
    if (v.currentTime < 3 || /pre_videos|preroll|vast|vpaid|creatives/i.test(v.currentSrc)) return;   // ads / not started
    var now = Date.now();
    resumes = resumes.filter(function (t) { return now - t < 60000; });
    if (resumes.length >= 5) return;                                  // the site really wants it paused
    setTimeout(function () {
      if (!v.paused || v.ended || document.hidden || Date.now() - lastInput < 3000) return;
      resumes.push(Date.now());
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      navLog('auto-resumed video at ' + Math.round(v.currentTime) + 's', location.href);
    }, 700);
  }, true);


  /* ============================== panic: the "0" button ==============================
     0 covers the whole screen at once with Matrix rain (looks like a screensaver), pauses, mutes and hides
     every video (also inside player frames) and hides TV view. 0 again brings everything back.
     While it is up every other key is swallowed, so nothing on the page can be touched. */
  var panicOn = false, panicResume = [], mtxTimer = null, panicTv = false, panicFs = null;
  function mtxCanvas() {
    var c = document.getElementById('aning-matrix');
    if (!c) {
      c = document.createElement('canvas'); c.id = 'aning-matrix';
      c.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;width:100vw;height:100vh;margin:0;padding:0;border:0;outline:0;display:none;z-index:2147483647;background:#000';
    }
    if (!c.isConnected || c !== document.documentElement.lastElementChild) document.documentElement.appendChild(c);   // stay on top of everything
    return c;
  }
  function mtxStart() {
    var c = mtxCanvas(); c.style.display = 'block';
    var scale = Math.min(1, 1280 / innerWidth);   // draw at 720p, CSS stretches it (light on the slow TV)
    c.width = Math.round(innerWidth * scale); c.height = Math.round(innerHeight * scale);
    var ctx = c.getContext('2d'), fs = 16, cols = Math.ceil(c.width / fs) + 1, drops = [], i;
    var rows = c.height / fs;   // columns start at different heights above the screen: more black, fewer streams at once
    for (i = 0; i < cols; i++) drops[i] = Math.random() < 0.4 ? Math.floor(Math.random() * rows) : -Math.floor(Math.random() * rows * 1.5);
    var chars = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈ0123456789:.=*+-<>';
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height);
    clearInterval(mtxTimer);
    var frame = 0;
    mtxTimer = setInterval(function () {
      var last = document.documentElement.lastElementChild;
      if (!c.isConnected || last !== c) mtxCanvas();
      // Fade the trails. A small fade alone never reaches black (8-bit rounding leaves dim green that piles up
      // into lines on the TV), so every 4th frame fades harder - that clears the leftovers, the look stays the same.
      ctx.fillStyle = ++frame % 3 ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#00ff66'; ctx.font = fs + 'px monospace';
      for (var j = 0; j < drops.length; j++) {
        if (drops[j] > 0) ctx.fillText(chars.charAt((Math.random() * chars.length) | 0), j * fs, drops[j] * fs);
        if (drops[j] * fs > c.height && Math.random() > 0.96) drops[j] = -Math.floor(Math.random() * rows);   // rest a while before the next stream
        drops[j]++;
      }
    }, 65);
  }
  function mtxStop() { clearInterval(mtxTimer); mtxTimer = null; var c = document.getElementById('aning-matrix'); if (c) c.style.display = 'none'; }
  function panicVideos(on) {   // this document's videos (top page and every player frame run this)
    var vs = document.getElementsByTagName('video'), i;
    if (on) {
      panicResume = [];
      for (i = 0; i < vs.length; i++) {
        var v = vs[i];
        panicResume.push({ v: v, play: !v.paused, mute: v.muted, vis: v.style.getPropertyValue('visibility'), pri: v.style.getPropertyPriority('visibility') });
        try { if (!v.paused) v.pause(); v.muted = true; v.style.setProperty('visibility', 'hidden', 'important'); } catch (e) {}
      }
    } else {
      panicResume.forEach(function (r) {
        try {
          if (r.vis) r.v.style.setProperty('visibility', r.vis, r.pri); else r.v.style.removeProperty('visibility');
          r.v.muted = r.mute;
          if (r.play) { var p = r.v.play(); if (p && p.catch) p.catch(function () {}); }
        } catch (e) {}
      });
      panicResume = [];
    }
  }
  function panicFrames(on) {   // tell every frame (also frames inside frames) to do the same
    (function walk(w) { for (var i = 0; i < w.frames.length; i++) { try { w.frames[i].postMessage({ aningPanicSet: on }, '*'); } catch (e) {} try { walk(w.frames[i]); } catch (e) {} } })(window);
  }
  function setPanic(on) {
    if (on === panicOn) return;
    panicOn = on;
    if (on) {
      var fe = document.fullscreenElement || document.webkitFullscreenElement;   // a fullscreen video is above the page
      panicFs = fe || null;
      if (fe) try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {}
      mtxStart();
      if (host) host.style.setProperty('display', 'none', 'important');
      if (picking) endPick(false);
      if (tvBox) { panicTv = true; tvStop(); }
      panicVideos(true); panicFrames(true);
    } else {
      mtxStop();
      if (host) host.style.removeProperty('display');
      panicVideos(false); panicFrames(false);
      if (panicTv) { panicTv = false; if (S.tv && S.tv.on) tvStart(); }
      if (panicFs) { try { (panicFs.requestFullscreen || panicFs.webkitRequestFullscreen).call(panicFs); } catch (e) {} panicFs = null; }
    }
  }
  // Panic must always work: when the Magic Remote pointer is showing, webOS eats the first keydown and only the
  // keyup reaches the page - so a "0" keyup whose keydown we never saw also toggles it.
  var zeroDownAt = 0;
  function panicKeyDown(e) {
    if (e.keyCode !== 48) return false;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && !(zeroDownAt && Date.now() - zeroDownAt < 300)) { zeroDownAt = Date.now(); setPanic(!panicOn); }
    return true;
  }
  window.addEventListener('keyup', function (e) {
    if (e.keyCode !== 48) { if (panicOn) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (zeroDownAt && Date.now() - zeroDownAt < 2000) { zeroDownAt = 0; return; }
    zeroDownAt = 0; setPanic(!panicOn);
  }, true);
  window.addEventListener('message', function (e) { if (e.data && e.data.aningPanicKey) setPanic(!panicOn); });   // 0 pressed inside a player frame
  ['pointerdown', 'mousedown', 'click', 'wheel'].forEach(function (t) { window.addEventListener(t, function (e) { if (panicOn) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false }); });

  // videos hold the TV's hardware decoders: release them when the page goes away
  function unloadMedia() {
    document.querySelectorAll('video,audio').forEach(function (m) { try { m.pause(); m.removeAttribute('src'); m.load(); } catch (e) {} });
  }
  window.addEventListener('pagehide', function () { if (saveT) writeFile(); unloadMedia(); });
  // Browser sent to the background (Home button, another app): give the TV back everything it holds -
  // close the TV window (tuner / HDMI / picture / sound) and pause videos. TV view returns when you come back.
  // (only after 1.5 s: the on-screen keyboard or a focus change can make the page look hidden for a moment)
  var tvAway = false, awayT = null;
  document.addEventListener('visibilitychange', function () {
    clearTimeout(awayT);
    if (document.hidden) {
      if (saveT) writeFile();
      awayT = setTimeout(function () {
        if (!document.hidden) return;
        if (tvBox) { tvStop(); tvAway = true; }
        document.querySelectorAll('video,audio').forEach(function (m) { try { m.pause(); } catch (e) {} });
      }, 1500);
    } else if (tvAway) {
      tvAway = false;
      if (S.tv && S.tv.on) tvStart();
    }
  });
  setInterval(function () { if (pageBlocked) save(); }, 30000);   // keep the blocked counter

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('pointerdown', function (e) {
    if (!layer || picking || (layer.id !== 'bar' && layer.id !== 'menu')) return;
    if (e.composedPath().indexOf(host) < 0) setLayer(null);
  }, true);
  // Remotes without colour buttons: move the pointer to the top edge of the screen to open the address bar
  var edgeT = 0;
  window.addEventListener('mousemove', function (e) {
    if (picking || layer) return;
    if (e.clientY <= 3) { if (!edgeT) edgeT = setTimeout(function () { edgeT = 0; if (!layer) showBar(true); }, 700); }
    else if (edgeT) { clearTimeout(edgeT); edgeT = 0; }
  }, true);
  // relaunch from the TV home while the app is open -> start screen
  document.addEventListener('webOSRelaunch', function (e) {
    var p = e && e.detail; if (!p) { try { p = JSON.parse(PalmSystem.launchParams || '{}'); } catch (x) { p = {}; } }
    if (p && p.tvRefocus) return;   // the TV window handing the remote back: stay on this page
    showStart();
  });

  onReady(function () {
    if (!LOCAL && blockingOn() && isAd(location.href)) {
      bump();
      toast('Blocked an ad page - going back', 4000);
      setTimeout(function () { if (history.length > 1) history.back(); else showStart(true); }, 300);
    }
    startCleaner();
    startVideoHelpers();
    mount();
    applyZoom();
    tvStart();
    if (isAntenna()) loadChannels(function () { tvSetLabel(); });   // inputs / channels are looked up only when needed
    onFileReady(function () { if (!S.lgImported) importLgBookmarks(true); });
    if (LOCAL) showStart();
    else {
      onFileReady(function () { recordVisit(); tabRestore(); tabVisit(); });
      window.addEventListener('load', function () { if (S.hist[0] && S.hist[0].u === location.href && document.title) { S.hist[0].t = document.title.slice(0, 90); save(); } });
    }
    listeners.push(function () { var sig = JSON.stringify([S.bm, S.hist.slice(0, 6), S.adblock]); if (sig !== startSig && layer && layer.id === 'start' && !typing()) { startSig = sig; showStart(layer.__exit); } });
  });
})();
