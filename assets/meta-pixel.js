/* Automatic PageView, plus one parameter-free Contact event when a visitor taps the
   KakaoTalk consult button on the pharmacy finder. Never read consultation fields or grades. */
(() => {
  'use strict';
  const config = window.UK_META_PIXEL_CONFIG;
  const hosts = ['uksinchon.com', 'www.uksinchon.com', 'localhost', '127.0.0.1'];
  if (!config || config.enabled !== true || typeof config.pixelId !== 'string' || !/^[1-9][0-9]{4,29}$/.test(config.pixelId) ||
      !hosts.includes(location.hostname) || !['https:', 'http:'].includes(location.protocol) ||
      (location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(location.hostname))) return;

  let loading = false;
  let loaded = false;
  let initialized = false;
  let sent = false;

  const FINDER = ['/uk-pharmacy/finder/', '/uk-pharmacy/finder/index.html'];
  const okParam = (name, value) =>
    (name === 'fbclid' && /^[A-Za-z0-9_.~-]{1,1000}$/.test(value)) ||
    (/^utm_(source|medium|campaign|content|term|id)$/.test(name) && /^[A-Za-z0-9_.-]{1,80}$/.test(value));

  // The finder is the ad landing page. Ad platforms and in-app browsers may append
  // extra values to the link; rather than switching the pixel off for that visitor,
  // drop the unknown values from the address first, so they are never sent to Meta.
  function cleanFinderUrl() {
    if (!FINDER.includes(location.pathname)) return;
    const url = new URL(location.href);
    let changed = false;
    for (const [name, value] of [...url.searchParams]) {
      if (!okParam(name, value)) { url.searchParams.delete(name); changed = true; }
    }
    if (url.hash) { url.hash = ''; changed = true; }
    if (changed) {
      try { history.replaceState(history.state, '', url.pathname + url.search); } catch (e) { /* leave the pixel off */ }
    }
  }

  function safePage() {
    // Meta's PageView includes the URL. Suppress tracking on unexpected URLs
    // rather than forwarding unknown query parameters or private hash values.
    if (!['/', '/index.html', '/uk-pharmacy/', '/uk-pharmacy/index.html', '/uk-pharmacy/finder/', '/uk-pharmacy/finder/index.html', '/seminar-2027/', '/seminar-2027/index.html'].includes(location.pathname)) return false;
    if (!['', '#main', '#guide', '#consultation', '#apply', '#seminar', '#undergraduate', '#postgraduate', '#english', '#team', '#stories', '#notes', '#visit', '#diagnosis', '#answer', '#compare', '#license', '#recognition', '#costs', '#faq', '#consult'].includes(location.hash)) return false;
    const url = new URL(location.href);
    for (const [name, value] of url.searchParams) {
      if (!okParam(name, value)) return false;
    }
    return true;
  }

  function initialize() {
    if (!safePage() || !loaded) return;
    const fbq = window.fbq;
    if (!initialized) {
      // Meta documents the literal string 'false' before init to disable
      // automatic event logging. No advanced-matching user object is supplied.
      fbq('set', 'autoConfig', 'false', config.pixelId);
      fbq('init', config.pixelId);
      initialized = true;
    }
    if (!sent) {
      fbq('track', 'PageView');
      sent = true;
    }
  }

  function start() {
    if (!safePage()) return;
    if (loaded) { initialize(); return; }
    if (loading) return;
    loading = true;
    if (!window.fbq) {
      const fbq = window.fbq = function () {
        if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
        else fbq.queue.push(arguments);
      };
      if (!window._fbq) window._fbq = fbq;
      fbq.push = fbq;
      fbq.loaded = true;
      fbq.version = '2.0';
      fbq.queue = [];
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    script.referrerPolicy = 'strict-origin';
    script.onload = () => {
      loaded = true;
      loading = false;
      initialize(); // Recheck the URL after the asynchronous download.
    };
    script.onerror = () => { loading = false; };
    document.head.appendChild(script);
  }

  // Conversion for Meta ads: only 'Contact', only on the finder, never with parameters.
  window.ukMetaTrack = (name) => {
    if (name !== 'Contact' || !initialized || !safePage()) return;
    if (!FINDER.includes(location.pathname)) return;
    window.fbq('track', 'Contact');
  };

  // The site owner requested automatic loading without a consent interface.
  // Do not manufacture a visitor choice or write consent records.
  cleanFinderUrl();
  start();
})();
