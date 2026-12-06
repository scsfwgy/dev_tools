// Encoder Tool — multi-type codec: URL, UTF-8 hex, Unicode escapes, ASCII/Native.
var EncoderTool = (function () {
  var HISTORY_KEY = "encoder_history";
  var MAX_HISTORY = 20;
  var currentTab = "url";
  var currentMode = "encode";
  var explicitMode = false;

  var TABS = ["url", "utf8", "unicode", "native", "base64", "base64File", "base32", "base16", "html", "jsonEscape", "punycode"];
  var fileData = null;

  function t(key) { return (window.__t && window.__t(key)) || key; }

  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; }
  }

  function saveHistory(input) {
    var list = loadHistory();
    var idx = list.indexOf(input);
    if (idx !== -1) list.splice(idx, 1);
    list.unshift(input);
    if (list.length > MAX_HISTORY) list.pop();
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  }

  function init(parent) {
    parent.innerHTML =
      '<div class="enc-tool">' +
      '  <div class="b64-tabs" id="enc-tabs">' +
      '    <button class="b64-tab active" data-tab="url">' + t("encoder.tabUrl") + '</button>' +
      '    <button class="b64-tab" data-tab="utf8">' + t("encoder.tabUtf8") + '</button>' +
      '    <button class="b64-tab" data-tab="unicode">' + t("encoder.tabUnicode") + '</button>' +
      '    <button class="b64-tab" data-tab="native">' + t("encoder.tabNative") + '</button>' +
      '    <button class="b64-tab" data-tab="base64">' + t("encoder.tabBase64") + '</button>' +
      '    <button class="b64-tab" data-tab="base64File">' + t("encoder.tabBase64File") + '</button>' +
      '    <button class="b64-tab" data-tab="base32">' + t("encoder.tabBase32") + '</button>' +
      '    <button class="b64-tab" data-tab="base16">' + t("encoder.tabBase16") + '</button>' +
      '    <button class="b64-tab" data-tab="html">' + t("encoder.tabHtml") + '</button>' +
      '    <button class="b64-tab" data-tab="jsonEscape">' + t("encoder.tabJsonEscape") + '</button>' +
      '    <button class="b64-tab" data-tab="punycode">' + t("encoder.tabPunycode") + '</button>' +
      '  </div>' +
      '  <div id="enc-text-pane">' +
      '    <div class="enc-toolbar">' +
      '      <button id="enc-encode" class="jt-btn jt-btn-primary">' + t("encoder.encode") + '</button>' +
      '      <button id="enc-decode" class="jt-btn">' + t("encoder.decode") + '</button>' +
      '      <button id="enc-swap" class="jt-btn">' + t("encoder.swap") + '</button>' +
      '      <button id="enc-copy" class="jt-btn">' + t("encoder.copy") + '</button>' +
      '      <button id="enc-open-json" class="jt-btn hidden">' + t("encoder.openInJson") + '</button>' +
      '      <button id="enc-open-jwt" class="jt-btn hidden">' + t("encoder.openInJwt") + '</button>' +
      '      <span id="enc-msg" class="jt-msg"></span>' +
      '    </div>' +
      '    <div class="enc-panes">' +
      '      <textarea id="enc-input" class="enc-textarea" placeholder="' + t("encoder.inputPlaceholder") + '"></textarea>' +
      '      <textarea id="enc-output" class="enc-textarea" readonly placeholder="' + t("encoder.outputPlaceholder") + '"></textarea>' +
      '    </div>' +
      '  </div>' +
      '  <div id="enc-file-pane" class="b64-pane hidden">' +
      '    <div class="b64-file-grid">' +
      '      <div class="b64-file-card">' +
      '        <div class="b64-dropzone" id="enc-b64-dropzone">' +
      '          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>' +
      '          <p class="b64-drop-text">' + t("base64.dropText") + '</p>' +
      '          <p class="b64-or">' + t("base64.or") + '</p>' +
      '          <label class="jt-btn jt-btn-primary b64-file-btn">' + t("base64.chooseFile") + '<input type="file" id="enc-b64-file-input" hidden></label>' +
      '        </div>' +
      '        <div id="enc-b64-file-info" class="b64-file-info hidden">' +
      '          <span id="enc-b64-file-name"></span>' +
      '          <span id="enc-b64-file-size"></span>' +
      '          <button id="enc-b64-copy-file" class="jt-btn">' + t("base64.copyBase64") + '</button>' +
      '        </div>' +
      '      </div>' +
      '      <div class="b64-file-card">' +
      '        <textarea id="enc-b64-decode-input" class="b64-textarea" placeholder="' + t("base64.pasteBase64") + '"></textarea>' +
      '        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">' +
      '          <button id="enc-b64-download" class="jt-btn jt-btn-primary b64-dl-btn">' + t("base64.download") + '</button>' +
      '          <span id="enc-b64-msg" class="jt-msg"></span>' +
      '        </div>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '  <div id="encoder-history" class="history-bar"></div>' +
      '</div>';

    bindEvents();
    renderHistory();

    var action = new URLSearchParams(window.location.search).get("action");
    var hash = (window.location.hash || "").replace("#", "");
    var initialTab = action || hash;
    if (window.__toolSubpage === "base64-file" || initialTab === "base64-file") initialTab = "base64File";
    if (initialTab && TABS.includes(initialTab)) switchTab(initialTab);
  }

  function bindEvents() {
    // tab clicks
    document.querySelectorAll("#enc-tabs .b64-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(this.dataset.tab);
      });
    });

    document.getElementById("enc-encode").addEventListener("click", function () {
      currentMode = "encode";
      explicitMode = true;
      updateUI();
      convert();
    });
    document.getElementById("enc-decode").addEventListener("click", function () {
      currentMode = "decode";
      explicitMode = true;
      updateUI();
      convert();
    });
    document.getElementById("enc-swap").addEventListener("click", function () {
      var input = document.getElementById("enc-input");
      var output = document.getElementById("enc-output");
      input.value = output.value;
      // swap mode so the pasted result can be decoded back
      currentMode = currentMode === "encode" ? "decode" : "encode";
      explicitMode = true;
      updateUI();
      convert();
    });
    document.getElementById("enc-copy").addEventListener("click", function () {
      var val = document.getElementById("enc-output").value;
      if (!val) return;
      navigator.clipboard.writeText(val);
      showCopyToast(t("encoder.copied"));
    });
    document.getElementById("enc-open-json").addEventListener("click", function () {
      var val = document.getElementById("enc-output").value;
      if (val && window.__openToolWithPayload) window.__openToolWithPayload("json", val);
    });
    document.getElementById("enc-open-jwt").addEventListener("click", function () {
      var val = document.getElementById("enc-output").value;
      if (val && window.__openToolWithPayload) window.__openToolWithPayload("jwt", val);
    });

    var input = document.getElementById("enc-input");
    input.addEventListener("input", function () {
      if (!this.value.trim()) { explicitMode = false; }
      if (!explicitMode) autoDetect();
      convert();
    });
    input.addEventListener("blur", function () {
      var raw = input.value.trim();
      if (raw) { saveHistory(raw); renderHistory(); }
    });

    // file base64 events
    var drop = document.getElementById("enc-b64-dropzone");
    drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("b64-dragover"); });
    drop.addEventListener("dragleave", function () { drop.classList.remove("b64-dragover"); });
    drop.addEventListener("drop", function (e) { e.preventDefault(); drop.classList.remove("b64-dragover"); handleBase64File(e.dataTransfer.files[0]); });
    document.getElementById("enc-b64-file-input").addEventListener("change", function () {
      if (this.files[0]) handleBase64File(this.files[0]);
    });
    document.getElementById("enc-b64-copy-file").addEventListener("click", function () {
      if (fileData) { navigator.clipboard.writeText(fileData.base64); showCopyToast(t("base64.copied")); }
    });
    document.getElementById("enc-b64-download").addEventListener("click", downloadBase64File);
  }

  function handleBase64File(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var full = reader.result;
      fileData = { name: file.name, size: formatFileSize(file.size), type: file.type, base64: full };
      document.getElementById("enc-b64-file-name").textContent = file.name + " (" + fileData.type + ")";
      document.getElementById("enc-b64-file-size").textContent = fileData.size;
      document.getElementById("enc-b64-file-info").classList.remove("hidden");
      document.getElementById("enc-b64-decode-input").value = full;
      setFileMsg("✓ " + t("base64.encoded"), false);
    };
    reader.readAsDataURL(file);
  }

  function downloadBase64File() {
    var base64 = document.getElementById("enc-b64-decode-input").value.trim();
    if (!base64) { setFileMsg("✗ " + t("base64.noInput"), true); return; }
    try {
      var mime = "application/octet-stream";
      var raw = base64;
      var m = base64.match(/^data:([^;]*);base64,(.*)$/);
      if (m) { mime = m[1] || mime; raw = m[2]; }
      var binary = atob(raw);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      var blob = new Blob([bytes], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = inferFilename(mime);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFileMsg("✓ " + t("base64.downloaded"), false);
    } catch (e) {
      setFileMsg("✗ " + e.message, true);
    }
  }

  function inferFilename(mime) {
    var map = { "image/png":"file.png","image/jpeg":"file.jpg","image/gif":"file.gif","image/webp":"file.webp",
                "application/pdf":"file.pdf","text/plain":"file.txt","application/zip":"file.zip",
                "application/json":"file.json","text/html":"file.html","text/css":"file.css" };
    return map[mime] || "download";
  }

  function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / 1048576).toFixed(1) + " MB";
  }

  function setFileMsg(text, isError) {
    var el = document.getElementById("enc-b64-msg");
    if (!el) return;
    el.textContent = text;
    el.className = "jt-msg" + (isError ? " jt-msg-error" : " jt-msg-ok");
  }

  function switchTab(tab) {
    if (!TABS.includes(tab)) return;
    currentTab = tab;
    document.querySelectorAll("#enc-tabs .b64-tab").forEach(function (btn) {
      btn.className = "b64-tab" + (btn.dataset.tab === tab ? " active" : "");
    });
    var isFile = tab === "base64File";
    document.getElementById("enc-text-pane").classList.toggle("hidden", isFile);
    document.getElementById("enc-file-pane").classList.toggle("hidden", !isFile);
    if (isFile) return;
    // auto-switch to sensible encode/decode mode when tab changes manually
    currentMode = "encode";
    updateUI();
    convert();
  }

  function autoDetect() {
    var raw = document.getElementById("enc-input").value;
    if (!raw) return;

    // detect Punycode domain → Punycode tab, decode
    if (/(?:^|\.)xn--[a-z0-9-]+/i.test(raw.trim())) {
      currentTab = "punycode";
      currentMode = "decode";
    }
    // detect HTML entities → HTML tab, decode
    else if (/&(?:#\d+|#x[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/i.test(raw)) {
      currentTab = "html";
      currentMode = "decode";
    }
    // detect \uXXXX pattern → Unicode tab, decode
    else if (/\\u[0-9A-Fa-f]{4}/.test(raw)) {
      currentTab = "unicode";
      currentMode = "decode";
    }
    // detect \xHH pattern → UTF-8 tab, decode
    else if (/\\x[0-9A-Fa-f]{2}/.test(raw)) {
      currentTab = "utf8";
      currentMode = "decode";
    }
    // detect %XX pattern → URL tab, decode
    else if (/%[0-9A-Fa-f]{2}/.test(raw)) {
      currentTab = "url";
      currentMode = "decode";
    }
    // detect Base64-like → Base64 tab, decode
    else if (/^[A-Za-z0-9+/]+=*$/.test(raw.trim()) && raw.trim().length >= 4 && raw.trim().length % 4 === 0) {
      currentTab = "base64";
      currentMode = "decode";
    }
    // detect Base32-like → Base32 tab, decode
    else if (/^[A-Z2-7]+=*$/i.test(raw.trim()) && raw.trim().length >= 8) {
      currentTab = "base32";
      currentMode = "decode";
    }
    // detect hex-only string → Base16 tab, decode
    else if (/^[\s0-9A-Fa-f]+$/.test(raw.trim()) && raw.replace(/\s/g, "").length >= 4) {
      currentTab = "base16";
      currentMode = "decode";
    }
    // default: keep current tab, encode
    else {
      currentMode = "encode";
    }

    document.querySelectorAll("#enc-tabs .b64-tab").forEach(function (btn) {
      btn.className = "b64-tab" + (btn.dataset.tab === currentTab ? " active" : "");
    });
    updateUI();
  }

  function updateUI() {
    document.getElementById("enc-encode").className = "jt-btn" + (currentMode === "encode" ? " jt-btn-primary" : "");
    document.getElementById("enc-decode").className = "jt-btn" + (currentMode === "decode" ? " jt-btn-primary" : "");
  }

  // ── Conversion dispatch ──

  function convert() {
    var raw = document.getElementById("enc-input").value;
    var output = document.getElementById("enc-output");
    if (!raw) { output.value = ""; setMsg("", false); return; }

    try {
      var result;
      if (currentTab === "url") {
        result = currentMode === "encode" ? urlEncode(raw) : urlDecode(raw);
      } else if (currentTab === "utf8") {
        result = currentMode === "encode" ? utf8Encode(raw) : utf8Decode(raw);
      } else if (currentTab === "unicode") {
        result = currentMode === "encode" ? unicodeEncode(raw) : unicodeDecode(raw);
      } else if (currentTab === "base64") {
        result = currentMode === "encode" ? base64Encode(raw) : base64Decode(raw);
      } else if (currentTab === "base32") {
        result = currentMode === "encode" ? base32Encode(raw) : base32Decode(raw);
      } else if (currentTab === "base16") {
        result = currentMode === "encode" ? base16Encode(raw) : base16Decode(raw);
      } else if (currentTab === "html") {
        result = currentMode === "encode" ? encodeHtml(raw) : decodeHtml(raw);
      } else if (currentTab === "jsonEscape") {
        result = currentMode === "encode" ? escapeJsonString(raw) : unescapeJsonString(raw);
      } else if (currentTab === "punycode") {
        result = currentMode === "encode" ? punycodeEncodeDomain(raw) : punycodeDecodeDomain(raw);
      } else {
        result = currentMode === "encode" ? nativeEncode(raw) : nativeDecode(raw);
      }
      output.value = result;
      updateHandoffButtons(result);
      var autoLabel = explicitMode ? "" : " [" + t("encoder.auto") + "]";
      setMsg("✓ " + t("encoder." + currentMode + "d") + autoLabel, false);
    } catch (e) {
      output.value = "";
      updateHandoffButtons("");
      setMsg("✗ " + e.message, true);
    }
  }

  function updateHandoffButtons(result) {
    var jsonBtn = document.getElementById("enc-open-json");
    var jwtBtn = document.getElementById("enc-open-jwt");
    if (!jsonBtn || !jwtBtn) return;
    var trimmed = String(result || "").trim();
    var isJson = false;
    if ((trimmed.startsWith("{") && trimmed.endsWith("}")) || (trimmed.startsWith("[") && trimmed.endsWith("]"))) {
      try { JSON.parse(trimmed); isJson = true; } catch (_) {}
    }
    var isJwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$/.test(trimmed);
    jsonBtn.classList.toggle("hidden", !isJson);
    jwtBtn.classList.toggle("hidden", !isJwt);
  }

  // ── HTML Entities codec ──

  function encodeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function decodeHtml(s) {
    var named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (full, ent) {
      var lower = ent.toLowerCase();
      if (named[lower]) return named[lower];
      if (lower.startsWith("#x")) {
        var cpHex = parseInt(lower.slice(2), 16);
        return Number.isFinite(cpHex) ? String.fromCodePoint(cpHex) : full;
      }
      if (lower.startsWith("#")) {
        var cpDec = parseInt(lower.slice(1), 10);
        return Number.isFinite(cpDec) ? String.fromCodePoint(cpDec) : full;
      }
      return full;
    });
  }

  // ── JSON String Escape codec ──

  function escapeJsonString(s) {
    return JSON.stringify(String(s)).slice(1, -1);
  }

  function unescapeJsonString(s) {
    var trimmed = String(s);
    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return JSON.parse(trimmed);
    }
    return JSON.parse('"' + trimmed.replace(/(^|[^\\])"/g, '$1\\"') + '"');
  }

  // ── Punycode (RFC 3492) ──

  function punycodeEncodeLabel(input) {
    var BASE = 36, TMIN = 1, TMAX = 26, SKEW = 38, DAMP = 700, INITIAL_BIAS = 72, INITIAL_N = 128;
    var cps = Array.from(input, function (ch) { return ch.codePointAt(0); });
    if (cps.every(function (cp) { return cp < 128; })) return input;
    var output = [];
    var basicCount = 0;
    cps.forEach(function (cp) { if (cp < 128) { output.push(String.fromCharCode(cp)); basicCount++; } });
    var h = basicCount;
    var b = basicCount;
    if (b > 0) output.push("-");
    var n = INITIAL_N, delta = 0, bias = INITIAL_BIAS;
    function adapt(d, numPoints, firstTime) {
      d = firstTime ? Math.floor(d / DAMP) : (d >> 1);
      d += Math.floor(d / numPoints);
      var k = 0;
      while (d > ((BASE - TMIN) * TMAX) >> 1) { d = Math.floor(d / (BASE - TMIN)); k += BASE; }
      return k + Math.floor((BASE - TMIN + 1) * d / (d + SKEW));
    }
    function digitToBasic(d) { return String.fromCharCode(d + (d < 26 ? 97 : 22)); }
    while (h < cps.length) {
      var m = Infinity;
      cps.forEach(function (cp) { if (cp >= n && cp < m) m = cp; });
      delta += (m - n) * (h + 1);
      n = m;
      cps.forEach(function (cp) {
        if (cp < n) delta++;
        if (cp === n) {
          var q = delta;
          for (var k = BASE; ; k += BASE) {
            var tVal = k <= bias ? TMIN : (k >= bias + TMAX ? TMAX : k - bias);
            if (q < tVal) break;
            output.push(digitToBasic(tVal + ((q - tVal) % (BASE - tVal))));
            q = Math.floor((q - tVal) / (BASE - tVal));
          }
          output.push(digitToBasic(q));
          bias = adapt(delta, h + 1, h === b);
          delta = 0;
          h++;
        }
      });
      delta++;
      n++;
    }
    return "xn--" + output.join("");
  }

  function punycodeDecodeLabel(input) {
    if (!/^xn--/i.test(input)) return input;
    var encoded = input.slice(4);
    var BASE = 36, TMIN = 1, TMAX = 26, SKEW = 38, DAMP = 700, INITIAL_BIAS = 72, INITIAL_N = 128;
    var basic = encoded.lastIndexOf("-");
    var output = [];
    var idx = 0;
    if (basic > 0) {
      for (var j = 0; j < basic; j++) output.push(encoded.charCodeAt(j));
      idx = basic + 1;
    }
    var n = INITIAL_N, i = 0, bias = INITIAL_BIAS;
    function adapt(d, numPoints, firstTime) {
      d = firstTime ? Math.floor(d / DAMP) : (d >> 1);
      d += Math.floor(d / numPoints);
      var k = 0;
      while (d > ((BASE - TMIN) * TMAX) >> 1) { d = Math.floor(d / (BASE - TMIN)); k += BASE; }
      return k + Math.floor((BASE - TMIN + 1) * d / (d + SKEW));
    }
    function basicToDigit(cp) {
      if (cp >= 48 && cp <= 57) return cp - 22;
      if (cp >= 65 && cp <= 90) return cp - 65;
      if (cp >= 97 && cp <= 122) return cp - 97;
      throw new Error("Invalid punycode");
    }
    while (idx < encoded.length) {
      var oldi = i, w = 1;
      for (var k = BASE; ; k += BASE) {
        if (idx >= encoded.length) throw new Error("Invalid punycode");
        var digit = basicToDigit(encoded.charCodeAt(idx++));
        i += digit * w;
        var tVal = k <= bias ? TMIN : (k >= bias + TMAX ? TMAX : k - bias);
        if (digit < tVal) break;
        w *= (BASE - tVal);
      }
      bias = adapt(i - oldi, output.length + 1, oldi === 0);
      n += Math.floor(i / (output.length + 1));
      i %= (output.length + 1);
      output.splice(i, 0, n);
      i++;
    }
    return String.fromCodePoint.apply(null, output);
  }

  function punycodeEncodeDomain(s) {
    return String(s).trim().split(".").map(punycodeEncodeLabel).join(".");
  }

  function punycodeDecodeDomain(s) {
    return String(s).trim().split(".").map(punycodeDecodeLabel).join(".");
  }

  // ── URL codec ──

  function urlEncode(s) { return encodeURIComponent(s); }
  function urlDecode(s) { return decodeURIComponent(s); }

  // ── UTF-8 hex codec ──

  function utf8Encode(s) {
    // ponytail: TextEncoder for UTF-8 bytes, format as \xHH
    var bytes = new TextEncoder().encode(s);
    var parts = [];
    for (var i = 0; i < bytes.length; i++) {
      parts.push("\\x" + bytes[i].toString(16).toUpperCase().padStart(2, "0"));
    }
    return parts.join("");
  }

  function utf8Decode(s) {
    // Accept \xHH, 0xHH, or raw hex bytes (space-separated)
    var cleaned = s.replace(/\\x/gi, "").replace(/0x/gi, "").replace(/\s+/g, "");
    if (!/^[0-9A-Fa-f]*$/.test(cleaned) || cleaned.length % 2 !== 0) {
      throw new Error("Invalid hex input");
    }
    var bytes = new Uint8Array(cleaned.length / 2);
    for (var i = 0; i < cleaned.length; i += 2) {
      bytes[i / 2] = parseInt(cleaned.substring(i, i + 2), 16);
    }
    return new TextDecoder().decode(bytes);
  }

  // ── Unicode escape codec ──

  function unicodeEncode(s) {
    var parts = [];
    for (var i = 0; i < s.length; i++) {
      var cp = s.codePointAt(i);
      if (cp > 0xFFFF) {
        // non-BMP: output as \u{XXXXXX}
        parts.push("\\u{" + cp.toString(16).toUpperCase() + "}");
        i++; // ponytail: skip surrogate pair
      } else {
        parts.push("\\u" + cp.toString(16).toUpperCase().padStart(4, "0"));
      }
    }
    return parts.join("");
  }

  function unicodeDecode(s) {
    // ponytail: JSON.parse handles all \u and \u{} escape forms natively
    return JSON.parse('"' + s + '"');
  }

  // ── ASCII / Native codec ──

  function nativeEncode(s) {
    var parts = [];
    for (var i = 0; i < s.length; i++) {
      var cp = s.codePointAt(i);
      if (cp > 127) {
        if (cp > 0xFFFF) {
          parts.push("\\u{" + cp.toString(16).toUpperCase() + "}");
          i++;
        } else {
          parts.push("\\u" + cp.toString(16).toUpperCase().padStart(4, "0"));
        }
      } else {
        parts.push(s.charAt(i));
      }
    }
    return parts.join("");
  }

  function nativeDecode(s) { return unicodeDecode(s); }

  // ── Base64 codec ──

  function base64Encode(s) {
    return btoa(unescape(encodeURIComponent(s)));
  }

  function base64Decode(s) {
    return decodeURIComponent(escape(atob(s.trim())));
  }

  // ── Base32 codec (RFC 4648) ──

  var B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  function base32Encode(s) {
    var bytes = new TextEncoder().encode(s);
    var bits = "", result = "";
    for (var i = 0; i < bytes.length; i++) {
      bits += bytes[i].toString(2).padStart(8, "0");
    }
    for (var j = 0; j < bits.length; j += 5) {
      var chunk = bits.substring(j, j + 5).padEnd(5, "0");
      result += B32[parseInt(chunk, 2)];
    }
    // RFC 4648 padding
    var pad = (8 - (result.length % 8)) % 8;
    return result + "=".repeat(pad);
  }

  function base32Decode(s) {
    var cleaned = s.trim().toUpperCase().replace(/=+$/, "").replace(/[^A-Z2-7]/g, "");
    var bits = "";
    for (var i = 0; i < cleaned.length; i++) {
      var val = B32.indexOf(cleaned[i]);
      if (val === -1) continue;
      bits += val.toString(2).padStart(5, "0");
    }
    var bytes = new Uint8Array(Math.floor(bits.length / 8));
    for (var j = 0; j < bytes.length; j++) {
      bytes[j] = parseInt(bits.substring(j * 8, j * 8 + 8), 2);
    }
    return new TextDecoder().decode(bytes);
  }

  // ── Base16 (hex) codec ──

  function base16Encode(s) {
    var bytes = new TextEncoder().encode(s);
    var hex = "";
    for (var i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).toUpperCase().padStart(2, "0");
    }
    return hex;
  }

  function base16Decode(s) {
    var cleaned = s.trim().replace(/\s+/g, "");
    if (!/^[0-9A-Fa-f]*$/.test(cleaned) || cleaned.length % 2 !== 0) {
      throw new Error("Invalid hex input");
    }
    var bytes = new Uint8Array(cleaned.length / 2);
    for (var i = 0; i < cleaned.length; i += 2) {
      bytes[i / 2] = parseInt(cleaned.substring(i, i + 2), 16);
    }
    return new TextDecoder().decode(bytes);
  }

  // ── helpers ──

  function setMsg(text, isError) {
    var el = document.getElementById("enc-msg");
    el.textContent = text;
    el.className = "jt-msg" + (isError ? " jt-msg-error" : " jt-msg-ok");
  }

  function renderHistory() {
    var list = loadHistory();
    var el = document.getElementById("encoder-history");
    if (!el) return;
    if (!list.length) { el.innerHTML = ""; return; }
    var html = '<span class="history-label">' + t("history.label") + '</span>';
    list.forEach(function (item) {
      html += '<button class="history-chip" title="' + escapeHtml(item) + '">' + escapeHtml(item.substring(0, 60)) + '</button>';
    });
    el.innerHTML = html;
    el.querySelectorAll(".history-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (currentTab === "base64File") {
          currentTab = "url";
          document.getElementById("enc-text-pane").classList.remove("hidden");
          document.getElementById("enc-file-pane").classList.add("hidden");
        }
        document.getElementById("enc-input").value = this.getAttribute("title");
        explicitMode = false;
        autoDetect();
        convert();
      });
    });
  }

  function escapeHtml(s) { return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

  return {
    init: init,
    encodeHtml: encodeHtml,
    decodeHtml: decodeHtml,
    escapeJsonString: escapeJsonString,
    unescapeJsonString: unescapeJsonString,
    punycodeEncode: punycodeEncodeDomain,
    punycodeDecode: punycodeDecodeDomain
  };
})();
