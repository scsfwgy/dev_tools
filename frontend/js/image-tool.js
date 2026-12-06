// Image Tool — resize, rotate, flip, compress and convert locally with Canvas.
var ImageTool = (function () {
  var HISTORY_KEY = "image_tool_history";
  var MAX_HISTORY = 12;
  var MAX_PIXELS = 40000000;
  var EXIFR_URL = "https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/full.umd.js";
  var HEIC_URL = "https://cdn.jsdelivr.net/npm/heic-to@1.5.2/dist/iife/heic-to.js";
  var JSZIP_URL = "https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js";
  var scriptPromises = {};
  var sourceFile = null;
  var sourceImage = null;
  var sourceUrl = "";
  var outputBlob = null;
  var outputUrl = "";
  var rotation = 0;
  var flipX = false;
  var flipY = false;
  var aspectRatio = 1;
  var syncingSize = false;
  var batchFiles = [];
  var batchResults = [];
  var useRecommended = true;
  var cropMode = "off";
  var activeMode = "raster";
  var SAMPLE_SVG = '<!-- Sample icon -->\n<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" fill="none">\n  <defs>\n    <linearGradient id="g" x1="0" y1="0" x2="128" y2="128" gradientUnits="userSpaceOnUse">\n      <stop offset="0%" stop-color="#58a6ff"/>\n      <stop offset="100%" stop-color="#3fb950"/>\n    </linearGradient>\n  </defs>\n  <rect x="8" y="8" width="112" height="112" rx="28" fill="url(#g)"/>\n  <path d="M40 66.000 L56.000 82.000 L88.000 46.000" stroke="#ffffff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>\n</svg>';

  function sanitizeSvg(raw) {
    var text = String(raw || "").trim();
    if (!text) return "";
    if (typeof DOMParser !== "undefined") {
      var doc = new DOMParser().parseFromString(text, "image/svg+xml");
      var parserError = doc.querySelector("parsererror");
      var root = doc.documentElement;
      if (parserError || !root || root.tagName.toLowerCase() !== "svg") {
        throw new Error(t("svg.invalidSvg"));
      }
      var forbidden = doc.querySelectorAll("script, foreignObject, iframe, object, embed");
      for (var i = forbidden.length - 1; i >= 0; i--) {
        forbidden[i].parentNode && forbidden[i].parentNode.removeChild(forbidden[i]);
      }
      var all = doc.querySelectorAll("*");
      for (var j = 0; j < all.length; j++) {
        var el = all[j];
        var attrs = Array.prototype.slice.call(el.attributes);
        attrs.forEach(function (attr) {
          var name = attr.name.toLowerCase();
          var val = String(attr.value || "").trim().toLowerCase();
          if (name.indexOf("on") === 0) {
            el.removeAttribute(attr.name);
          } else if ((name === "href" || name === "xlink:href" || name === "src") && (/^\s*(javascript|vbscript|data:text\/html)/i.test(val))) {
            el.removeAttribute(attr.name);
          }
        });
      }
      return new XMLSerializer().serializeToString(root);
    }
    if (!/<svg[\s>]/i.test(text)) throw new Error("Invalid SVG");
    return text
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\s(?:xlink:)?href\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
  }

  function roundNumbersInAttr(str, precision) {
    return str.replace(/-?\d+\.\d+/g, function (num) {
      var n = Number(num);
      if (!Number.isFinite(n)) return num;
      return String(Number(n.toFixed(precision)));
    });
  }

  function optimizeSvg(raw, options) {
    var opts = options || {};
    var precision = typeof opts.precision === "number" ? opts.precision : 2;
    var out = sanitizeSvg(raw);
    if (opts.stripComments !== false) out = out.replace(/<!--[\s\S]*?-->/g, "");
    if (opts.stripMetadata !== false) {
      out = out.replace(/<metadata[\s\S]*?<\/metadata>/gi, "");
      out = out.replace(/<title[\s\S]*?<\/title>/gi, "");
      out = out.replace(/<desc[\s\S]*?<\/desc>/gi, "");
    }
    out = out.replace(/<\?xml[\s\S]*?\?>/gi, "");
    out = out.replace(/<!DOCTYPE[\s\S]*?>/gi, "");
    out = out.replace(/\s+(?:inkscape|sodipodi|sketch|xmlns:(?:inkscape|sodipodi|sketch|dc|cc|rdf)):?[a-zA-Z0-9_-]*="[^"]*"/g, "");
    out = out.replace(/\s+xmlns:(?:inkscape|sodipodi|sketch|dc|cc|rdf)="[^"]*"/g, "");
    out = out.replace(/<defs\s*\/>|<defs>\s*<\/defs>/gi, "");
    if (opts.roundNumbers !== false) {
      out = out.replace(/\b(d|points|viewBox|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|width|height)="([^"]*)"/g, function (_, attr, val) {
        return attr + '="' + roundNumbersInAttr(val, precision) + '"';
      });
    }
    out = out.replace(/>\s+</g, "><").replace(/\s{2,}/g, " ").trim();
    return out;
  }

  function toSvgDataUri(svg) {
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg)
      .replace(/%20/g, " ")
      .replace(/%3D/g, "=")
      .replace(/%3A/g, ":")
      .replace(/%2F/g, "/");
  }

  function toSvgBase64(svg) {
    var bytes = new TextEncoder().encode(svg);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return "data:image/svg+xml;base64," + btoa(bin);
  }

  function svgDimensions(svg) {
    var wMatch = svg.match(/\bwidth="([\d.]+)(?:px)?"/i);
    var hMatch = svg.match(/\bheight="([\d.]+)(?:px)?"/i);
    var vbMatch = svg.match(/\bviewBox="[\d.\s-]+?([\d.]+)\s+([\d.]+)"/i);
    var w = wMatch ? Number(wMatch[1]) : (vbMatch ? Number(vbMatch[1]) : 256);
    var h = hMatch ? Number(hMatch[1]) : (vbMatch ? Number(vbMatch[2]) : 256);
    return { width: Math.max(16, Math.min(4096, Math.round(w) || 256)), height: Math.max(16, Math.min(4096, Math.round(h) || 256)) };
  }

  function t(key) { return (window.__t && window.__t(key)) || key; }
  function byId(id) { return document.getElementById(id); }

  function handlePaste(event) {
    if (activeMode !== "raster") return;
    var active = document.activeElement;
    if (active && /input|textarea/i.test(active.tagName) && active.type !== "file") return;
    var items = event.clipboardData && event.clipboardData.items;
    if (!items) return;
    var files = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf("image/") === 0) {
        var f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) {
      event.preventDefault();
      handleFiles(files);
    }
  }

  function deactivate() {
    document.removeEventListener("paste", handlePaste);
  }

  function init(parent) {
    cleanup();
    deactivate();
    activeMode = "raster";
    parent.innerHTML =
      '<div class="image-tool">' +
      '  <div class="b64-tabs" id="image-mode-tabs">' +
      '    <button type="button" class="b64-tab active" data-image-mode="raster">' + t("image.tabRaster") + '</button>' +
      '    <button type="button" class="b64-tab" data-image-mode="svg">' + t("image.tabSvg") + '</button>' +
      '  </div>' +
      '  <div id="image-pane-raster">' +
      '  <div id="image-dropzone" class="image-dropzone">' +
      '    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>' +
      '    <strong>' + t("image.dropTitle") + '</strong>' +
      '    <span>' + t("image.dropHint") + ' · ' + t("image.pasteHint") + '</span>' +
      '    <label class="jt-btn jt-btn-primary">' + t("image.chooseImage") + '<input id="image-file" type="file" accept="image/*,.heic,.heif" multiple hidden></label>' +
      '    <span id="image-drop-message" class="image-error"></span>' +
      '  </div>' +
      '  <div id="image-workspace" class="image-workspace hidden">' +
      '    <div class="image-preview-panel">' +
      '      <div class="image-preview-head"><strong>' + t("image.preview") + '</strong><button id="image-replace" class="jt-btn">' + t("image.replace") + '</button></div>' +
      '      <div class="image-preview-stage"><div id="image-preview-box" class="image-preview-box"><img id="image-preview" alt=""><div id="image-crop-overlay" class="image-crop-overlay hidden"></div></div><span id="image-preview-empty">' + t("image.emptyPreview") + '</span></div>' +
      '      <div id="image-source-info" class="image-file-info"></div>' +
      '      <div id="image-batch-list" class="image-batch-list"></div>' +
      '      <details id="image-metadata" class="image-metadata hidden"><summary>' + t("image.metadataTitle") + '</summary><div id="image-metadata-grid" class="image-metadata-grid"></div><p id="image-metadata-note" class="image-local-note"></p></details>' +
      '    </div>' +
      '    <div class="image-controls">' +
      '      <div class="image-control-section"><h3>' + t("image.sizeTitle") + '</h3>' +
      '        <div class="image-size-row"><label><span>' + t("image.width") + '</span><input id="image-width" class="crypto-input" type="number" min="1" max="20000"></label><span>×</span><label><span>' + t("image.height") + '</span><input id="image-height" class="crypto-input" type="number" min="1" max="20000"></label></div>' +
      '        <label class="image-check"><input id="image-lock-ratio" type="checkbox" checked> ' + t("image.lockRatio") + '</label>' +
      '        <div class="image-presets"><button class="jt-btn" data-scale="0.25">25%</button><button class="jt-btn" data-scale="0.5">50%</button><button class="jt-btn" data-scale="0.75">75%</button><button class="jt-btn" data-scale="1">100%</button></div>' +
      '        <div class="image-presets image-named-presets"><button class="jt-btn" data-max-edge="512">' + t("image.presetAvatar") + '</button><button class="jt-btn" data-max-edge="1200">' + t("image.presetWeb") + '</button><button class="jt-btn" data-max-edge="1920">' + t("image.presetFullHd") + '</button></div>' +
      '      </div>' +
      '      <div class="image-control-section"><h3>' + t("image.cropTitle") + '</h3>' +
      '        <div class="image-presets" id="image-crop-presets">' +
      '          <button type="button" class="jt-btn jt-btn-primary" data-crop-ratio="off">' + t("image.cropOff") + '</button>' +
      '          <button type="button" class="jt-btn" data-crop-ratio="free">' + t("image.cropFree") + '</button>' +
      '          <button type="button" class="jt-btn" data-crop-ratio="1:1">1:1</button>' +
      '          <button type="button" class="jt-btn" data-crop-ratio="16:9">16:9</button>' +
      '          <button type="button" class="jt-btn" data-crop-ratio="4:3">4:3</button>' +
      '          <button type="button" class="jt-btn" data-crop-ratio="3:2">3:2</button>' +
      '        </div>' +
      '        <div id="image-crop-fields" class="image-crop-fields hidden">' +
      '          <label><span>X %</span><input id="image-crop-x" class="crypto-input" type="number" min="0" max="95" value="10"></label>' +
      '          <label><span>Y %</span><input id="image-crop-y" class="crypto-input" type="number" min="0" max="95" value="10"></label>' +
      '          <label><span>W %</span><input id="image-crop-w" class="crypto-input" type="number" min="5" max="100" value="80"></label>' +
      '          <label><span>H %</span><input id="image-crop-h" class="crypto-input" type="number" min="5" max="100" value="80"></label>' +
      '        </div>' +
      '      </div>' +
      '      <div class="image-control-section"><h3>' + t("image.transformTitle") + '</h3><div class="image-action-grid">' +
      '        <button id="image-rotate-left" class="jt-btn">↶ ' + t("image.rotateLeft") + '</button><button id="image-rotate-right" class="jt-btn">↷ ' + t("image.rotateRight") + '</button>' +
      '        <button id="image-flip-x" class="jt-btn">↔ ' + t("image.flipHorizontal") + '</button><button id="image-flip-y" class="jt-btn">↕ ' + t("image.flipVertical") + '</button>' +
      '      </div></div>' +
      '      <div class="image-control-section"><h3>' + t("image.watermarkTitle") + '</h3>' +
      '        <label class="image-check"><input id="image-wm-enabled" type="checkbox"> ' + t("image.watermarkEnable") + '</label>' +
      '        <div id="image-wm-fields" class="image-wm-fields hidden">' +
      '          <input id="image-wm-text" class="crypto-input" type="text" placeholder="' + t("image.watermarkPlaceholder") + '" value="Tools24">' +
      '          <div class="image-wm-row">' +
      '            <label><span>' + t("image.watermarkOpacity") + '</span><input id="image-wm-opacity" type="range" min="5" max="70" value="25"></label>' +
      '            <label><span>' + t("image.watermarkSize") + '</span><input id="image-wm-size" class="crypto-input" type="number" min="12" max="120" value="28"></label>' +
      '          </div>' +
      '        </div>' +
      '      </div>' +
      '      <div class="image-control-section"><h3>' + t("image.outputTitle") + '</h3>' +
      '        <button id="image-recommended" class="jt-btn image-recommended">★ ' + t("image.recommended") + '</button>' +
      '        <label class="image-field"><span>' + t("image.format") + '</span><select id="image-format" class="settings-select"><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option><option value="image/webp">WebP</option></select></label>' +
      '        <label id="image-quality-row" class="image-field"><span>' + t("image.quality") + ' <b id="image-quality-value">85%</b></span><input id="image-quality" type="range" min="10" max="100" value="85"></label>' +
      '        <label class="image-field"><span>' + t("image.targetSize") + '</span><input id="image-target-kb" class="crypto-input" type="number" min="10" max="20480" step="10" placeholder="' + t("image.targetSizePlaceholder") + '"><small>' + t("image.targetSizeHint") + '</small></label>' +
      '        <label class="image-field"><span>' + t("image.background") + '</span><input id="image-background" type="color" value="#ffffff"></label>' +
      '        <p class="image-local-note">🔒 ' + t("image.localNote") + '</p>' +
      '      </div>' +
      '      <div class="image-submit-row"><button id="image-process" class="jt-btn jt-btn-primary">' + t("image.process") + '</button><button id="image-download" class="jt-btn" disabled>' + t("image.download") + '</button><button id="image-download-all" class="jt-btn hidden" disabled>' + t("image.downloadAll") + '</button><button id="image-favicon-pack" class="jt-btn">' + t("image.faviconPack") + '</button><button id="image-reset" class="jt-btn">' + t("image.reset") + '</button></div>' +
      '      <div id="image-result-info" class="image-result-info"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div id="image-history" class="history-bar"></div>' +
      '  </div>' +
      '  <div id="image-pane-svg" class="local-tool svg-tool hidden">' +
      '    <p class="tool-intro">' + t("svg.intro") + '</p>' +
      '    <div class="svg-toolbar tool-panel">' +
      '      <label class="jt-btn jt-btn-primary">' + t("svg.upload") + '<input id="svg-file" type="file" accept=".svg,image/svg+xml" hidden></label>' +
      '      <button id="svg-sample" class="jt-btn" type="button">' + t("svg.sample") + '</button>' +
      '      <button id="svg-optimize" class="jt-btn" type="button">' + t("svg.optimize") + '</button>' +
      '      <label class="local-check"><input id="svg-strip-meta" type="checkbox" checked> <span>' + t("svg.stripMeta") + '</span></label>' +
      '      <label class="tool-field svg-precision-field"><span>' + t("svg.precision") + '</span><select id="svg-precision" class="settings-select"><option value="1">1</option><option value="2" selected>2</option><option value="3">3</option></select></label>' +
      '      <span id="svg-stats" class="jt-msg" role="status"></span>' +
      '    </div>' +
      '    <div class="svg-workspace">' +
      '      <div class="svg-editor-col">' +
      '        <label class="local-tool-field"><span>' + t("svg.source") + '</span><textarea id="svg-input" class="b64-textarea svg-textarea" spellcheck="false"></textarea></label>' +
      '      </div>' +
      '      <div class="svg-preview-col tool-panel">' +
      '        <div class="svg-preview-head">' +
      '          <strong>' + t("svg.preview") + '</strong>' +
      '          <div class="svg-bg-pills">' +
      '            <button type="button" class="jt-btn active" data-svg-bg="checker">' + t("svg.bgChecker") + '</button>' +
      '            <button type="button" class="jt-btn" data-svg-bg="light">' + t("svg.bgLight") + '</button>' +
      '            <button type="button" class="jt-btn" data-svg-bg="dark">' + t("svg.bgDark") + '</button>' +
      '          </div>' +
      '        </div>' +
      '        <div id="svg-stage" class="svg-stage svg-stage-checker"></div>' +
      '        <div class="svg-export-row">' +
      '          <button id="svg-copy-svg" class="jt-btn" type="button">' + t("svg.copySvg") + '</button>' +
      '          <button id="svg-dl-svg" class="jt-btn" type="button">' + t("svg.downloadSvg") + '</button>' +
      '          <select id="svg-png-scale" class="settings-select" aria-label="PNG scale"><option value="1">1x PNG</option><option value="2" selected>2x PNG</option><option value="4">4x PNG</option></select>' +
      '          <button id="svg-dl-png" class="jt-btn jt-btn-primary" type="button">' + t("svg.exportPng") + '</button>' +
      '          <button id="svg-copy-uri" class="jt-btn" type="button">Data URI</button>' +
      '          <button id="svg-copy-css" class="jt-btn" type="button">CSS</button>' +
      '          <button id="svg-copy-b64" class="jt-btn" type="button">Base64</button>' +
      '        </div>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    bindEvents();
    bindSvgEvents(parent);
    renderHistory();

    parent.querySelectorAll("#image-mode-tabs [data-image-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchImageMode(this.dataset.imageMode); });
    });

    var action = new URLSearchParams(window.location.search).get("action");
    var hash = (window.location.hash || "").replace("#", "");
    if (action === "svg" || hash === "svg" || window.__toolSubpage === "svg-optimizer") switchImageMode("svg");
  }

  function switchImageMode(mode) {
    activeMode = mode === "svg" ? "svg" : "raster";
    document.querySelectorAll("#image-mode-tabs [data-image-mode]").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.imageMode === activeMode);
    });
    var rasterPane = byId("image-pane-raster");
    var svgPane = byId("image-pane-svg");
    if (rasterPane) rasterPane.classList.toggle("hidden", activeMode !== "raster");
    if (svgPane) svgPane.classList.toggle("hidden", activeMode !== "svg");
  }

  function bindSvgEvents(parent) {
    var input = parent.querySelector("#svg-input");
    var stage = parent.querySelector("#svg-stage");
    var stats = parent.querySelector("#svg-stats");
    var currentClean = "";

    function renderPreview(raw) {
      var text = (raw || "").trim();
      if (!text) {
        currentClean = "";
        stage.innerHTML = "";
        stats.textContent = "";
        return;
      }
      try {
        currentClean = sanitizeSvg(text);
        stage.innerHTML = currentClean;
        var opt = optimizeSvg(text, {
          stripMetadata: parent.querySelector("#svg-strip-meta").checked,
          precision: Number(parent.querySelector("#svg-precision").value)
        });
        var rawBytes = new TextEncoder().encode(text).length;
        var optBytes = new TextEncoder().encode(opt).length;
        var pct = rawBytes ? Math.round((rawBytes - optBytes) / rawBytes * 100) : 0;
        stats.className = "jt-msg jt-msg-ok";
        stats.textContent = rawBytes + " B → " + optBytes + " B (" + (pct >= 0 ? "-" + pct : "+" + Math.abs(pct)) + "%)";
      } catch (e) {
        currentClean = "";
        stage.innerHTML = '<span class="svg-error">' + (e.message || t("svg.invalidSvg")) + '</span>';
        stats.className = "jt-msg jt-msg-error";
        stats.textContent = t("svg.invalidSvg");
      }
    }

    function copyVal(val, msgKey) {
      if (!val) return;
      navigator.clipboard.writeText(val).then(function () {
        if (window.showCopyToast) window.showCopyToast(t(msgKey || "svg.copied"));
      }).catch(function () {});
    }

    input.addEventListener("input", function () { renderPreview(this.value); });
    parent.querySelector("#svg-file").addEventListener("change", function () {
      var file = this.files && this.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () { input.value = reader.result; renderPreview(input.value); };
      reader.readAsText(file);
    });
    parent.querySelector("#svg-sample").addEventListener("click", function () { input.value = SAMPLE_SVG; renderPreview(SAMPLE_SVG); });
    parent.querySelector("#svg-optimize").addEventListener("click", function () {
      if (!input.value.trim()) return;
      try {
        input.value = optimizeSvg(input.value, {
          stripMetadata: parent.querySelector("#svg-strip-meta").checked,
          precision: Number(parent.querySelector("#svg-precision").value)
        });
        renderPreview(input.value);
      } catch (e) { renderPreview(input.value); }
    });
    parent.querySelectorAll("[data-svg-bg]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        parent.querySelectorAll("[data-svg-bg]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        stage.className = "svg-stage svg-stage-" + this.dataset.svgBg;
      });
    });
    parent.querySelector("#svg-copy-svg").addEventListener("click", function () { copyVal(currentClean || input.value); });
    parent.querySelector("#svg-copy-uri").addEventListener("click", function () { if (currentClean) copyVal(toSvgDataUri(currentClean)); });
    parent.querySelector("#svg-copy-css").addEventListener("click", function () { if (currentClean) copyVal('background-image: url("' + toSvgDataUri(currentClean) + '");'); });
    parent.querySelector("#svg-copy-b64").addEventListener("click", function () { if (currentClean) copyVal(toSvgBase64(currentClean)); });
    parent.querySelector("#svg-dl-svg").addEventListener("click", function () {
      if (!currentClean) return;
      var blob = new Blob([currentClean], { type: "image/svg+xml" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url; a.download = "icon.svg"; a.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    parent.querySelector("#svg-dl-png").addEventListener("click", function () {
      if (!currentClean) return;
      var scale = Number(parent.querySelector("#svg-png-scale").value) || 2;
      var dims = svgDimensions(currentClean);
      var url = URL.createObjectURL(new Blob([currentClean], { type: "image/svg+xml;charset=utf-8" }));
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement("canvas");
        canvas.width = dims.width * scale;
        canvas.height = dims.height * scale;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob(function (png) {
          if (!png) return;
          var pngUrl = URL.createObjectURL(png);
          var a = document.createElement("a");
          a.href = pngUrl; a.download = "icon_" + scale + "x.png"; a.click();
          setTimeout(function () { URL.revokeObjectURL(pngUrl); }, 1000);
        }, "image/png");
      };
      img.onerror = function () { URL.revokeObjectURL(url); };
      img.src = url;
    });

    input.value = SAMPLE_SVG;
    renderPreview(SAMPLE_SVG);
  }

  function bindEvents() {
    var dropzone = byId("image-dropzone");
    dropzone.addEventListener("dragover", function (event) { event.preventDefault(); dropzone.classList.add("dragover"); });
    dropzone.addEventListener("dragleave", function () { dropzone.classList.remove("dragover"); });
    dropzone.addEventListener("drop", function (event) {
      event.preventDefault();
      dropzone.classList.remove("dragover");
      handleFiles(event.dataTransfer.files);
    });
    byId("image-file").addEventListener("change", function () { handleFiles(this.files); });
    byId("image-replace").addEventListener("click", function () { byId("image-file").click(); });
    byId("image-width").addEventListener("input", function () { useRecommended = false; syncDimension("width"); clearOutput(); });
    byId("image-height").addEventListener("input", function () { useRecommended = false; syncDimension("height"); clearOutput(); });
    byId("image-format").addEventListener("change", function () { useRecommended = false; updateQualityVisibility(); clearOutput(); });
    byId("image-quality").addEventListener("input", function () { useRecommended = false; byId("image-quality-value").textContent = this.value + "%"; clearOutput(); });
    byId("image-target-kb").addEventListener("input", function () { useRecommended = false; clearOutput(); });
    byId("image-background").addEventListener("input", clearOutput);
    byId("image-lock-ratio").addEventListener("change", clearOutput);
    document.querySelectorAll("[data-scale]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!sourceImage) return;
        useRecommended = false;
        setDimensions(Math.max(1, Math.round(sourceImage.naturalWidth * Number(this.dataset.scale))), Math.max(1, Math.round(sourceImage.naturalHeight * Number(this.dataset.scale))));
        clearOutput();
      });
    });
    document.querySelectorAll("[data-max-edge]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!sourceImage) return;
        useRecommended = false;
        var scale = Math.min(1, Number(this.dataset.maxEdge) / Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight));
        setDimensions(Math.max(1, Math.round(sourceImage.naturalWidth * scale)), Math.max(1, Math.round(sourceImage.naturalHeight * scale)));
        clearOutput();
      });
    });
    byId("image-rotate-left").addEventListener("click", function () { rotation = (rotation + 270) % 360; updateTransformButtons(); clearOutput(); });
    byId("image-rotate-right").addEventListener("click", function () { rotation = (rotation + 90) % 360; updateTransformButtons(); clearOutput(); });
    byId("image-flip-x").addEventListener("click", function () { flipX = !flipX; updateTransformButtons(); clearOutput(); });
    byId("image-flip-y").addEventListener("click", function () { flipY = !flipY; updateTransformButtons(); clearOutput(); });
    byId("image-process").addEventListener("click", processImage);
    byId("image-download").addEventListener("click", downloadOutput);
    byId("image-download-all").addEventListener("click", downloadAll);
    byId("image-favicon-pack").addEventListener("click", exportFaviconPack);
    byId("image-reset").addEventListener("click", resetSettings);
    byId("image-recommended").addEventListener("click", applyRecommendedSettings);
    document.querySelectorAll("[data-crop-ratio]").forEach(function (button) {
      button.addEventListener("click", function () { applyCropPreset(this.dataset.cropRatio); });
    });
    ["image-crop-x", "image-crop-y", "image-crop-w", "image-crop-h"].forEach(function (id) {
      byId(id).addEventListener("input", function () { updateCropPreview(); clearOutput(); });
    });
    byId("image-wm-enabled").addEventListener("change", function () {
      byId("image-wm-fields").classList.toggle("hidden", !this.checked);
      clearOutput();
    });
    ["image-wm-text", "image-wm-opacity", "image-wm-size"].forEach(function (id) {
      byId(id).addEventListener("input", clearOutput);
    });
    document.addEventListener("paste", handlePaste);
  }

  function handleFiles(fileList) {
    var files = Array.from(fileList || []).filter(isImageFile);
    if (!files.length) { showMessage(t("image.invalidFile"), true); return; }
    batchFiles = files;
    batchResults = [];
    renderBatchList();
    handleFile(files[0]);
  }

  function handleFile(file) {
    if (!file) return;
    byId("image-drop-message").textContent = "";
    if (!isImageFile(file)) {
      showMessage(t("image.invalidFile"), true);
      return;
    }
    cleanupUrls();
    sourceFile = file;
    parseMetadata(file);
    loadSourceImage(file);
  }

  function loadSourceImage(file) {
    sourceUrl = URL.createObjectURL(file);
    var image = new Image();
    image.onload = function () {
      if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) {
        URL.revokeObjectURL(sourceUrl);
        sourceUrl = "";
        showMessage(t("image.tooLarge"), true);
        return;
      }
      sourceImage = image;
      aspectRatio = image.naturalWidth / image.naturalHeight;
      rotation = 0;
      flipX = false;
      flipY = false;
      setDimensions(image.naturalWidth, image.naturalHeight);
      byId("image-preview").src = sourceUrl;
      byId("image-preview").style.display = "block";
      byId("image-preview-empty").style.display = "none";
      byId("image-dropzone").classList.add("hidden");
      byId("image-workspace").classList.remove("hidden");
      byId("image-source-info").textContent = file.name + " · " + image.naturalWidth + " × " + image.naturalHeight + " · " + formatBytes(file.size);
      resetSettings();
    };
    image.onerror = function () {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      sourceUrl = "";
      if (isHeic(file)) {
        decodeHeic(file);
      } else {
        showMessage(t("image.loadFailed"), true);
      }
    };
    image.src = sourceUrl;
  }

  function decodeHeic(file) {
    showMessage(t("image.heicDecoding"), false);
    ensureScript("heicTo", HEIC_URL).then(function () {
      return window.HeicTo({ blob: file, type: "image/jpeg", quality: 0.95 });
    }).then(function (result) {
      var blob = Array.isArray(result) ? result[0] : result;
      sourceUrl = URL.createObjectURL(blob);
      var image = new Image();
      image.onload = function () {
        if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) {
          showMessage(t("image.tooLarge"), true);
          return;
        }
        sourceImage = image;
        aspectRatio = image.naturalWidth / image.naturalHeight;
        byId("image-preview").src = sourceUrl;
        byId("image-preview").style.display = "block";
        byId("image-preview-empty").style.display = "none";
        byId("image-dropzone").classList.add("hidden");
        byId("image-workspace").classList.remove("hidden");
        byId("image-source-info").textContent = file.name + " · " + image.naturalWidth + " × " + image.naturalHeight + " · " + formatBytes(file.size) + " · HEIC/HEIF";
        resetSettings();
      };
      image.onerror = function () { showMessage(t("image.heicFailed"), true); };
      image.src = sourceUrl;
    }).catch(function () { showMessage(t("image.heicFailed"), true); });
  }

  function applyCropPreset(ratio) {
    cropMode = ratio;
    document.querySelectorAll("[data-crop-ratio]").forEach(function (btn) {
      btn.classList.toggle("jt-btn-primary", btn.dataset.cropRatio === ratio);
    });
    byId("image-crop-fields").classList.toggle("hidden", ratio === "off");
    if (ratio !== "off" && sourceImage) {
      if (ratio === "free") {
        byId("image-crop-x").value = 5;
        byId("image-crop-y").value = 5;
        byId("image-crop-w").value = 90;
        byId("image-crop-h").value = 90;
      } else {
        var parts = ratio.split(":").map(Number);
        var targetRatio = parts[0] / parts[1];
        var imgW = sourceImage.naturalWidth;
        var imgH = sourceImage.naturalHeight;
        var wPct, hPct;
        if (imgW / imgH > targetRatio) {
          hPct = 100;
          wPct = Math.round((imgH * targetRatio / imgW) * 100);
        } else {
          wPct = 100;
          hPct = Math.round((imgW / targetRatio / imgH) * 100);
        }
        byId("image-crop-x").value = Math.max(0, Math.floor((100 - wPct) / 2));
        byId("image-crop-y").value = Math.max(0, Math.floor((100 - hPct) / 2));
        byId("image-crop-w").value = Math.max(5, Math.min(100, wPct));
        byId("image-crop-h").value = Math.max(5, Math.min(100, hPct));
      }
      var rect = getCropRect(sourceImage);
      setDimensions(rect.sw, rect.sh);
    } else if (sourceImage) {
      setDimensions(sourceImage.naturalWidth, sourceImage.naturalHeight);
    }
    updateCropPreview();
    clearOutput();
  }

  function getCropRect(image) {
    if (!image) return { sx: 0, sy: 0, sw: 0, sh: 0 };
    if (cropMode === "off") return { sx: 0, sy: 0, sw: image.naturalWidth, sh: image.naturalHeight };
    var x = Math.max(0, Math.min(95, Number(byId("image-crop-x").value) || 0));
    var y = Math.max(0, Math.min(95, Number(byId("image-crop-y").value) || 0));
    var w = Math.max(5, Math.min(100 - x, Number(byId("image-crop-w").value) || 100));
    var h = Math.max(5, Math.min(100 - y, Number(byId("image-crop-h").value) || 100));
    return {
      sx: Math.round(image.naturalWidth * x / 100),
      sy: Math.round(image.naturalHeight * y / 100),
      sw: Math.max(1, Math.round(image.naturalWidth * w / 100)),
      sh: Math.max(1, Math.round(image.naturalHeight * h / 100))
    };
  }

  function updateCropPreview() {
    var overlay = byId("image-crop-overlay");
    if (!overlay) return;
    if (cropMode === "off") {
      overlay.classList.add("hidden");
      return;
    }
    var x = Math.max(0, Math.min(95, Number(byId("image-crop-x").value) || 0));
    var y = Math.max(0, Math.min(95, Number(byId("image-crop-y").value) || 0));
    var w = Math.max(5, Math.min(100 - x, Number(byId("image-crop-w").value) || 100));
    var h = Math.max(5, Math.min(100 - y, Number(byId("image-crop-h").value) || 100));
    overlay.classList.remove("hidden");
    overlay.style.left = x + "%";
    overlay.style.top = y + "%";
    overlay.style.width = w + "%";
    overlay.style.height = h + "%";
  }

  function drawWatermark(context, canvasW, canvasH) {
    if (!byId("image-wm-enabled") || !byId("image-wm-enabled").checked) return;
    var text = (byId("image-wm-text").value || "").trim();
    if (!text) return;
    var opacity = Math.max(0.05, Math.min(0.7, (Number(byId("image-wm-opacity").value) || 25) / 100));
    var size = Math.max(12, Math.min(120, Number(byId("image-wm-size").value) || 28));
    context.save();
    context.globalAlpha = opacity;
    context.fillStyle = "#ffffff";
    context.strokeStyle = "rgba(0,0,0,0.45)";
    context.lineWidth = Math.max(1, size / 14);
    context.font = "600 " + size + "px system-ui, -apple-system, sans-serif";
    context.textBaseline = "middle";
    var stepX = Math.max(size * 5, context.measureText(text).width + size * 2);
    var stepY = size * 4;
    context.translate(canvasW / 2, canvasH / 2);
    context.rotate(-Math.PI / 6);
    var diag = Math.hypot(canvasW, canvasH);
    for (var y = -diag; y <= diag; y += stepY) {
      for (var x = -diag; x <= diag; x += stepX) {
        context.strokeText(text, x, y);
        context.fillText(text, x, y);
      }
    }
    context.restore();
  }

  function resetSettings() {
    if (!sourceImage) return;
    rotation = 0;
    flipX = false;
    flipY = false;
    cropMode = "off";
    document.querySelectorAll("[data-crop-ratio]").forEach(function (btn) {
      btn.classList.toggle("jt-btn-primary", btn.dataset.cropRatio === "off");
    });
    if (byId("image-crop-fields")) byId("image-crop-fields").classList.add("hidden");
    updateCropPreview();
    aspectRatio = sourceImage.naturalWidth / sourceImage.naturalHeight;
    byId("image-lock-ratio").checked = true;
    byId("image-background").value = "#ffffff";
    applyRecommendedSettings();
  }

  function applyRecommendedSettings() {
    if (!sourceImage) return;
    useRecommended = true;
    var scale = Math.min(1, 2560 / Math.max(sourceImage.naturalWidth, sourceImage.naturalHeight));
    setDimensions(Math.max(1, Math.round(sourceImage.naturalWidth * scale)), Math.max(1, Math.round(sourceImage.naturalHeight * scale)));
    byId("image-lock-ratio").checked = true;
    byId("image-format").value = "image/webp";
    byId("image-quality").value = 82;
    byId("image-quality-value").textContent = "82%";
    byId("image-target-kb").value = "";
    updateQualityVisibility();
    clearOutput();
    showMessage(t("image.recommendedApplied"), false);
  }

  function parseMetadata(file) {
    var details = byId("image-metadata");
    var grid = byId("image-metadata-grid");
    var note = byId("image-metadata-note");
    details.classList.add("hidden");
    grid.innerHTML = "";
    note.textContent = t("image.metadataReading");
    ensureScript("exifr", EXIFR_URL).then(function () {
      return window.exifr.parse(file, { tiff: true, ifd0: true, exif: true, gps: true, translateValues: true, reviveValues: true });
    }).then(function (metadata) {
      var rows = metadataRows(metadata || {});
      details.classList.remove("hidden");
      if (!rows.length) {
        grid.innerHTML = '<span class="image-metadata-empty">' + t("image.metadataEmpty") + '</span>';
      } else {
        grid.innerHTML = rows.map(function (row) {
          return '<div><span>' + escapeHtml(row[0]) + '</span><strong>' + escapeHtml(row[1]) + '</strong></div>';
        }).join("");
      }
      note.textContent = t("image.metadataLocal");
    }).catch(function () {
      details.classList.remove("hidden");
      grid.innerHTML = '<span class="image-metadata-empty">' + t("image.metadataUnreadable") + '</span>';
      note.textContent = t("image.metadataLocal");
    });
  }

  function metadataRows(metadata) {
    var rows = [];
    addMetadata(rows, t("image.camera"), [metadata.Make, metadata.Model].filter(Boolean).join(" "));
    addMetadata(rows, t("image.lens"), metadata.LensModel || metadata.Lens || metadata.LensInfo);
    addMetadata(rows, t("image.dateTaken"), formatMetadataValue(metadata.DateTimeOriginal || metadata.CreateDate || metadata.DateTimeDigitized || metadata.ModifyDate));
    addMetadata(rows, t("image.software"), metadata.Software);
    addMetadata(rows, t("image.exposure"), exposureText(metadata.ExposureTime));
    addMetadata(rows, t("image.aperture"), metadata.FNumber ? "f/" + trimNumber(metadata.FNumber) : "");
    addMetadata(rows, "ISO", metadata.ISO || metadata.ISOSpeedRatings);
    addMetadata(rows, t("image.focalLength"), metadata.FocalLength ? trimNumber(metadata.FocalLength) + " mm" : "");
    addMetadata(rows, t("image.orientation"), metadata.Orientation);
    var latitude = metadata.latitude != null ? metadata.latitude : metadata.GPSLatitude;
    var longitude = metadata.longitude != null ? metadata.longitude : metadata.GPSLongitude;
    if (typeof latitude === "number" && typeof longitude === "number") {
      addMetadata(rows, t("image.location"), latitude.toFixed(6) + ", " + longitude.toFixed(6));
    }
    return rows;
  }

  function addMetadata(rows, label, value) {
    if (value !== undefined && value !== null && String(value).trim()) rows.push([label, String(value)]);
  }

  function formatMetadataValue(value) {
    if (value instanceof Date && !isNaN(value.getTime())) return value.toLocaleString();
    return value || "";
  }

  function exposureText(value) {
    if (!value) return "";
    if (value < 1) return "1/" + Math.round(1 / value) + " s";
    return trimNumber(value) + " s";
  }

  function trimNumber(value) { return Number(value).toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1"); }
  function isHeic(file) { return /image\/(heic|heif)/i.test(file.type) || /\.(heic|heif)$/i.test(file.name); }
  function isImageFile(file) { return !!file && ((file.type && file.type.indexOf("image/") === 0) || isHeic(file)); }

  function ensureScript(name, url) {
    if (scriptPromises[name]) return scriptPromises[name];
    scriptPromises[name] = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = url;
      script.onload = resolve;
      script.onerror = function () { delete scriptPromises[name]; reject(new Error("load failed")); };
      document.head.appendChild(script);
    });
    return scriptPromises[name];
  }

  function setDimensions(width, height) {
    syncingSize = true;
    byId("image-width").value = width;
    byId("image-height").value = height;
    syncingSize = false;
  }

  function syncDimension(changed) {
    if (syncingSize || !sourceImage || !byId("image-lock-ratio").checked) return;
    var width = Number(byId("image-width").value);
    var height = Number(byId("image-height").value);
    syncingSize = true;
    if (changed === "width" && width > 0) byId("image-height").value = Math.max(1, Math.round(width / aspectRatio));
    if (changed === "height" && height > 0) byId("image-width").value = Math.max(1, Math.round(height * aspectRatio));
    syncingSize = false;
  }

  function updateTransformButtons() {
    byId("image-flip-x").classList.toggle("active", flipX);
    byId("image-flip-y").classList.toggle("active", flipY);
    var transform = "rotate(" + rotation + "deg) scale(" + (flipX ? -1 : 1) + "," + (flipY ? -1 : 1) + ")";
    byId("image-preview").style.transform = transform;
  }

  function updateQualityVisibility() {
    byId("image-quality-row").classList.toggle("hidden", byId("image-format").value === "image/png");
  }

  async function processImage() {
    if (!sourceImage) return;
    if (batchFiles.length > 1) { processBatch(); return; }
    var processButton = byId("image-process");
    processButton.disabled = true;
    processButton.textContent = t("image.processingButton");
    var width = Math.round(Number(byId("image-width").value));
    var height = Math.round(Number(byId("image-height").value));
    if (!width || !height || width < 1 || height < 1 || width > 20000 || height > 20000 || width * height > MAX_PIXELS) {
      showMessage(t("image.invalidSize"), true);
      processButton.disabled = false;
      processButton.textContent = t("image.process");
      return;
    }
    var rotated = rotation === 90 || rotation === 270;
    var canvas = document.createElement("canvas");
    canvas.width = rotated ? height : width;
    canvas.height = rotated ? width : height;
    var context = canvas.getContext("2d");
    var mime = byId("image-format").value;
    if (mime === "image/jpeg") {
      context.fillStyle = byId("image-background").value;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    var crop = getCropRect(sourceImage);
    context.drawImage(sourceImage, crop.sx, crop.sy, crop.sw, crop.sh, -width / 2, -height / 2, width, height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    drawWatermark(context, canvas.width, canvas.height);
    var quality = Number(byId("image-quality").value) / 100;
    var targetBytes = Math.max(0, Number(byId("image-target-kb").value) * 1024);
    try {
      var blob = await encodeCanvas(canvas, mime, quality, targetBytes);
      processButton.disabled = false;
      processButton.textContent = t("image.process");
      if (!blob) { showMessage(t("image.exportFailed"), true); return; }
      if (outputUrl) URL.revokeObjectURL(outputUrl);
      outputBlob = blob;
      outputUrl = URL.createObjectURL(blob);
      byId("image-preview").src = outputUrl;
      byId("image-preview").style.transform = "none";
      byId("image-download").disabled = false;
      var saved = sourceFile.size - blob.size;
      var savingText = saved > 0 ? t("image.savedSize").replace("{percent}", Math.round(saved / sourceFile.size * 100)) : t("image.sizeIncreased");
      var targetText = targetBytes ? " · " + (blob.size <= targetBytes ? t("image.targetReached") : t("image.targetNotReached")) : "";
      byId("image-result-info").innerHTML = '<strong>' + formatBytes(blob.size) + '</strong><span>' + canvas.width + ' × ' + canvas.height + ' · ' + savingText + targetText + ' · ' + t("image.metadataRemoved") + '</span>';
      saveHistory({ name: sourceFile.name, width: canvas.width, height: canvas.height, size: blob.size, format: mime, time: Date.now() });
      renderHistory();
    } catch (error) {
      processButton.disabled = false;
      processButton.textContent = t("image.process");
      showMessage(error.message || t("image.exportFailed"), true);
    }
  }

  async function encodeCanvas(canvas, mime, quality, targetBytes) {
    if (!targetBytes || mime === "image/png") return canvasToBlob(canvas, mime, quality);
    var low = 0.1;
    var high = Math.max(low, Math.min(0.98, quality));
    var best = null;
    for (var attempt = 0; attempt < 7; attempt++) {
      var candidateQuality = (low + high) / 2;
      var candidate = await canvasToBlob(canvas, mime, candidateQuality);
      if (candidate.size <= targetBytes) {
        best = candidate;
        low = candidateQuality;
      } else {
        high = candidateQuality;
      }
    }
    return best || canvasToBlob(canvas, mime, 0.1);
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error(t("image.exportFailed"))); }, mime, quality);
    });
  }

  function downloadOutput() {
    if (!outputBlob || !sourceFile) return;
    var downloadButton = byId("image-download");
    downloadButton.disabled = true;
    downloadButton.textContent = t("image.downloadingButton");
    var extension = byId("image-format").value.split("/")[1].replace("jpeg", "jpg");
    var baseName = sourceFile.name.replace(/\.[^.]+$/, "") || "image";
    var link = document.createElement("a");
    link.href = outputUrl;
    link.download = baseName + "_processed_" + timestampName() + "." + extension;
    link.click();
    showCopyToast(t("image.downloaded"));
    setTimeout(function () {
      if (!outputBlob) return;
      downloadButton.disabled = false;
      downloadButton.textContent = t("image.download");
    }, 800);
  }

  async function processBatch() {
    var button = byId("image-process");
    var scale = Number(byId("image-width").value) / sourceImage.naturalWidth;
    var mime = byId("image-format").value;
    var quality = Number(byId("image-quality").value) / 100;
    var targetBytes = Math.max(0, Number(byId("image-target-kb").value) * 1024);
    var stamp = timestampName();
    batchResults = [];
    button.disabled = true;
    try {
      for (var index = 0; index < batchFiles.length; index++) {
        button.textContent = t("image.batchProgress").replace("{current}", index + 1).replace("{total}", batchFiles.length);
        var file = batchFiles[index];
        var decoded = await decodeFile(file);
        var fileScale = useRecommended ? Math.min(1, 2560 / Math.max(decoded.image.naturalWidth, decoded.image.naturalHeight)) : scale;
        var width = Math.max(1, Math.round(decoded.image.naturalWidth * fileScale));
        var height = Math.max(1, Math.round(decoded.image.naturalHeight * fileScale));
        if (width * height > MAX_PIXELS) throw new Error(t("image.invalidSize"));
        var blob = await renderBlob(decoded.image, width, height, mime, quality, targetBytes);
        URL.revokeObjectURL(decoded.url);
        var extension = mime.split("/")[1].replace("jpeg", "jpg");
        var baseName = file.name.replace(/\.[^.]+$/, "") || "image";
        batchResults.push({ blob: blob, name: baseName + "_compressed_" + stamp + "." + extension });
        renderBatchList();
      }
      byId("image-download-all").classList.remove("hidden");
      byId("image-download-all").disabled = false;
      var totalSize = batchResults.reduce(function (sum, item) { return sum + item.blob.size; }, 0);
      byId("image-result-info").innerHTML = '<strong>' + t("image.batchDone").replace("{count}", batchResults.length) + '</strong><span>' + t("image.batchTotal").replace("{size}", formatBytes(totalSize)) + '</span>';
    } catch (error) {
      showMessage(error.message || t("image.exportFailed"), true);
    } finally {
      button.disabled = false;
      button.textContent = t("image.process");
    }
  }

  async function decodeFile(file) {
    var blob = file;
    if (isHeic(file)) {
      await ensureScript("heicTo", HEIC_URL);
      blob = await window.HeicTo({ blob: file, type: "image/jpeg", quality: 0.95 });
    }
    var url = URL.createObjectURL(blob);
    var image = await new Promise(function (resolve, reject) {
      var element = new Image();
      element.onload = function () { resolve(element); };
      element.onerror = reject;
      element.src = url;
    });
    return { image: image, url: url };
  }

  function renderBlob(image, width, height, mime, quality, targetBytes) {
    var rotated = rotation === 90 || rotation === 270;
    var canvas = document.createElement("canvas");
    canvas.width = rotated ? height : width;
    canvas.height = rotated ? width : height;
    var context = canvas.getContext("2d");
    if (mime === "image/jpeg") { context.fillStyle = byId("image-background").value; context.fillRect(0, 0, canvas.width, canvas.height); }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(rotation * Math.PI / 180);
    context.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    var crop = getCropRect(image);
    context.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, -width / 2, -height / 2, width, height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    drawWatermark(context, canvas.width, canvas.height);
    return encodeCanvas(canvas, mime, quality, targetBytes);
  }

  function buildIcoFromPngs(entries) {
    var count = entries.length;
    var headerSize = 6 + count * 16;
    var totalSize = headerSize + entries.reduce(function (s, e) { return s + e.bytes.length; }, 0);
    var buffer = new ArrayBuffer(totalSize);
    var view = new DataView(buffer);
    var out = new Uint8Array(buffer);
    view.setUint16(0, 0, true);
    view.setUint16(2, 1, true);
    view.setUint16(4, count, true);
    var offset = headerSize;
    entries.forEach(function (entry, idx) {
      var pos = 6 + idx * 16;
      view.setUint8(pos, entry.size >= 256 ? 0 : entry.size);
      view.setUint8(pos + 1, entry.size >= 256 ? 0 : entry.size);
      view.setUint8(pos + 2, 0);
      view.setUint8(pos + 3, 0);
      view.setUint16(pos + 4, 1, true);
      view.setUint16(pos + 6, 32, true);
      view.setUint32(pos + 8, entry.bytes.length, true);
      view.setUint32(pos + 12, offset, true);
      out.set(entry.bytes, offset);
      offset += entry.bytes.length;
    });
    return new Blob([buffer], { type: "image/x-icon" });
  }

  async function exportFaviconPack() {
    if (!sourceImage) return;
    var btn = byId("image-favicon-pack");
    btn.disabled = true;
    btn.textContent = t("image.zippingButton");
    try {
      await ensureScript("JSZip", JSZIP_URL);
      var zip = new window.JSZip();
      var sizes = [
        [16, "favicon-16x16.png"],
        [32, "favicon-32x32.png"],
        [48, "favicon-48x48.png"],
        [180, "apple-touch-icon.png"],
        [192, "android-chrome-192x192.png"],
        [512, "android-chrome-512x512.png"]
      ];
      var crop = getCropRect(sourceImage);
      var side = Math.min(crop.sw, crop.sh);
      var sx = crop.sx + Math.floor((crop.sw - side) / 2);
      var sy = crop.sy + Math.floor((crop.sh - side) / 2);
      var icoEntries = [];
      for (var i = 0; i < sizes.length; i++) {
        var sz = sizes[i][0];
        var name = sizes[i][1];
        var c = document.createElement("canvas");
        c.width = sz;
        c.height = sz;
        var ctx = c.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(sourceImage, sx, sy, side, side, 0, 0, sz, sz);
        var pngBlob = await canvasToBlob(c, "image/png", 1);
        zip.file(name, pngBlob);
        if (sz <= 48) {
          var ab = await pngBlob.arrayBuffer();
          icoEntries.push({ size: sz, bytes: new Uint8Array(ab) });
        }
      }
      zip.file("favicon.ico", buildIcoFromPngs(icoEntries));
      zip.file("README.txt", '<link rel="icon" href="/favicon.ico" sizes="any">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n');
      var zipBlob = await zip.generateAsync({ type: "blob", compression: "STORE" });
      var url = URL.createObjectURL(zipBlob);
      var link = document.createElement("a");
      link.href = url;
      link.download = "favicon_pack_" + timestampName() + ".zip";
      link.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showCopyToast(t("image.faviconDone"));
    } catch (error) {
      showMessage(error.message || t("image.exportFailed"), true);
    } finally {
      btn.disabled = false;
      btn.textContent = t("image.faviconPack");
    }
  }

  async function downloadAll() {
    if (!batchResults.length) return;
    var button = byId("image-download-all");
    button.disabled = true;
    button.textContent = t("image.zippingButton");
    try {
      await ensureScript("JSZip", JSZIP_URL);
      var zip = new window.JSZip();
      batchResults.forEach(function (item) { zip.file(item.name, item.blob); });
      var blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = "images_compressed_" + timestampName() + ".zip";
      link.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } finally {
      button.disabled = false;
      button.textContent = t("image.downloadAll");
    }
  }

  function renderBatchList() {
    var target = byId("image-batch-list");
    if (!target) return;
    if (batchFiles.length < 2) { target.innerHTML = ""; return; }
    target.innerHTML = '<strong>' + t("image.batchSelected").replace("{count}", batchFiles.length) + '</strong>' + batchFiles.map(function (file, index) {
      var result = batchResults[index];
      var sizeSummary = "";
      if (result) {
        var difference = file.size - result.blob.size;
        var percentage = file.size ? Math.round(Math.abs(difference) / file.size * 100) : 0;
        var changeText = difference >= 0
          ? t("image.batchReduced").replace("{percent}", percentage)
          : t("image.batchIncreased").replace("{percent}", percentage);
        sizeSummary = ' · ' + t("image.batchSizeSummary")
          .replace("{original}", formatBytes(file.size))
          .replace("{compressed}", formatBytes(result.blob.size))
          .replace("{change}", changeText);
      } else {
        sizeSummary = ' · ' + t("image.batchOriginalSize").replace("{size}", formatBytes(file.size));
      }
      return '<span>' + escapeHtml(file.name) + sizeSummary + '</span>';
    }).join("");
  }

  function clearOutput() {
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    outputUrl = "";
    outputBlob = null;
    if (byId("image-download")) {
      byId("image-download").disabled = true;
      byId("image-download").textContent = t("image.download");
    }
    if (byId("image-download-all")) {
      byId("image-download-all").disabled = true;
      byId("image-download-all").textContent = t("image.downloadAll");
      byId("image-download-all").classList.add("hidden");
    }
    batchResults = [];
    renderBatchList();
    if (byId("image-result-info")) byId("image-result-info").innerHTML = "";
    if (sourceUrl && byId("image-preview")) byId("image-preview").src = sourceUrl;
    if (byId("image-preview")) updateTransformButtons();
  }

  function showMessage(message, error) {
    var dropMessage = byId("image-drop-message");
    if (dropMessage && byId("image-workspace").classList.contains("hidden")) {
      dropMessage.textContent = message;
      return;
    }
    var target = byId("image-result-info");
    if (!target) return;
    target.innerHTML = '<span class="' + (error ? "image-error" : "image-success") + '">' + escapeHtml(message) + '</span>';
  }

  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; }
  }

  function saveHistory(entry) {
    var history = loadHistory();
    history.unshift(entry);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY)));
  }

  function renderHistory() {
    var target = byId("image-history");
    if (!target) return;
    var history = loadHistory();
    if (!history.length) { target.innerHTML = ""; return; }
    target.innerHTML = '<span class="history-label">' + t("history.label") + '</span>' + history.map(function (item) {
      return '<span class="history-item" title="' + escapeHtml(item.name) + '">' + escapeHtml(item.name) + ' · ' + item.width + '×' + item.height + ' · ' + formatBytes(item.size) + '</span>';
    }).join("");
  }

  function cleanupUrls() {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (outputUrl) URL.revokeObjectURL(outputUrl);
    sourceUrl = "";
    outputUrl = "";
  }

  function cleanup() {
    cleanupUrls();
    sourceFile = null;
    sourceImage = null;
    outputBlob = null;
    batchFiles = [];
    batchResults = [];
  }

  function timestampName() {
    var date = new Date();
    return date.getFullYear() + String(date.getMonth() + 1).padStart(2, "0") + String(date.getDate()).padStart(2, "0") + String(date.getHours()).padStart(2, "0") + String(date.getMinutes()).padStart(2, "0") + String(date.getSeconds()).padStart(2, "0") + String(date.getMilliseconds()).padStart(3, "0");
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 1) return "0 B";
    var units = ["B", "KB", "MB", "GB"];
    var index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return (bytes / Math.pow(1024, index)).toFixed(index ? 2 : 0) + " " + units[index];
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (character) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character];
    });
  }

  return { init: init, cleanup: cleanup, deactivate: deactivate, sanitizeSvg: sanitizeSvg, optimizeSvg: optimizeSvg };
})();
