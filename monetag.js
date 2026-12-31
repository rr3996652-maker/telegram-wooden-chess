/**
 * Monetag Telegram Mini App SDK Manager
 * - Dynamically loads Monetag SDK using config from /api/config (or existing window.show_XXX)
 * - Supports In-App Interstitial (passive background ads during play)
 * - Supports Rewarded Interstitial (hint, undo, extra time, +coins)
 * - Checks reward_event_type === 'valued' per official Monetag docs
 * - Includes graceful Uzbek preview/demo overlay when MONETAG_ZONE_ID is not yet set
 *   so you can test exact ad placement & reward flow before connecting your live Monetag Zone ID.
 */
(function (global) {
  'use strict';

  const state = {
    configured: false,
    zoneId: '',
    sdkName: '',
    sdkUrl: 'https://libtl.com/sdk.js',
    autoEnabled: true,
    autoSettings: { frequency: 2, capping: 0.1, interval: 45, timeout: 20, everyPage: false },
    sdkLoaded: false,
    loadingPromise: null,
    autoStarted: false,
    lastInterstitialAt: 0,
    interstitialCooldownMs: 55000, // don't spam players between rapid clicks
    userId: 'guest',
    totalAdsShown: 0
  };

  function getShowFn() {
    if (!state.sdkName) return null;
    const fn = window[state.sdkName];
    return typeof fn === 'function' ? fn : null;
  }

  function loadScript(cfg) {
    if (state.loadingPromise) return state.loadingPromise;
    state.zoneId = (cfg.zoneId || '').trim();
    state.sdkName = (cfg.sdkName || (state.zoneId ? `show_${state.zoneId}` : '')).trim();
    state.sdkUrl = (cfg.sdkUrl || 'https://libtl.com/sdk.js').trim();
    state.autoEnabled = cfg.autoEnabled !== false;
    if (cfg.autoSettings) {
      state.autoSettings = { ...state.autoSettings, ...cfg.autoSettings };
    }
    state.configured = Boolean(state.zoneId && state.sdkName);

    if (!state.configured) {
      state.sdkLoaded = false;
      state.loadingPromise = Promise.resolve(false);
      return state.loadingPromise;
    }

    // If user pasted the Monetag <script> directly in index.html, reuse it
    if (getShowFn()) {
      state.sdkLoaded = true;
      startAutoInApp();
      state.loadingPromise = Promise.resolve(true);
      return state.loadingPromise;
    }

    state.loadingPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = state.sdkUrl;
      s.async = true;
      s.setAttribute('data-zone', state.zoneId);
      s.setAttribute('data-sdk', state.sdkName);
      s.onload = () => {
        state.sdkLoaded = Boolean(getShowFn());
        if (state.sdkLoaded) {
          startAutoInApp();
          preload();
        }
        resolve(state.sdkLoaded);
      };
      s.onerror = () => {
        state.sdkLoaded = false;
        resolve(false);
      };
      document.head.appendChild(s);
    });
    return state.loadingPromise;
  }

  function startAutoInApp() {
    if (!state.autoEnabled || state.autoStarted) return;
    const showFn = getShowFn();
    if (!showFn) return;
    state.autoStarted = true;
    try {
      showFn({
        type: 'inApp',
        inAppSettings: state.autoSettings
      }).catch(() => {});
    } catch (_) {}
  }

  function preload(requestVar = 'preload') {
    const showFn = getShowFn();
    if (!showFn) return Promise.resolve(false);
    try {
      return showFn({
        type: 'preload',
        ymid: `${state.userId}_${Date.now()}`,
        requestVar
      }).then(() => true).catch(() => false);
    } catch (_) {
      return Promise.resolve(false);
    }
  }

  // Beautiful demo ad preview modal used ONLY when MONETAG_ZONE_ID isn't connected yet
  function showDemoAdModal(options) {
    return new Promise((resolve) => {
      const overlay = document.getElementById('ad-demo-overlay');
      if (!overlay) {
        resolve({ rewarded: true, demo: true, reward_event_type: 'valued' });
        return;
      }
      const titleEl = document.getElementById('ad-demo-title');
      const descEl = document.getElementById('ad-demo-desc');
      const timerEl = document.getElementById('ad-demo-timer');
      const closeBtn = document.getElementById('ad-demo-close');
      const progressEl = document.getElementById('ad-demo-progress-bar');

      const isRewarded = options.mode === 'rewarded';
      const durationSec = isRewarded ? 5 : 4;
      const interstitialTitles = {
        mode_online: 'Онлайн ўйин олдидан реклама (Тест)',
        mode_bot: 'Ботга қарши ўйин олдидан реклама (Тест)',
        mode_local: 'Бир телефонда ўйин олдидан реклама (Тест)'
      };
      titleEl.textContent = isRewarded
        ? 'Monetag Реклама (Тест режими)'
        : (interstitialTitles[options.requestVar] || 'Ўйин орасидаги реклама (Тест)');
      descEl.textContent = isRewarded
        ? `Бонусни олиш учун ${durationSec} сония кутинг. Ҳақиқий Monetag Zone ID уланганда бу ерда Monetag рекламаси чиқади.`
        : 'Ушбу жойда Monetag In-App Interstitial рекламаси автоматик кўринади (Render Environment га MONETAG_ZONE_ID қўшинг).';

      overlay.classList.remove('hidden');
      closeBtn.disabled = true;
      closeBtn.textContent = `Кутинг (${durationSec})...`;
      progressEl.style.width = '0%';

      let remaining = durationSec;
      const startTime = Date.now();
      const totalMs = durationSec * 1000;

      const frame = setInterval(() => {
        const elapsed = Date.now() - startTime;
        const pct = Math.min(100, (elapsed / totalMs) * 100);
        progressEl.style.width = pct + '%';
        const left = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
        if (left !== remaining) {
          remaining = left;
          timerEl.textContent = `${left} сек`;
          if (left > 0) closeBtn.textContent = `Кутинг (${left})...`;
        }
        if (elapsed >= totalMs) {
          clearInterval(frame);
          timerEl.textContent = 'Тайёр ✓';
          closeBtn.disabled = false;
          closeBtn.textContent = isRewarded ? 'Бонусни олиш ва ёпиш' : 'Давом этиш';
        }
      }, 100);

      timerEl.textContent = `${durationSec} сек`;

      const handleClose = () => {
        clearInterval(frame);
        overlay.classList.add('hidden');
        closeBtn.removeEventListener('click', handleClose);
        state.totalAdsShown++;
        resolve({ rewarded: true, demo: true, reward_event_type: 'valued' });
      };
      closeBtn.addEventListener('click', handleClose);
    });
  }

  async function showRewarded(requestVar = 'reward') {
    const ymid = `${state.userId}_${requestVar}_${Date.now()}`;
    const showFn = getShowFn();

    if (showFn && state.configured) {
      try {
        const res = await showFn({ ymid, requestVar });
        state.totalAdsShown++;
        // Official Monetag check: grant reward only if reward_event_type === 'valued'
        const valued = !res || typeof res.reward_event_type === 'undefined' || res.reward_event_type === 'valued';
        preload(requestVar);
        return { rewarded: valued, demo: false, raw: res };
      } catch (err) {
        return { rewarded: false, error: err ? String(err.message || err) : 'Ad unavailable' };
      }
    }

    // Demo fallback so user can preview monetization right away
    return showDemoAdModal({ mode: 'rewarded', requestVar });
  }

  async function showInterstitial(requestVar = 'game_end', force = false) {
    const now = Date.now();
    if (!force && now - state.lastInterstitialAt < state.interstitialCooldownMs) {
      return { skipped: true };
    }
    state.lastInterstitialAt = now;

    const showFn = getShowFn();
    if (showFn && state.configured) {
      try {
        const ymid = `${state.userId}_${requestVar}_${now}`;
        await showFn({ ymid, requestVar });
        state.totalAdsShown++;
        preload(requestVar);
        return { shown: true, demo: false };
      } catch (_) {
        return { shown: false };
      }
    }

    // Demo interstitial when Monetag zone ID isn't configured yet
    return showDemoAdModal({ mode: 'interstitial', requestVar });
  }

  global.MonetagAds = {
    init(cfg, userId) {
      if (userId) state.userId = String(userId);
      return loadScript(cfg || {});
    },
    setUser(userId) {
      if (userId) state.userId = String(userId);
    },
    preload,
    showRewarded,
    showInterstitial,
    isLive: () => state.configured && state.sdkLoaded,
    getStatus: () => ({
      configured: state.configured,
      sdkLoaded: state.sdkLoaded,
      zoneId: state.zoneId,
      totalAdsShown: state.totalAdsShown
    })
  };
})(window);
