// DevTools — sidebar menu + i18n + theme
(function () {
  const STORAGE_LANG = "devtools_lang";
  const STORAGE_THEME = "devtools_theme";
  const STORAGE_MENU = "devtools_menu_collapsed";
  const STORAGE_FAVORITES = "devtools_favorites";
  const STORAGE_RECENT = "devtools_recent_tools";
  const STORAGE_HANDOFF = "devtools_handoff_payload";
  const STORAGE_ANONYMOUS_ID = "devtools_anonymous_id";
  const APP_ASSET_VERSION = new URL(document.currentScript.src, window.location.href).searchParams.get("v") || "0";
  window.__toolAssetUrl = function (path) { return path + "?v=" + encodeURIComponent(APP_ASSET_VERSION); };
  window.__toolFacts = function (rows) {
    var list = document.createElement("dl");
    list.className = "local-tool-facts";
    rows.forEach(function ([label, value]) {
      var row = document.createElement("div");
      var term = document.createElement("dt");
      var detail = document.createElement("dd");
      term.textContent = label;
      detail.textContent = value || "—";
      row.append(term, detail);
      list.append(row);
    });
    return list;
  };
  let siteUrl = "https://dev.tools24.uk";

  let locale = {};
  let currentLang = localStorage.getItem(STORAGE_LANG) || "zh-CN";
  let currentTheme = localStorage.getItem(STORAGE_THEME) || "dark";
  let visitCountValue = null;
  let visitCountUnavailable = false;
  let strictLocalDeviceSession = false;
  let visitToken = null;

  function isLocalDevelopmentHost() {
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
  }

  function loadFavorites() {
    try {
      var stored = JSON.parse(localStorage.getItem(STORAGE_FAVORITES));
      if (!Array.isArray(stored)) return [];
      return stored.filter(function (toolId, index) {
        return stored.indexOf(toolId) === index && menuItems.some(function (item) {
          return item.id === toolId && item.id !== "home" && !item.hidden;
        });
      });
    } catch (e) {
      return [];
    }
  }
  function loadRecentTools() {
    try {
      var stored = JSON.parse(localStorage.getItem(STORAGE_RECENT));
      if (!Array.isArray(stored)) return [];
      return stored.filter(function (toolId, index) {
        return stored.indexOf(toolId) === index && menuItems.some(function (item) {
          return item.id === toolId && item.id !== "home" && !item.hidden;
        });
      }).slice(0, 6);
    } catch (e) {
      return [];
    }
  }
  function recordRecentTool(toolId) {
    if (!toolId || toolId === "home") return;
    if (menuItems.length && !menuItems.some(function (item) { return item.id === toolId && !item.hidden; })) return;
    try {
      var stored = JSON.parse(localStorage.getItem(STORAGE_RECENT));
      var list = Array.isArray(stored) ? stored.filter(function (id) { return id && id !== toolId && id !== "home"; }) : [];
      list.unshift(toolId);
      localStorage.setItem(STORAGE_RECENT, JSON.stringify(list.slice(0, 6)));
    } catch (e) { /* storage unavailable */ }
  }
  function clearRecentTools() {
    try { localStorage.removeItem(STORAGE_RECENT); } catch (e) { /* storage unavailable */ }
  }
  window.__openToolWithPayload = function (toolId, payload) {
    try {
      sessionStorage.setItem(STORAGE_HANDOFF, JSON.stringify({ toolId: toolId, payload: payload, ts: Date.now() }));
    } catch (e) { /* sessionStorage unavailable */ }
    selectMenu(toolId);
  };
  window.__consumeToolPayload = function (toolId) {
    try {
      var raw = sessionStorage.getItem(STORAGE_HANDOFF);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.toolId !== toolId) return null;
      sessionStorage.removeItem(STORAGE_HANDOFF);
      if (Date.now() - Number(parsed.ts || 0) > 120000) return null;
      return parsed.payload;
    } catch (e) {
      return null;
    }
  };
  function toggleFavorite(toolId) {
    var favorites = loadFavorites();
    var index = favorites.indexOf(toolId);
    if (index === -1) favorites.push(toolId);
    else favorites.splice(index, 1);
    localStorage.setItem(STORAGE_FAVORITES, JSON.stringify(favorites));
    renderMenu();
    if (activeMenuId === "home") {
      var count = document.querySelector(".home-tab-count");
      if (count) count.textContent = favorites.length;
      if (currentHomeTab === "favorites") renderHomePanel(document.getElementById("content"), { tab: "favorites" });
    }
    showCopyToast(t(index === -1 ? "welcome.favoriteAdded" : "welcome.favoriteRemoved"));
  }
  function postGlobalClick(toolId) {
    if (toolId === "home" || strictLocalDeviceSession || isLocalDevelopmentHost()) return;
    fetch("/api/tool-click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign(trafficEvidence(), { tool_id: toolId })),
    }).catch(function () {}); // fire-and-forget
  }

  function getAnonymousId() {
    var id = localStorage.getItem(STORAGE_ANONYMOUS_ID);
    if (id) return id;
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      id = window.crypto.randomUUID();
    } else {
      id = "anon-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
    }
    localStorage.setItem(STORAGE_ANONYMOUS_ID, id);
    return id;
  }

  function trafficEvidence() {
    let anonymousId = null;
    try { anonymousId = getAnonymousId(); } catch (_) { /* Storage may be disabled. */ }
    return {
      anonymous_id: anonymousId,
      visit_token: visitToken,
      page: window.location.pathname,
      webdriver: navigator.webdriver === true,
    };
  }

  function observeEngagement() {
    if (!visitToken) return;
    const controller = new AbortController();
    let interacted = false;
    let ready = false;
    function sendIfReady() {
      if (isStrictLocalRoute()) { controller.abort(); return; }
      if (!ready || !interacted || document.visibilityState !== "visible") return;
      controller.abort();
      fetch("/api/visits/engagement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign(trafficEvidence(), { interacted: true })),
      }).catch(function () {});
    }
    function onInput(event) {
      if (!event.isTrusted) return;
      interacted = true;
      sendIfReady();
    }
    ["pointerdown", "keydown", "touchstart"].forEach(function (type) {
      document.addEventListener(type, onInput, { passive: true, signal: controller.signal });
    });
    document.addEventListener("visibilitychange", sendIfReady, { signal: controller.signal });
    setTimeout(function () { ready = true; sendIfReady(); }, 11000);
    setTimeout(function () { controller.abort(); }, 25 * 60 * 1000);
  }

  // ── 菜单定义 ──
  let menuItems = [];

  let toolScripts = {};
  const toolScriptPromises = {};

  function loadToolScript(toolId) {
    var config = toolScripts[toolId];
    if (!config || window[config[0]]) return Promise.resolve();
    if (toolScriptPromises[toolId]) return toolScriptPromises[toolId];
    toolScriptPromises[toolId] = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = config[1];
      script.onload = function () {
        if (window[config[0]]) resolve();
        else {
          delete toolScriptPromises[toolId];
          reject(new Error("Loaded " + config[1] + " without global " + config[0]));
        }
      };
      script.onerror = function () {
        delete toolScriptPromises[toolId];
        reject(new Error("Failed to load " + config[1]));
      };
      document.head.appendChild(script);
    });
    return toolScriptPromises[toolId];
  }

  let seoMeta = {};
  let toolGuides = {};
  let toolSubpageGuides = {};

  function loadToolManifest() {
    return fetch("/api/tool-manifest?v=" + encodeURIComponent(APP_ASSET_VERSION))
      .then(function (response) {
        if (!response.ok) throw new Error("HTTP " + response.status);
        return response.json();
      })
      .then(function (manifest) {
        siteUrl = manifest.siteUrl;
        menuItems = [{ id: "home", icon: "home", i18n: "menu.home", processing: "local" }].concat(
          manifest.tools.map(function (tool) {
            return { id: tool.id, icon: tool.icon, i18n: tool.i18n, processing: tool.processing, hidden: tool.hidden, indexable: tool.indexable };
          })
        );
        toolScripts = {};
        seoMeta = { "zh-CN": { home: manifest.homeSeo["zh-CN"] }, en: { home: manifest.homeSeo.en } };
        toolGuides = {};
        toolSubpageGuides = {};
        manifest.tools.forEach(function (tool) {
          if (tool.script && tool.global) toolScripts[tool.id] = [tool.global, tool.script];
          if (tool.seo) {
            seoMeta["zh-CN"][tool.id] = tool.seo["zh-CN"];
            seoMeta.en[tool.id] = tool.seo.en;
          }
          if (tool.guide) toolGuides[tool.id] = tool.guide;
          if (tool.subpageGuides) toolSubpageGuides[tool.id] = tool.subpageGuides;
        });
      });
  }

  // ── SVG 图标库 ──
  const icons = {
    home: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
    json: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1"/><path d="M8 12h8"/><path d="M12 4v12"/></svg>',
    chart: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19V9"/><path d="M10 19V5"/><path d="M16 19v-7"/><path d="M22 19V3"/><path d="M2 19h22"/></svg>',
    "function": '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16"/><path d="M5 16c2.5 0 3.7-2.5 5-7s2.5-6 5-6"/><path d="M13 10c1.1 3.7 2.7 6 6 6"/></svg>',
    clock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    ruler: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.3 8.7 8.7 21.3a2.4 2.4 0 0 1-3.4 0l-2.6-2.6a2.4 2.4 0 0 1 0-3.4L15.3 2.7a2.4 2.4 0 0 1 3.4 0l2.6 2.6a2.4 2.4 0 0 1 0 3.4Z"/><path d="m7.5 13.5 3 3M10.5 10.5l3 3M13.5 7.5l3 3M16.5 4.5l3 3"/></svg>',
    palette: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 0-4H12a1.5 1.5 0 0 1 0-3h3a6 6 0 0 0 0-12h-3Z"/><circle cx="7.5" cy="10.5" r="1"/><circle cx="9.5" cy="6.5" r="1"/><circle cx="14" cy="6" r="1"/></svg>',
    fill: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 13.8a2 2 0 0 0 0-2.8Z"/><path d="m5 2 5 5"/><path d="M2 13h15"/><path d="M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z"/></svg>',
    code: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
    diff: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>',
    lock: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
    shield: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    android: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="12" y1="8" x2="12" y2="16"/></svg>',
    flutter: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 3 19 3 11 15"/><polyline points="5 13 11 21 19 9"/><polyline points="5 13 19 3"/></svg>',
    ios: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="3"/><line x1="12" y1="18" x2="12" y2="18.01"/></svg>',
    qr: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><line x1="14" y1="14" x2="21" y2="14"/><line x1="17.5" y1="14" x2="17.5" y2="21"/><line x1="14" y1="17.5" x2="21" y2="17.5"/></svg>',
    terminal: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    console: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="16" rx="2"/><path d="M6 9l2 2-2 2"/><line x1="12" y1="13" x2="16" y2="13"/></svg>',
    ai: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a4 4 0 0 1 4 4v1.5h.5A2.5 2.5 0 0 1 19 10v1.5a2.5 2.5 0 0 1-2 2.45V14a4 4 0 0 1-4 4h-1.5a2.5 2.5 0 0 1-2.45-2H7.5A2.5 2.5 0 0 1 5 13.5V12a4 4 0 0 1 2.4-3.6"/><circle cx="9" cy="9.5" r="1"/><circle cx="15" cy="9.5" r="1"/><path d="M9 13c.83 1.19 2 1.5 3 1.5s2.17-.31 3-1.5"/></svg>',
    translate: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l4 4-4 4"/><path d="M19 8l-4 4 4 4"/><line x1="12" y1="4" x2="12" y2="20"/></svg>',
    git: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M12 8v7"/><path d="M6 16h12"/></svg>',
    docker: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>',
    kubernetes: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>',
    file: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>',
    star: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    md: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/></svg>',
    dollar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    link: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    "map-pin": '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    target: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>',
    balls: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="9" r="4"/><circle cx="16.5" cy="7" r="2.5"/><circle cx="15.5" cy="16" r="4.5"/><path d="M9.5 12.7 12 14M12 7.8l2-.4"/></svg>',
    bike: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m5 17 4-8 4 8h6l-4-9h-3M9 9h4M10 6h3"/></svg>',
    book: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  };

  function localeToPrefix(lang) {
    return lang === "en" ? "en" : "zh";
  }

  function prefixToLocale(prefix) {
    return prefix === "en" ? "en" : "zh-CN";
  }

  var HOME_TAB_IDS = ["favorites", "categories", "recommended"];
  var currentHomeTab = "categories";

  function buildPathForHomeTab(tab, lang) {
    var prefix = localeToPrefix(lang || currentLang);
    var normalizedTab = HOME_TAB_IDS.indexOf(tab) !== -1 ? tab : "categories";
    return "/" + prefix + "/" + normalizedTab;
  }

  function buildPathForMenu(menuId, lang) {
    var prefix = localeToPrefix(lang || currentLang);
    return menuId === "home" ? buildPathForHomeTab("categories", lang) : "/" + prefix + "/tool/" + menuId;
  }

  function syncLanguageUi(lang) {
    currentLang = lang;
    localStorage.setItem(STORAGE_LANG, currentLang);
    document.documentElement.lang = currentLang;
    var langSelect = document.getElementById("lang-select");
    if (langSelect) langSelect.value = currentLang;
  }

  function renderVisitCount() {
    var el = document.getElementById("settings-visit-count");
    if (!el) return;
    var label = (locale.settings && locale.settings.visitCount) || "访问次数：";
    if (visitCountValue !== null) {
      el.textContent = label + formatCount(visitCountValue);
      return;
    }
    if (visitCountUnavailable) {
      var unavailable = (locale.settings && locale.settings.visitCountUnavailable) || "暂不可用";
      el.textContent = label + unavailable;
      return;
    }
    el.textContent = label + "⋯";
  }

  async function loadVisitCount() {
    try {
      const res = await fetch("/api/visits");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!data || typeof data.count !== "number") throw new Error("Invalid visit count payload");
      visitCountValue = data.count;
      visitCountUnavailable = false;
    } catch (err) {
      visitCountValue = null;
      visitCountUnavailable = true;
      console.warn("Failed to load visit count:", err);
    }
    renderVisitCount();
  }

  async function incrementVisitCount() {
    if (isLocalDevelopmentHost()) return visitCountValue;
    try {
      try {
        const proofResponse = await fetch("/api/visits?diagnostics=1", { cache: "no-store" });
        if (proofResponse.ok) visitToken = (await proofResponse.json()).visit_token || null;
      } catch (_) { /* Counters also accept cached older clients without a proof. */ }
      const res = await fetch("/api/visits/increment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(trafficEvidence()),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!data || typeof data.count !== "number") throw new Error("Invalid visit increment payload");
      visitCountValue = data.count;
      visitCountUnavailable = false;
      renderVisitCount();
      observeEngagement();
      return data.count;
    } catch (err) {
      console.warn("Failed to increment visit count:", err);
      return null;
    }
  }

  async function applyLanguageAndRender(lang, options) {
    options = options || {};
    await loadLocale(lang);
    await manifestReady;
    syncLanguageUi(currentLang);
    if (options.path) {
      history.replaceState(options.state || history.state, "", options.path);
    }
    updateSeo();
    renderMenu();
    renderContent();
    renderVisitCount();
  }

  // ── locale ──
  async function loadLocale(lang) {
    try {
      const res = await fetch(`/locales/${lang}.json?v=${encodeURIComponent(APP_ASSET_VERSION)}`);
      locale = await res.json();
      window.__locale = locale;
      window.__t = t;
      syncLanguageUi(lang);
      applyLocale();
      renderVisitCount();
    } catch (e) {
      console.warn("Failed to load locale:", lang, e);
    }
  }

  function t(key) {
    return key.split(".").reduce((o, k) => (o || {})[k], locale) || key;
  }

  function applyLocale() {
    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      const text = t(key);
      if (text) el.textContent = text;
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      const key = el.getAttribute("data-i18n-placeholder");
      el.placeholder = t(key);
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach(el => {
      const key = el.getAttribute("data-i18n-aria-label");
      el.setAttribute("aria-label", t(key));
    });
    if (document.getElementById("sidebar") && document.getElementById("sidebar").dataset.state) {
      applySidebarState(document.getElementById("sidebar").dataset.state);
    }
  }

  function ensureAccessibleControlNames(root) {
    var scope = root || document;
    var controls = Array.from(scope.querySelectorAll("input:not([type=hidden]), select, textarea"));
    if (scope.matches && scope.matches("input:not([type=hidden]), select, textarea")) controls.unshift(scope);
    controls.forEach(function (control) {
      if (control.getAttribute("aria-label") || control.getAttribute("aria-labelledby") || (control.labels && control.labels.length)) return;
      var fallback = control.getAttribute("placeholder") || control.getAttribute("title");
      if (!fallback && control.tagName === "SELECT") {
        var option = control.options && control.options[control.selectedIndex];
        fallback = option && option.textContent.trim();
      }
      if (!fallback) {
        var region = control.closest(".settings-section, .tool-panel, .b64-panel, .jt-panel, section, form");
        var heading = region && region.querySelector("label, h2, h3, legend");
        fallback = heading && heading.textContent.trim();
      }
      if (fallback) control.setAttribute("aria-label", fallback);
    });
  }

  var accessibleNamesObserver = new MutationObserver(function (records) {
    records.forEach(function (record) {
      record.addedNodes.forEach(function (node) {
        if (node.nodeType === 1) ensureAccessibleControlNames(node);
      });
    });
  });
  accessibleNamesObserver.observe(document.getElementById("content"), { childList: true, subtree: true });
  ensureAccessibleControlNames(document);

  // ── theme ──
  function applyTheme(theme) {
    currentTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_THEME, theme);
  }

  // ── 菜单渲染 ──
  let activeMenuId = "home";

  function renderMenu() {
    const list = document.getElementById("menu-list");
    const query = normalizeHomeSearch(document.getElementById("menu-search").value);
    var items = menuItems.filter(function (item) { return !item.hidden; });
    var favorites = loadFavorites();
    list.innerHTML = items
      .map(item => {
        const label = t(item.i18n);
        const hidden = query && !matchesToolName(item, query) ? " hidden" : "";
        const active = item.id === activeMenuId ? " active" : "";
        var href = buildPathForMenu(item.id, currentLang);
        var favoriteButton = item.id === "home" ? "" : '<button class="menu-favorite' + (favorites.indexOf(item.id) !== -1 ? ' active' : '') + '" type="button" data-favorite-id="' + item.id + '" title="' + t(favorites.indexOf(item.id) !== -1 ? "welcome.removeFavorite" : "welcome.addFavorite") + '" aria-label="' + t(favorites.indexOf(item.id) !== -1 ? "welcome.removeFavorite" : "welcome.addFavorite") + '">' + icons.star + '</button>';
        var processingIndicator = item.processing === "server"
          ? '<span class="menu-processing menu-processing-server" title="' + (currentLang === "en" ? "Uses server processing" : "使用服务端处理") + '">' + (currentLang === "en" ? "Cloud" : "云端") + '</span>'
          : item.processing === "hybrid"
            ? '<span class="menu-processing menu-processing-hybrid" title="' + (currentLang === "en" ? "Uses hybrid processing" : "使用混合处理") + '">' + (currentLang === "en" ? "Hybrid" : "混合") + '</span>'
            : "";
        return `<div class="menu-row${hidden}" data-menu-id="${item.id}">
          <a class="menu-item${active}" href="${href}" data-id="${item.id}" title="${label}">
            ${icons[item.icon]}<span class="menu-label">${label}</span>${processingIndicator}
          </a>${favoriteButton}
        </div>`;
      }).join("");

    // bind clicks
    list.querySelectorAll(".menu-item").forEach(link => {
      link.addEventListener("click", function (e) {
        e.preventDefault();
        selectMenu(this.dataset.id);
      });
    });
    list.querySelectorAll(".menu-favorite").forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        toggleFavorite(this.dataset.favoriteId);
      });
    });
  }

  function selectMenu(id, path = buildPathForMenu(id, currentLang)) {
    closeMobileMenu(false);
    recordRecentTool(id);
    var next = new URL(path, location.href);
    if (id !== "home" && activeMenuId === id && next.href === location.href) return;
    if (window.isStrictLocalToolRoute(next.pathname) !== strictLocalDeviceSession || (strictLocalDeviceSession && id !== activeMenuId)) {
      // Cross the document boundary so the policy and analytics match the tool.
      window.location.assign(path);
      return;
    }
    window.__toolSubpage = null;
    if (id === "home") currentHomeTab = "categories";
    history.pushState(id === "home" ? { menuId: id, homeTab: currentHomeTab } : { menuId: id }, "", path);
    activeMenuId = id;
    postGlobalClick(id);
    updateSeo();
    renderMenu();
    renderContent();
  }

  // 浏览器前进/后退
  window.addEventListener("popstate", function () {
    var routed = routeFromPath();
    if (window.isStrictLocalToolRoute() !== strictLocalDeviceSession) {
      window.location.reload();
      return;
    }
    activeMenuId = routed.menuId;
    currentHomeTab = routed.homeTab || "categories";
    window.__toolSubpage = routed.subpage || null;
    if (routed.lang) {
      applyLanguageAndRender(routed.lang);
      return;
    }
    updateSeo();
    renderMenu();
    renderContent();
    renderVisitCount();
  });

  function routeFromPath() {
    var subpageMatch = location.pathname.match(/^\/(zh|en)\/(converter|flutter|android|ios|linux|image|uuid|json|color|fileinfo|markdown|unitconvert|encoder)\/([\w-]+)$/);
    if (subpageMatch) return { lang: prefixToLocale(subpageMatch[1]), menuId: subpageMatch[2], subpage: subpageMatch[3] };
    var m = location.pathname.match(/^\/(zh|en)\/tool\/([\w-]+)$/);
    if (m) return { lang: prefixToLocale(m[1]), menuId: m[2] };
    var homeTabMatch = location.pathname.match(/^\/(zh|en)\/(favorites|categories|recommended)\/?$/);
    if (homeTabMatch) return { lang: prefixToLocale(homeTabMatch[1]), menuId: "home", homeTab: homeTabMatch[2] };
    var m2 = location.pathname.match(/^\/(zh|en)\/?$/);
    if (m2) return { lang: prefixToLocale(m2[1]), menuId: "home", homeTab: "categories" };
    return { lang: null, menuId: "home", homeTab: "categories" };
  }

  // ── global copy toast (top-center pill, auto-fade) ──
  function showCopyToast(msg) {
    var toast = document.createElement("div");
    toast.className = "copy-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.setAttribute("aria-atomic", "true");
    toast.textContent = msg || "✓ 已复制";
    document.body.appendChild(toast);
    setTimeout(function () { toast.classList.add("copy-toast-visible"); }, 10);
    setTimeout(function () { toast.classList.remove("copy-toast-visible"); }, 1800);
    setTimeout(function () { toast.remove(); }, 2200);
  }
  window.showCopyToast = showCopyToast;

  // ── 右侧内容 ──
  function renderContent() {
    if (activeMenuId !== "device" && typeof DeviceTool !== "undefined" && DeviceTool.deactivate) DeviceTool.deactivate();
    if (activeMenuId !== "diff" && typeof DiffTool !== "undefined" && DiffTool.deactivate) DiffTool.deactivate();
    if (activeMenuId !== "visualization" && typeof VisualizationTool !== "undefined" && VisualizationTool.deactivate) VisualizationTool.deactivate();
    if (activeMenuId !== "function" && typeof FunctionTool !== "undefined" && FunctionTool.deactivate) FunctionTool.deactivate();
    if (activeMenuId !== "ball-game" && typeof BallGameTool !== "undefined" && BallGameTool.deactivate) BallGameTool.deactivate();
    if (activeMenuId !== "predator-game" && typeof PredatorGameTool !== "undefined" && PredatorGameTool.deactivate) PredatorGameTool.deactivate();
    if (activeMenuId !== "cycle-game" && typeof CycleGameTool !== "undefined" && CycleGameTool.deactivate) CycleGameTool.deactivate();
    if (activeMenuId !== "war-game" && typeof WarGameTool !== "undefined" && WarGameTool.deactivate) WarGameTool.deactivate();
    if (activeMenuId !== "life-sim" && typeof LifeSimTool !== "undefined") LifeSimTool.deactivate();
    if (activeMenuId !== "fish-game" && typeof FishGameTool !== "undefined" && FishGameTool.deactivate) FishGameTool.deactivate();
    if (activeMenuId !== "pelican-bike" && typeof PelicanBikeTool !== "undefined" && PelicanBikeTool.deactivate) PelicanBikeTool.deactivate();
    if (activeMenuId !== "super-mario" && typeof SuperMarioTool !== "undefined" && SuperMarioTool.deactivate) SuperMarioTool.deactivate();
    if (activeMenuId !== "math-curiosities" && typeof MathCuriositiesTool !== "undefined" && MathCuriositiesTool.deactivate) MathCuriositiesTool.deactivate();
    if (activeMenuId !== "mindmap" && typeof MindmapTool !== "undefined" && MindmapTool.deactivate) MindmapTool.deactivate();
    if (activeMenuId !== "literacy" && typeof LiteracyTool !== "undefined" && LiteracyTool.deactivate) LiteracyTool.deactivate();
    if (activeMenuId !== "color" && typeof ColorTool !== "undefined" && ColorTool.deactivate) ColorTool.deactivate();
    if (activeMenuId !== "timestamp" && typeof TimestampTool !== "undefined" && TimestampTool.deactivate) TimestampTool.deactivate();
    if (activeMenuId !== "qrcode" && typeof QrcodeTool !== "undefined" && QrcodeTool.deactivate) QrcodeTool.deactivate();
    if (activeMenuId !== "image" && typeof ImageTool !== "undefined" && ImageTool.deactivate) ImageTool.deactivate();
    Object.entries(toolScripts).forEach(function (entry) {
      var toolId = entry[0];
      var globalName = entry[1] && entry[1][0];
      if (toolId !== activeMenuId && globalName && window[globalName] && typeof window[globalName].deactivate === "function") {
        window[globalName].deactivate();
      }
    });
    const el = document.getElementById("content");
    if (activeMenuId !== "home") {
      var headerToolId = activeMenuId;
      setTimeout(function () { renderToolPageHeader(el, headerToolId); }, 0);
    }
    if (activeMenuId === "home") {
      var favoriteIds = loadFavorites();
      var homeState = { tab: currentHomeTab, category: "all", query: "" };
      var initialQuery = new URLSearchParams(location.search).get("q") || "";
      if (initialQuery.trim()) {
        homeState.tab = "categories";
        homeState.query = initialQuery;
      }
      el.innerHTML = `
        <div class="home-page">
          <header class="home-hero">
            <div class="home-mark" aria-hidden="true">${icons.code}</div>
            <div>
              <h1>DevTools</h1>
              <p data-i18n="welcome.desc">50+ 个免费开发工具，无需登录，优先在浏览器本地处理</p>
            </div>
          </header>
          <label class="home-search" for="home-search">
            <span class="home-search-icon" aria-hidden="true">${icons.search || '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>'}</span>
            <input id="home-search" type="search" data-i18n-placeholder="welcome.searchPlaceholder" data-i18n-aria-label="welcome.searchLabel" autocomplete="off">
            <kbd>/</kbd>
          </label>
          <div class="home-trust-row">
            <span class="home-trust-local" data-i18n="welcome.localFirst">✓ 默认本地处理</span>
            <span data-i18n="welcome.free">免费使用</span>
            <span data-i18n="welcome.noLogin">无需登录</span>
            <span data-i18n="welcome.toolCount">44+ 个工具</span>
            <a href="https://github.com/scsfwgy/dev_tools" target="_blank" rel="noopener noreferrer"><svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0016 8c0-4.42-3.58-8-8-8z"/></svg><span data-i18n="welcome.openSource">代码开源</span></a>
          </div>
          <div class="home-tabs" role="tablist" aria-label="${t("welcome.homeSections")}">
            <a class="home-tab" href="${buildPathForHomeTab("favorites", currentLang)}" role="tab" data-home-tab="favorites" aria-controls="home-tab-panel">
              <span data-i18n="welcome.favorites">${t("welcome.favorites")}</span><span class="home-tab-count">${favoriteIds.length}</span>
            </a>
            <a class="home-tab" href="${buildPathForHomeTab("categories", currentLang)}" role="tab" data-home-tab="categories" aria-controls="home-tab-panel" data-i18n="welcome.categories">${t("welcome.categories")}</a>
            <a class="home-tab" href="${buildPathForHomeTab("recommended", currentLang)}" role="tab" data-home-tab="recommended" aria-controls="home-tab-panel" data-i18n="welcome.recommended">${t("welcome.recommended")}</a>
          </div>
          <section id="home-tab-panel" class="home-tab-panel" role="tabpanel"></section>
        </div>`;
      renderHomePanel(el, homeState);
      var homeSearch = document.getElementById("home-search");
      if (initialQuery) homeSearch.value = initialQuery;
      homeSearch.addEventListener("input", function () {
        homeState.query = this.value;
        if (homeState.query.trim()) {
          homeState.tab = "categories";
          if (currentHomeTab !== "categories") {
            currentHomeTab = "categories";
            history.replaceState({ menuId: "home", homeTab: currentHomeTab }, "", buildPathForHomeTab(currentHomeTab, currentLang));
          }
          homeState.category = "all";
        }
        renderHomePanel(el, homeState);
      });
      homeSearch.addEventListener("keydown", function (event) {
        if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
          var firstResult = el.querySelector("#home-tab-panel .home-tool-card");
          if (firstResult) firstResult.click();
        }
      });
      el.querySelectorAll(".home-tab").forEach(function (tabButton) {
        tabButton.addEventListener("click", function (event) {
          event.preventDefault();
          homeState.tab = this.dataset.homeTab;
          currentHomeTab = homeState.tab;
          history.pushState({ menuId: "home", homeTab: currentHomeTab }, "", buildPathForHomeTab(currentHomeTab, currentLang));
          homeState.query = "";
          homeSearch.value = "";
          updateSeo();
          renderHomePanel(el, homeState);
        });
        tabButton.addEventListener("keydown", function (event) {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          var tabButtons = Array.from(el.querySelectorAll(".home-tab"));
          var currentIndex = tabButtons.indexOf(this);
          var delta = event.key === "ArrowRight" ? 1 : -1;
          var nextIndex = (currentIndex + delta + tabButtons.length) % tabButtons.length;
          tabButtons[nextIndex].click();
          tabButtons[nextIndex].focus();
        });
      });
      applyLocale();
      var toolCountEl = el.querySelector('.home-trust-row [data-i18n="welcome.toolCount"]');
      var totalTools = allHomeTools().length;
      if (toolCountEl && totalTools > 0) {
        toolCountEl.textContent = currentLang === "en" ? (totalTools + " tools") : (totalTools + " 个工具");
      }
      return;
    }
    var scriptConfig = toolScripts[activeMenuId];
    if (scriptConfig && !window[scriptConfig[0]]) {
      var loadingToolId = activeMenuId;
      el.innerHTML = '<div class="content-loader"><div class="content-skel-icon"></div><div class="content-skel-bar" style="width:160px;height:22px;margin:0 auto 10px"></div></div>';
      loadToolScript(loadingToolId).then(function () {
        if (activeMenuId !== loadingToolId) return;
        try {
          renderContent();
        } catch (error) {
          console.error("[app] tool initialization failed:", loadingToolId, error);
          if (activeMenuId === loadingToolId) {
            el.innerHTML = '<div class="tool-placeholder"><h3>' + t("toolHeader.runtimeFailed") + '</h3></div>';
          }
        }
      }, function (error) {
        console.error("[app] tool script load failed:", loadingToolId, error);
        if (activeMenuId === loadingToolId) {
          el.innerHTML = '<div class="tool-placeholder"><h3>' + t("toolHeader.resourceLoadFailed") + '</h3></div>';
        }
      });
      return;
    }
    if (activeMenuId === "device" && typeof DeviceTool !== "undefined") {
      el.innerHTML = "";
      DeviceTool.init(el);
      return;
    }
    if (activeMenuId === "format" && typeof FormatTool !== "undefined") {
      el.innerHTML = "";
      FormatTool.init(el);
      return;
    }
    if (activeMenuId === "json" && typeof JsonTool !== "undefined") {
      el.innerHTML = "";
      JsonTool.init(el);
      return;
    }
    if (["subnet", "certificate"].includes(activeMenuId) && scriptConfig) {
      window[scriptConfig[0]].init(el);
      return;
    }
    if (activeMenuId === "visualization" && typeof VisualizationTool !== "undefined") {
      el.innerHTML = "";
      VisualizationTool.init(el);
      return;
    }
    if (activeMenuId === "function" && typeof FunctionTool !== "undefined") {
      el.innerHTML = "";
      FunctionTool.init(el);
      return;
    }
    if (activeMenuId === "timestamp" && typeof TimestampTool !== "undefined") {
      el.innerHTML = "";
      TimestampTool.init(el);
      return;
    }
    if (activeMenuId === "uuid" && typeof UuidTool !== "undefined") {
      el.innerHTML = "";
      UuidTool.init(el);
      return;
    }
    if (activeMenuId === "url" && typeof UrlTool !== "undefined") {
      el.innerHTML = "";
      UrlTool.init(el);
      return;
    }
    if (activeMenuId === "cron" && typeof CronTool !== "undefined") {
      el.innerHTML = "";
      CronTool.init(el);
      return;
    }
    if (activeMenuId === "unitconvert" && typeof UnitConvertTool !== "undefined") {
      el.innerHTML = "";
      UnitConvertTool.init(el);
      return;
    }
    if (activeMenuId === "color" && typeof ColorTool !== "undefined") {
      el.innerHTML = "";
      ColorTool.init(el);
      return;
    }
    if (activeMenuId === "regex" && typeof RegexTool !== "undefined") {
      el.innerHTML = "";
      RegexTool.init(el);
      return;
    }
    if (activeMenuId === "http" && typeof HttpTool !== "undefined") {
      el.innerHTML = "";
      HttpTool.init(el);
      return;
    }
    if (activeMenuId === "encoder" && typeof EncoderTool !== "undefined") {
      el.innerHTML = "";
      EncoderTool.init(el);
      return;
    }
    if (activeMenuId === "diff" && typeof DiffTool !== "undefined") {
      el.innerHTML = "";
      DiffTool.init(el);
      return;
    }
    if (activeMenuId === "text" && typeof TextTool !== "undefined") {
      el.innerHTML = "";
      TextTool.init(el);
      return;
    }
    if (activeMenuId === "tax" && typeof TaxTool !== "undefined") {
      el.innerHTML = "";
      TaxTool.init(el);
      return;
    }
    if (activeMenuId === "mortgage" && typeof MortgageTool !== "undefined") {
      el.innerHTML = "";
      MortgageTool.init(el);
      return;
    }
    if (activeMenuId === "exchange" && typeof ExchangeTool !== "undefined") {
      el.innerHTML = "";
      ExchangeTool.init(el);
      return;
    }
    if (activeMenuId === "focus" && typeof FocusTool !== "undefined") {
      el.innerHTML = "";
      FocusTool.init(el);
      return;
    }
    if (activeMenuId === "life-sim" && typeof LifeSimTool !== "undefined") {
      el.innerHTML = "";
      LifeSimTool.init(el);
      return;
    }
    if (activeMenuId === "ball-game" && typeof BallGameTool !== "undefined") {
      el.innerHTML = "";
      BallGameTool.init(el);
      return;
    }
    if (activeMenuId === "predator-game" && typeof PredatorGameTool !== "undefined") {
      el.innerHTML = "";
      PredatorGameTool.init(el);
      return;
    }
    if (activeMenuId === "cycle-game" && typeof CycleGameTool !== "undefined") {
      el.innerHTML = "";
      CycleGameTool.init(el);
      return;
    }
    if (activeMenuId === "war-game" && typeof WarGameTool !== "undefined") {
      el.innerHTML = "";
      WarGameTool.init(el);
      return;
    }
    if (activeMenuId === "fish-game" && typeof FishGameTool !== "undefined") {
      el.innerHTML = "";
      FishGameTool.init(el);
      return;
    }
    if (activeMenuId === "pelican-bike" && typeof PelicanBikeTool !== "undefined") {
      el.innerHTML = "";
      PelicanBikeTool.init(el);
      return;
    }
    if (activeMenuId === "super-mario" && typeof SuperMarioTool !== "undefined") {
      el.innerHTML = "";
      SuperMarioTool.init(el);
      return;
    }
    if (activeMenuId === "math-curiosities" && typeof MathCuriositiesTool !== "undefined") {
      el.innerHTML = "";
      MathCuriositiesTool.init(el);
      return;
    }
    if (activeMenuId === "mindmap" && typeof MindmapTool !== "undefined") {
      el.innerHTML = "";
      MindmapTool.init(el);
      return;
    }
    if (activeMenuId === "literacy" && typeof LiteracyTool !== "undefined") {
      el.innerHTML = "";
      LiteracyTool.init(el);
      return;
    }
    if (activeMenuId === "fileinfo" && typeof FileInfoTool !== "undefined") {
      el.innerHTML = "";
      FileInfoTool.init(el);
      return;
    }
    if (activeMenuId === "image" && typeof ImageTool !== "undefined") {
      el.innerHTML = "";
      ImageTool.init(el);
      return;
    }
    if (activeMenuId === "converter" && typeof ConverterTool !== "undefined") {
      el.innerHTML = "";
      ConverterTool.init(el);
      return;
    }
    if (activeMenuId === "git" && typeof GitTool !== "undefined") {
      el.innerHTML = "";
      GitTool.init(el);
      return;
    }
    if (activeMenuId === "translate" && typeof TranslateTool !== "undefined") {
      el.innerHTML = "";
      TranslateTool.init(el);
      return;
    }
    if (activeMenuId === "android" && typeof AndroidTool !== "undefined") {
      el.innerHTML = "";
      AndroidTool.init(el);
      return;
    }
    if (activeMenuId === "flutter" && typeof FlutterTool !== "undefined") {
      el.innerHTML = "";
      FlutterTool.init(el);
      return;
    }
    if (activeMenuId === "ios" && typeof IosTool !== "undefined") {
      el.innerHTML = "";
      IosTool.init(el);
      return;
    }
    if (activeMenuId === "ai" && typeof AiTool !== "undefined") {
      el.innerHTML = "";
      AiTool.init(el);
      return;
    }
    if (activeMenuId === "docker" && typeof DockerTool !== "undefined") {
      el.innerHTML = "";
      DockerTool.init(el);
      return;
    }
    if (activeMenuId === "kubernetes" && typeof KubernetesTool !== "undefined") {
      el.innerHTML = "";
      KubernetesTool.init(el);
      return;
    }
    if (activeMenuId === "curl" && typeof CurlTool !== "undefined") {
      el.innerHTML = "";
      CurlTool.init(el);
      return;
    }
    if (activeMenuId === "qrcode" && typeof QrcodeTool !== "undefined") {
      el.innerHTML = "";
      QrcodeTool.init(el);
      return;
    }
    if (activeMenuId === "crypto" && typeof CryptoTool !== "undefined") {
      el.innerHTML = "";
      CryptoTool.init(el);
      return;
    }
    if (activeMenuId === "markdown" && typeof MdTool !== "undefined") {
      el.innerHTML = "";
      MdTool.init(el);
      return;
    }
    if (activeMenuId === "content" && typeof ContentTool !== "undefined") {
      el.innerHTML = "";
      ContentTool.init(el);
      return;
    }
    if (activeMenuId === "jwt" && typeof JwtTool !== "undefined") {
      el.innerHTML = "";
      JwtTool.init(el);
      return;
    }
    if (activeMenuId === "wishes" && typeof WishTool !== "undefined") {
      el.innerHTML = "";
      WishTool.init(el);
      return;
    }
    if (activeMenuId === "area-search" && typeof AreaSearchTool !== "undefined") {
      el.innerHTML = "";
      AreaSearchTool.init(el);
      return;
    }
    if (activeMenuId === "history-events" && typeof HistoryEventsTool !== "undefined") {
      el.innerHTML = "";
      HistoryEventsTool.init(el);
      return;
    }
    if (scriptConfig && window[scriptConfig[0]] && typeof window[scriptConfig[0]].init === "function") {
      el.innerHTML = "";
      window[scriptConfig[0]].init(el);
      return;
    }
    const item = menuItems.find(m => m.id === activeMenuId);
    const label = item ? t(item.i18n) : activeMenuId;
    el.innerHTML = `
      <div class="tool-placeholder">
        ${icons[item.icon]}
        <h3>${label}</h3>
        <p data-i18n="tool.comingSoon">功能开发中...</p>
      </div>`;
    applyLocale();
  }

  var HOME_CATEGORIES = [
    { id: "all", tools: [] },
    { id: "development", tools: ["device", "json", "format", "regex", "url", "http", "curl", "cron", "subnet"] },
    { id: "encoding", tools: ["encoder", "uuid", "crypto", "jwt", "totp", "qrcode", "certificate"] },
    { id: "files", tools: ["text", "diff", "mindmap", "markdown", "image", "converter", "fileinfo"] },
    { id: "data", tools: ["visualization", "function", "timestamp", "unitconvert", "color", "exchange", "tax", "mortgage"] },
    { id: "reference", tools: ["linux", "git", "docker", "kubernetes", "ai", "android", "flutter", "ios"] },
    { id: "games", tools: ["literacy", "focus", "ball-game", "predator-game", "cycle-game", "war-game", "fish-game", "life-sim", "pelican-bike", "super-mario", "math-curiosities"] },
    { id: "everyday", tools: ["content", "translate", "area-search", "history-events"] }
  ];

  var HOME_RECOMMENDATIONS = [
    {
      id: "investing",
      items: [
        { titleKey: "welcome.recommendations.items.xiaohongshu.title", descriptionKey: "welcome.recommendations.items.xiaohongshu.description", domain: "xiaohongshu.com", url: "https://www.xiaohongshu.com/user/profile/64e95bd60000000001005b74" },
        { titleKey: "welcome.recommendations.items.svscholarX.title", descriptionKey: "welcome.recommendations.items.svscholarX.description", domain: "x.com", url: "https://x.com/SVScholar" },
        { titleKey: "welcome.recommendations.items.bilibili.title", descriptionKey: "welcome.recommendations.items.bilibili.description", domain: "bilibili.com", url: "https://space.bilibili.com/491004348" },
        { titleKey: "welcome.recommendations.items.qqqValue.title", descriptionKey: "welcome.recommendations.items.qqqValue.description", domain: "qqq.tools24.uk", url: "https://qqq.tools24.uk/zh/knowledge/value-investing" },
        { titleKey: "welcome.recommendations.items.qqqBuyStocks.title", descriptionKey: "welcome.recommendations.items.qqqBuyStocks.description", domain: "qqq.tools24.uk", url: "https://qqq.tools24.uk/zh/knowledge/how-to-buy-us-stocks" }
      ]
    },
    {
      id: "resources",
      items: [
        { titleKey: "welcome.recommendations.items.fmhy.title", descriptionKey: "welcome.recommendations.items.fmhy.description", domain: "fmhy.net", url: "https://fmhy.net" }
      ]
    },
    {
      id: "llm",
      items: [
        { titleKey: "welcome.recommendations.items.llmToken.title", descriptionKey: "welcome.recommendations.items.llmToken.description", domain: "llm-token.cn", url: "https://llm-token.cn/r/INVF008434B" }
      ]
    },
    {
      id: "connectivity",
      items: [
        { titleKey: "welcome.recommendations.items.ytoo.title", descriptionKey: "welcome.recommendations.items.ytoo.description", domain: "y-too.net", url: "https://y-too.net/aff.php?aff=4974" },
        { titleKey: "welcome.recommendations.items.flzt.title", descriptionKey: "welcome.recommendations.items.flzt.description", domain: "flzt.org", url: "https://flzt.org/auth/register?invite_code=KpRiKFdc" }
      ]
    },
    {
      id: "crypto",
      items: [
        { titleKey: "welcome.recommendations.items.binance.title", descriptionKey: "welcome.recommendations.items.binance.description", domain: "binance.com", url: "https://www.binance.com/register?ref=JZTZUS" },
        { titleKey: "welcome.recommendations.items.binanceMirror.title", descriptionKey: "welcome.recommendations.items.binanceMirror.description", domain: "bsmkweb.cc", url: "https://www.bsmkweb.cc/register?ref=JZTZUS" },
        { titleKey: "welcome.recommendations.items.bitget.title", descriptionKey: "welcome.recommendations.items.bitget.description", domain: "bitget.com", url: "https://www.bitget.com/zh-CN/referral/register?clacCode=SUWT96JK" },
        { titleKey: "welcome.recommendations.items.bitgetMirror.title", descriptionKey: "welcome.recommendations.items.bitgetMirror.description", domain: "hdmune.cn", url: "https://www.hdmune.cn/zh-CN/referral/register?clacCode=SUWT96JK" },
        { titleKey: "welcome.recommendations.items.bit.title", descriptionKey: "welcome.recommendations.items.bit.description", domain: "bit.bshareweb.com", url: "https://bit.bshareweb.com/newRegister/cn?invite_code=WACZ2R" }
      ]
    }
  ];

  function allHomeTools() {
    return menuItems.filter(function (item) { return item.id !== "home" && !item.hidden; });
  }

  var HOME_SEARCH_ACTIONS = {
    dedupe: "text",
    removeBlank: "text",
    sqlIn: "text",
    "csv-to-xlsx": "converter",
    "markdown-to-pdf": "converter",
    "format-sql": "format",
    "json-schema": "json",
    "curl-convert": "curl",
    "qr-generate": "qrcode",
    "qr-parse": "qrcode",
    "android-device": "android",
    "android-crash": "android",
    "android-permissions": "android",
    "ai-resume": "ai",
    "ai-config": "ai",
    "wcag-contrast": "color",
    "solid-color": "color",
    "favicon": "image",
    "svg": "image",
    "chmod": "linux",
    "shell": "linux",
    "radix": "unitconvert",
    "base64": "encoder",
    "base64-file": "encoder",
    "text-hash": "fileinfo",
    "password": "uuid",
    "json-to-code": "json",
    "md-table": "markdown"
  };

  var HOME_ACTION_SUBPAGES = { "android-device": "adb", "android-crash": "adb", "android-permissions": "permissions" };

  function normalizeHomeSearch(value) {
    return value.normalize("NFKC").toLowerCase().replace(/\s+/g, "").replace(/->/g, "→");
  }

  function matchesToolName(tool, query) {
    var aliases = t("welcome.toolAliases." + tool.id);
    var terms = [t(tool.i18n), tool.id];
    if (Array.isArray(aliases)) terms.push(...aliases);
    return terms.some(function (term) { return normalizeHomeSearch(term).includes(query); });
  }

  function searchHomeTools(tools, query) {
    if (!query) return tools;
    var exactActions = [];
    var matchingActions = [];
    var actionToolIds = new Set();
    if (query.length > 1) {
      Object.entries(HOME_SEARCH_ACTIONS).forEach(function ([action, toolId]) {
        var tool = tools.find(function (item) { return item.id === toolId; });
        if (!tool) return;
        var terms = [t("welcome.searchActions." + action + ".title")]
          .concat(t("welcome.searchActions." + action + ".aliases"))
          .map(normalizeHomeSearch);
        if (!terms.some(function (term) { return term.includes(query); })) return;
        var results = terms.includes(query) ? exactActions : matchingActions;
        results.push({ ...tool, action: action });
        actionToolIds.add(toolId);
      });
    }
    var namedTools = [];
    var relatedTools = [];
    var exactActionToolIds = new Set(exactActions.map(function (item) { return item.id; }));
    tools.forEach(function (tool) {
      if (exactActionToolIds.has(tool.id)) return;
      if (matchesToolName(tool, query)) {
        namedTools.push(tool);
      } else if (!actionToolIds.has(tool.id) && normalizeHomeSearch(t("welcome.toolHints." + tool.id)).includes(query)) {
        relatedTools.push(tool);
      }
    });
    return exactActions.concat(namedTools, matchingActions, relatedTools);
  }

  function homeToolCard(item) {
    var hintKey = "welcome.toolHints." + item.id;
    var hint = t(hintKey);
    if (hint === hintKey) hint = t("welcome.toolHintFallback");
    var processingKey = "welcome.processing." + (item.processing || "local");
    var title = t(item.i18n);
    var subpage = HOME_ACTION_SUBPAGES[item.action];
    var path = subpage ? "/" + localeToPrefix(currentLang) + "/" + item.id + "/" + subpage : buildPathForMenu(item.id, currentLang);
    if (item.action) {
      hint = title;
      title = t("welcome.searchActions." + item.action + ".title");
      path += "?action=" + encodeURIComponent(item.action);
    }
    return '<a class="home-tool-card" href="' + path + '" data-id="' + item.id + '"' + (subpage ? ' data-subpage="' + subpage + '"' : '') + '>' +
      '<span class="home-tool-icon">' + icons[item.icon] + '</span>' +
      '<span class="home-tool-copy"><strong>' + title + '</strong><small>' + hint + '</small></span>' +
      '<span class="home-tool-processing home-tool-processing-' + (item.processing || "local") + '">' + t(processingKey) + '</span>' +
      '</a>';
  }

  var HOME_LINK_COPY_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
  var HOME_LINK_CHECK_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

  function homeRecommendationCard(item) {
    var title = t(item.titleKey);
    return '<article class="home-link-card">' +
      '<span class="home-link-icon" aria-hidden="true">' + (icons.link || icons.search || "↗") + '</span>' +
      '<a class="home-link-main" href="' + item.url + '" target="_blank" rel="noopener noreferrer">' +
        '<strong>' + title + '</strong><small>' + t(item.descriptionKey) + '</small><span class="home-link-domain">' + item.domain + '</span>' +
      '</a>' +
      '<span class="home-link-actions">' +
        '<span class="home-link-action" aria-hidden="true">' + t("welcome.recommendations.open") + '</span>' +
        '<button class="home-link-copy-btn" type="button" data-url="' + item.url + '" aria-label="' + t("welcome.recommendations.copyLink") + '" title="' + t("welcome.recommendations.copyLink") + '">' + HOME_LINK_COPY_ICON + '</button>' +
      '</span>' +
      '</article>';
  }

  function legacyCopyText(text, done) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      done();
    } catch (e) { /* clipboard unavailable */ }
  }

  function bindHomeLinkCards(container) {
    container.querySelectorAll(".home-link-copy-btn").forEach(function (button) {
      button.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        var url = this.getAttribute("data-url");
        var markCopied = function () {
          button.innerHTML = HOME_LINK_CHECK_ICON;
          button.classList.add("is-copied");
          button.setAttribute("aria-label", t("welcome.copied"));
          setTimeout(function () {
            button.innerHTML = HOME_LINK_COPY_ICON;
            button.classList.remove("is-copied");
            button.setAttribute("aria-label", t("welcome.recommendations.copyLink"));
          }, 1500);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(markCopied).catch(function () { legacyCopyText(url, markCopied); });
        } else {
          legacyCopyText(url, markCopied);
        }
      });
    });
  }

  function bindHomeToolCards(container) {
    container.querySelectorAll(".home-tool-card").forEach(function (card) {
      card.addEventListener("click", function (event) {
        if (this.dataset.subpage || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        selectMenu(this.dataset.id, this.getAttribute("href"));
      });
    });
  }

  function renderHomePanel(container, state) {
    var panel = container.querySelector("#home-tab-panel");
    if (!panel) return;
    container.querySelectorAll(".home-tab").forEach(function (button) {
      var selected = button.dataset.homeTab === state.tab;
      button.classList.toggle("active", selected);
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
    });

    if (state.tab === "favorites") {
      var favoriteTools = loadFavorites().map(function (toolId) {
        return menuItems.find(function (item) { return item.id === toolId; });
      }).filter(Boolean);
      panel.innerHTML = favoriteTools.length
        ? '<div class="home-tool-grid">' + favoriteTools.map(homeToolCard).join("") + '</div>'
        : '<div class="home-empty-state"><span aria-hidden="true">' + icons.star + '</span><strong>' + t("welcome.favoritesEmptyTitle") + '</strong><p>' + t("welcome.favoritesEmpty") + '</p></div>';
      bindHomeToolCards(panel);
      return;
    }

    if (state.tab === "recommended") {
      panel.innerHTML = HOME_RECOMMENDATIONS.map(function (group) {
        return '<section class="home-section">' +
          '<div class="home-section-heading"><h2>' + t("welcome.recommendations.groups." + group.id) + '</h2><span>' + group.items.length + '</span></div>' +
          '<div class="home-link-grid">' + group.items.map(homeRecommendationCard).join("") + '</div>' +
          '</section>';
      }).join("");
      bindHomeLinkCards(panel);
      return;
    }

    var normalized = normalizeHomeSearch(state.query);
    var category = HOME_CATEGORIES.find(function (item) { return item.id === state.category; }) || HOME_CATEGORIES[0];
    var tools = allHomeTools().filter(function (item) {
      return category.id === "all" || category.tools.indexOf(item.id) !== -1;
    });
    if (category.id !== "all") {
      var categoryOrder = new Map(category.tools.map(function (toolId, index) { return [toolId, index]; }));
      tools.sort(function (a, b) { return categoryOrder.get(a.id) - categoryOrder.get(b.id); });
    }
    tools = searchHomeTools(tools, normalized);
    var categoryButtons = HOME_CATEGORIES.map(function (item) {
      var active = item.id === category.id ? " active" : "";
      return '<button class="home-category' + active + '" type="button" data-home-category="' + item.id + '" aria-pressed="' + String(item.id === category.id) + '">' + t("welcome.category." + item.id) + '</button>';
    }).join("");
    var recentTools = !normalized ? loadRecentTools().map(function (toolId) {
      return menuItems.find(function (item) { return item.id === toolId; });
    }).filter(Boolean) : [];
    var recentHtml = recentTools.length ? '<div class="home-recent-bar"><span class="home-recent-label">' + t("welcome.recentTools") + '</span><div class="home-recent-list">' +
      recentTools.map(function (item) {
        return '<a class="home-recent-chip" href="' + buildPathForMenu(item.id, currentLang) + '" data-recent-id="' + item.id + '">' + icons[item.icon] + '<span>' + t(item.i18n) + '</span></a>';
      }).join("") +
      '</div><button type="button" class="home-recent-clear" id="home-recent-clear">' + t("welcome.clearRecent") + '</button></div>' : "";
    panel.innerHTML = recentHtml + '<div class="home-categories" aria-label="' + t("welcome.categoryFilter") + '">' + categoryButtons + '</div>' +
      '<div class="home-section-heading"><h2>' + (normalized ? t("welcome.searchResults") : t("welcome.category." + category.id)) + '</h2><span>' + tools.length + '</span></div>' +
      (tools.length ? '<div class="home-tool-grid">' + tools.map(homeToolCard).join("") + '</div>' : '<div class="home-search-empty">' + t("welcome.noSearchResults") + '</div>');
    var clearRecentBtn = panel.querySelector("#home-recent-clear");
    if (clearRecentBtn) {
      clearRecentBtn.addEventListener("click", function () {
        clearRecentTools();
        renderHomePanel(container, state);
      });
    }
    panel.querySelectorAll(".home-recent-chip").forEach(function (chip) {
      chip.addEventListener("click", function (event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        selectMenu(this.dataset.recentId, this.getAttribute("href"));
      });
    });
    panel.querySelectorAll(".home-category").forEach(function (button) {
      button.addEventListener("click", function () {
        state.category = this.dataset.homeCategory;
        renderHomePanel(container, state);
      });
    });
    bindHomeToolCards(panel);
  }

  var GUIDE_SKIP_TOOLS = new Set(["pelican-bike", "super-mario", "life-sim", "ball-game", "predator-game", "cycle-game", "war-game", "fish-game", "focus"]);

  function renderToolPageHeader(container, toolId) {
    if (activeMenuId !== toolId || container.querySelector(".tool-page-header")) return;
    var tool = menuItems.find(function (item) { return item.id === toolId; });
    if (!tool || !tool.processing) return;
    var iconsByMode = { local: "✓", hybrid: "◐", server: "↗" };
    var processingLabel = t("toolHeader.processing." + tool.processing);
    var label = t(tool.i18n);
    if (window.__toolSubpage) {
      var subpageKey = "subpageTitles." + toolId + "." + window.__toolSubpage;
      var subpageLabel = t(subpageKey);
      if (subpageLabel !== subpageKey) label = subpageLabel;
    }
    container.insertAdjacentHTML("afterbegin", '<header class="tool-page-header"><h1>' + label + '</h1><div class="privacy-badge privacy-badge-runtime privacy-badge-' + tool.processing + '"><span aria-hidden="true">' + iconsByMode[tool.processing] + '</span>' + processingLabel + '</div></header>');
    renderToolGuideFooter(container, toolId, tool);
  }

  function renderToolGuideFooter(container, toolId, tool) {
    if (!tool || !tool.indexable || GUIDE_SKIP_TOOLS.has(toolId) || container.querySelector(".tool-guide-footer")) return;
    var langKey = currentLang === "en" ? "en" : "zh-CN";
    var guide = (window.__toolSubpage && toolSubpageGuides[toolId] && toolSubpageGuides[toolId][window.__toolSubpage] && toolSubpageGuides[toolId][window.__toolSubpage][langKey])
      || (toolGuides[toolId] && toolGuides[toolId][langKey]);
    if (!guide) return;
    var esc = function (s) { return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
    var featuresHtml = (guide.features || []).length
      ? '<ul class="tool-guide-features">' + guide.features.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + "</ul>"
      : "";
    var faqHtml = (guide.faq || []).length
      ? '<div class="tool-guide-faq"><h2>' + esc(t("toolGuide.faq")) + "</h2>" + guide.faq.map(function (item) {
          return "<details><summary>" + esc(item.q) + "</summary><p>" + esc(item.a) + "</p></details>";
        }).join("") + "</div>"
      : "";
    var relatedHtml = (guide.related || []).length
      ? '<div class="tool-guide-related"><h2>' + esc(t("toolGuide.related")) + '</h2><div class="tool-guide-links">' + guide.related.map(function (rel) {
          return '<a class="tool-guide-link" href="' + esc(rel.path) + '" data-guide-tool="' + esc(rel.toolId) + '"' + (rel.subpage ? ' data-guide-subpage="' + esc(rel.subpage) + '"' : "") + ">" + esc(rel.label) + "</a>";
        }).join("") + "</div></div>"
      : "";
    var html = '<aside class="tool-guide-footer" aria-label="' + esc(guide.name) + '">' +
      '<div class="tool-guide-overview"><h2>' + esc(t("toolGuide.about")) + " · " + esc(guide.name) + "</h2><p>" + esc(guide.intro) + "</p>" + featuresHtml + "</div>" +
      faqHtml + relatedHtml + "</aside>";
    container.insertAdjacentHTML("beforeend", html);
    container.querySelectorAll(".tool-guide-link").forEach(function (link) {
      link.addEventListener("click", function (event) {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        if (this.dataset.guideSubpage) return;
        event.preventDefault();
        selectMenu(this.dataset.guideTool, this.getAttribute("href"));
      });
    });
  }

  // ── 菜单折叠 ──
  const sidebar = document.getElementById("sidebar");
  const menuToggle = document.getElementById("menu-toggle");
  const mobileMenuToggle = document.getElementById("mobile-menu-toggle");
  const sidebarScrim = document.getElementById("sidebar-scrim");
  const mobileMenuQuery = window.matchMedia("(max-width: 760px)");
  var mobileFocusBeforeOpen = null;
  function normalizeMenuState(value) {
    if (value === "1" || value === "compact") return "compact";
    if (value === "immersive") return "immersive";
    return "expanded";
  }
  function applySidebarState(state) {
    sidebar.classList.remove("collapsed", "immersive");
    if (!mobileMenuQuery.matches && state === "compact") sidebar.classList.add("collapsed");
    if (!mobileMenuQuery.matches && state === "immersive") sidebar.classList.add("immersive");
    sidebar.dataset.state = state;
    localStorage.setItem(STORAGE_MENU, state);
    var label = state === "expanded" ? t("menu.collapseMenu") : (state === "compact" ? t("menu.immersiveMenu") : t("menu.expandMenu"));
    menuToggle.title = label;
    menuToggle.setAttribute("aria-label", label);
    if (state === "immersive") closeSettingsPanel(false);
  }
  applySidebarState(normalizeMenuState(localStorage.getItem(STORAGE_MENU)));

  menuToggle.addEventListener("click", function () {
    if (mobileMenuQuery.matches) {
      closeMobileMenu();
      return;
    }
    var current = sidebar.dataset.state || "expanded";
    applySidebarState(current === "expanded" ? "compact" : (current === "compact" ? "immersive" : "expanded"));
  });

  function setMobileMenu(open, restoreFocus) {
    if (open) mobileFocusBeforeOpen = document.activeElement;
    sidebar.classList.toggle("mobile-open", open);
    sidebarScrim.classList.toggle("visible", open);
    mobileMenuToggle.setAttribute("aria-expanded", String(open));
    document.body.classList.toggle("mobile-menu-open", open);
    sidebar.setAttribute("aria-hidden", String(mobileMenuQuery.matches && !open));
    sidebar.inert = Boolean(mobileMenuQuery.matches && !open);
    document.getElementById("content").inert = Boolean(mobileMenuQuery.matches && open);
    if (open) {
      setTimeout(function () { document.getElementById("menu-search").focus(); }, 0);
    } else if (restoreFocus !== false && mobileFocusBeforeOpen && typeof mobileFocusBeforeOpen.focus === "function") {
      mobileFocusBeforeOpen.focus();
    }
  }

  function closeMobileMenu(restoreFocus) {
    setMobileMenu(false, restoreFocus);
  }

  mobileMenuToggle.addEventListener("click", function () {
    setMobileMenu(!sidebar.classList.contains("mobile-open"));
  });
  sidebarScrim.addEventListener("click", closeMobileMenu);
  mobileMenuQuery.addEventListener("change", function () {
    closeMobileMenu(false);
    applySidebarState(sidebar.dataset.state || "expanded");
  });
  setMobileMenu(false, false);
  var cmdkOverlay = null;
  var cmdkFocusBefore = null;
  var cmdkActiveIndex = 0;
  var cmdkResults = [];

  function ensureCmdkOverlay() {
    if (cmdkOverlay) return cmdkOverlay;
    cmdkOverlay = document.createElement("div");
    cmdkOverlay.id = "cmdk-overlay";
    cmdkOverlay.className = "cmdk-overlay hidden";
    cmdkOverlay.setAttribute("role", "dialog");
    cmdkOverlay.setAttribute("aria-modal", "true");
    cmdkOverlay.setAttribute("aria-label", t("cmdk.title"));
    cmdkOverlay.innerHTML =
      '<div class="cmdk-dialog">' +
      '  <div class="cmdk-head">' +
      '    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>' +
      '    <input id="cmdk-input" class="cmdk-input" type="search" autocomplete="off" spellcheck="false">' +
      '    <kbd class="cmdk-esc">Esc</kbd>' +
      '  </div>' +
      '  <div id="cmdk-list" class="cmdk-list" role="listbox"></div>' +
      '  <div class="cmdk-foot"><span>↑↓ ' + t("cmdk.navigate") + '</span><span>↵ ' + t("cmdk.open") + '</span><span>Esc ' + t("cmdk.close") + '</span></div>' +
      '</div>';
    document.body.appendChild(cmdkOverlay);
    cmdkOverlay.addEventListener("click", function (event) {
      if (event.target === cmdkOverlay) closeCommandPalette(true);
    });
    var input = cmdkOverlay.querySelector("#cmdk-input");
    input.addEventListener("input", function () {
      cmdkActiveIndex = 0;
      renderCommandPaletteResults(this.value);
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (cmdkResults.length) {
          cmdkActiveIndex = (cmdkActiveIndex + 1) % cmdkResults.length;
          updateCommandPaletteSelection();
        }
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (cmdkResults.length) {
          cmdkActiveIndex = (cmdkActiveIndex - 1 + cmdkResults.length) % cmdkResults.length;
          updateCommandPaletteSelection();
        }
      } else if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        activateCommandPaletteItem(cmdkActiveIndex);
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeCommandPalette(true);
      }
    });
    return cmdkOverlay;
  }

  function renderCommandPaletteResults(query) {
    var listEl = cmdkOverlay.querySelector("#cmdk-list");
    var normalized = normalizeHomeSearch(query || "");
    var all = allHomeTools();
    if (!normalized) {
      var recents = loadRecentTools().map(function (id) { return all.find(function (item) { return item.id === id; }); }).filter(Boolean);
      var rest = all.filter(function (item) { return recents.indexOf(item) === -1; });
      cmdkResults = recents.concat(rest).slice(0, 12);
    } else {
      cmdkResults = searchHomeTools(all, normalized).slice(0, 14);
    }
    if (!cmdkResults.length) {
      listEl.innerHTML = '<div class="cmdk-empty">' + t("welcome.noSearchResults") + '</div>';
      return;
    }
    var recentSet = new Set(loadRecentTools());
    listEl.innerHTML = cmdkResults.map(function (item, index) {
      var title = item.action ? t("welcome.searchActions." + item.action + ".title") : t(item.i18n);
      var hint = item.action ? t(item.i18n) : t("welcome.toolHints." + item.id);
      var subpage = HOME_ACTION_SUBPAGES[item.action];
      var path = subpage ? "/" + localeToPrefix(currentLang) + "/" + item.id + "/" + subpage : buildPathForMenu(item.id, currentLang);
      if (item.action) path += "?action=" + encodeURIComponent(item.action);
      var badge = !normalized && recentSet.has(item.id) ? '<span class="cmdk-badge">' + t("cmdk.recent") + '</span>' : "";
      return '<button type="button" class="cmdk-item' + (index === cmdkActiveIndex ? " active" : "") + '" role="option" aria-selected="' + String(index === cmdkActiveIndex) + '" data-cmdk-idx="' + index + '" data-href="' + path + '">' +
        '<span class="cmdk-item-icon">' + (icons[item.icon] || icons.code) + '</span>' +
        '<span class="cmdk-item-copy"><strong>' + title + '</strong><small>' + hint + '</small></span>' +
        badge +
        '</button>';
    }).join("");
    listEl.querySelectorAll(".cmdk-item").forEach(function (button) {
      button.addEventListener("click", function () {
        activateCommandPaletteItem(Number(this.dataset.cmdkIdx));
      });
      button.addEventListener("mouseenter", function () {
        cmdkActiveIndex = Number(this.dataset.cmdkIdx);
        updateCommandPaletteSelection();
      });
    });
  }

  function updateCommandPaletteSelection() {
    if (!cmdkOverlay) return;
    var items = cmdkOverlay.querySelectorAll(".cmdk-item");
    items.forEach(function (item, idx) {
      var active = idx === cmdkActiveIndex;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
      if (active) item.scrollIntoView({ block: "nearest" });
    });
  }

  function activateCommandPaletteItem(index) {
    var item = cmdkResults[index];
    if (!item) return;
    var subpage = HOME_ACTION_SUBPAGES[item.action];
    var path = subpage ? "/" + localeToPrefix(currentLang) + "/" + item.id + "/" + subpage : buildPathForMenu(item.id, currentLang);
    if (item.action) path += "?action=" + encodeURIComponent(item.action);
    closeCommandPalette(false);
    if (subpage) {
      window.location.assign(path);
      return;
    }
    selectMenu(item.id, path);
  }

  function openCommandPalette() {
    var overlay = ensureCmdkOverlay();
    cmdkFocusBefore = document.activeElement;
    overlay.setAttribute("aria-label", t("cmdk.title"));
    var input = overlay.querySelector("#cmdk-input");
    input.placeholder = t("cmdk.placeholder");
    input.value = "";
    cmdkActiveIndex = 0;
    overlay.querySelector(".cmdk-foot").innerHTML = '<span>↑↓ ' + t("cmdk.navigate") + '</span><span>↵ ' + t("cmdk.open") + '</span><span>Esc ' + t("cmdk.close") + '</span>';
    overlay.classList.remove("hidden");
    renderCommandPaletteResults("");
    setTimeout(function () { input.focus(); }, 0);
  }

  function closeCommandPalette(restoreFocus) {
    if (!cmdkOverlay || cmdkOverlay.classList.contains("hidden")) return;
    cmdkOverlay.classList.add("hidden");
    if (restoreFocus && cmdkFocusBefore && typeof cmdkFocusBefore.focus === "function") {
      cmdkFocusBefore.focus();
    }
  }

  (function injectSidebarCmdkHint() {
    var searchWrap = document.querySelector(".sidebar-search");
    if (!searchWrap || searchWrap.querySelector(".sidebar-cmdk-btn")) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sidebar-cmdk-btn";
    btn.title = "Ctrl/Cmd + K";
    btn.textContent = /Mac|iPhone|iPad/i.test(navigator.platform || "") ? "⌘K" : "Ctrl K";
    btn.addEventListener("click", openCommandPalette);
    searchWrap.appendChild(btn);
  })();

  document.addEventListener("keydown", function (event) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (cmdkOverlay && !cmdkOverlay.classList.contains("hidden")) closeCommandPalette(true);
      else openCommandPalette();
      return;
    }
    if (cmdkOverlay && !cmdkOverlay.classList.contains("hidden")) {
      if (event.key === "Escape") { event.preventDefault(); closeCommandPalette(true); }
      return;
    }
    var settingsPanel = document.getElementById("settings-panel");
    if (event.key === "Escape" && !settingsPanel.classList.contains("hidden")) {
      closeSettingsPanel(true);
      return;
    }
    if (event.key === "Escape") closeMobileMenu();
    if (event.key === "Tab" && mobileMenuQuery.matches && sidebar.classList.contains("mobile-open")) {
      var focusables = Array.from(sidebar.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
        .concat(settingsPanel.classList.contains("hidden") ? [] : Array.from(settingsPanel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')));
      if (focusables.length) {
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    }
    var activeTag = document.activeElement && document.activeElement.tagName;
    var editable = /input|textarea|select/i.test(activeTag || "") || (document.activeElement && document.activeElement.isContentEditable);
    if (event.key === "/" && !editable) {
      if (activeMenuId === "home") {
        var homeSearch = document.getElementById("home-search");
        if (homeSearch) {
          event.preventDefault();
          homeSearch.focus();
        }
      } else {
        event.preventDefault();
        openCommandPalette();
      }
    }
  });

  // ── 菜单搜索 ──
  document.getElementById("menu-search").addEventListener("input", () => renderMenu());

  // ── 设置面板 ──
  function closeSettingsPanel(restoreFocus) {
    const panel = document.getElementById("settings-panel");
    const btn = document.getElementById("settings-toggle");
    panel.classList.add("hidden");
    panel.setAttribute("aria-hidden", "true");
    panel.removeAttribute("aria-modal");
    btn.setAttribute("aria-expanded", "false");
    if (restoreFocus) btn.focus();
  }

  function togglePanel() {
    const panel = document.getElementById("settings-panel");
    const btn = document.getElementById("settings-toggle");
    const open = panel.classList.contains("hidden");
    if (!open) { closeSettingsPanel(true); return; }
    panel.classList.remove("hidden");
    panel.setAttribute("aria-hidden", "false");
    if (mobileMenuQuery.matches) panel.setAttribute("aria-modal", "true");
    btn.setAttribute("aria-expanded", "true");
    setTimeout(function () { document.getElementById("lang-select").focus(); }, 0);
  }

  function closePanel(e) {
    const panel = document.getElementById("settings-panel");
    const btn = document.getElementById("settings-toggle");
    if (!panel.classList.contains("hidden") && !panel.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
      closeSettingsPanel(false);
    }
  }

  document.getElementById("settings-toggle").addEventListener("click", togglePanel);
  document.addEventListener("click", closePanel);

  // wishes link inside settings panel
  var wishesLink = document.getElementById("settings-wishes");
  if (wishesLink) {
    wishesLink.addEventListener("click", function (e) {
      e.preventDefault();
      selectMenu("wishes");
      closeSettingsPanel(false);
    });
  }

  document.getElementById("lang-select").addEventListener("change", async function () {
    var newLang = this.value;
    if (window.__toolSubpage) {
      window.location.assign("/" + localeToPrefix(newLang) + "/" + activeMenuId + "/" + window.__toolSubpage + location.search);
      return;
    }
    var newPath = activeMenuId === "home"
      ? buildPathForHomeTab(currentHomeTab, newLang)
      : buildPathForMenu(activeMenuId, newLang) + location.search;
    await applyLanguageAndRender(newLang, {
      path: newPath,
      state: activeMenuId === "home"
        ? { menuId: activeMenuId, homeTab: currentHomeTab }
        : { menuId: activeMenuId }
    });
  });

  document.getElementById("theme-select").addEventListener("change", function () {
    applyTheme(this.value);
  });

  // ── init ──
  var routed = routeFromPath();

  // URL 带语言前缀 → 以此为优先
  if (routed.lang) {
    syncLanguageUi(routed.lang);
  }
  activeMenuId = routed.menuId;
  strictLocalDeviceSession = window.isStrictLocalToolRoute();
  currentHomeTab = routed.homeTab || "categories";
  window.__toolSubpage = routed.subpage || null;

  // 首页无语言前缀 → 补上
  if (!routed.lang && location.pathname === "/") {
    history.replaceState({ menuId: "home" }, "", buildPathForMenu("home", currentLang));
  }

  document.getElementById("lang-select").value = currentLang;
  document.getElementById("theme-select").value = currentTheme;

  applyTheme(currentTheme);

  // Only manifest and locale are required for first render. Usage counters stay off the critical path.
  var manifestReady = loadToolManifest();
  var localeReady = loadLocale(currentLang);

  Promise.all([manifestReady, localeReady]).then(function () {
    if (activeMenuId && activeMenuId !== "home") recordRecentTool(activeMenuId);
    renderMenu();
    renderContent();
    updateSeo();
    renderVisitCount();
    if (strictLocalDeviceSession) {
      visitCountUnavailable = true;
      renderVisitCount();
      return;
    }
    incrementVisitCount().finally(function () {
      loadVisitCount();
    });
  });

  function formatCount(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + "M";
    if (n >= 10000) return (n / 1000).toFixed(1) + "K";
    return String(n);
  }

  function updateSeo() {
    if (window.__toolSubpage) return;
    var lang = currentLang === "en" ? "en" : "zh-CN";
    var prefix = currentLang === "en" ? "en" : "zh";
    var pageKey = activeMenuId || "home";
    var meta = (seoMeta[lang] && seoMeta[lang][pageKey]) || (seoMeta["zh-CN"] && seoMeta["zh-CN"].home);
    if (!meta) return; // The manifest may still be loading during a fast language change.
    var path = pageKey === "home" ? "/" + prefix + "/" : "/" + prefix + "/tool/" + pageKey;
    var canonical = siteUrl + path;
    document.title = meta.title;
    setMeta("name", "description", meta.description);
    setMeta("property", "og:title", meta.title);
    setMeta("property", "og:description", meta.description);
    setMeta("property", "og:url", canonical);
    setMeta("name", "twitter:title", meta.title);
    setMeta("name", "twitter:description", meta.description);
    setLink("canonical", canonical);
    setAlternate("zh-CN", siteUrl + "/zh" + (pageKey === "home" ? "/" : "/tool/" + pageKey));
    setAlternate("en", siteUrl + "/en" + (pageKey === "home" ? "/" : "/tool/" + pageKey));
    setAlternate("x-default", siteUrl + "/zh" + (pageKey === "home" ? "/" : "/tool/" + pageKey));
    updateStructuredData(meta, canonical, lang);
  }

  function updateStructuredData(meta, canonical, lang) {
    var element = document.querySelector('script[type="application/ld+json"]');
    if (!element) return;
    element.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: meta.title.replace(/\s*[|-].*$/, ""),
      url: canonical,
      description: meta.description,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Any",
      inLanguage: lang,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }
    });
  }

  function setMeta(attr, key, value) {
    var el = document.querySelector('meta[' + attr + '="' + key + '"]');
    if (el) el.setAttribute("content", value);
  }

  function setLink(rel, href) {
    var el = document.querySelector('link[rel="' + rel + '"]');
    if (el) el.setAttribute("href", href);
  }

  function setAlternate(lang, href) {
    var el = document.querySelector('link[rel="alternate"][hreflang="' + lang + '"]');
    if (el) el.setAttribute("href", href);
  }
})();
