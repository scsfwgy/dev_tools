// QR Code Tool — generate & parse via qrcode + jsQR, zero server deps.
var QrcodeTool = (function () {
  var tab = "generate";
  var scriptPromises = {};
  var lastSvgString = "";
  var QR_GEN_URL = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";
  var QR_PARSE_URL = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";

  function t(key) { return (window.__t && window.__t(key)) || key; }

  function deactivate() {
    document.removeEventListener("paste", handlePaste);
  }

  function init(parent) {
    deactivate();
    parent.innerHTML =
      '<div class="b64-tool">' +
      '  <div class="b64-tabs">' +
      '    <button id="qr-tab-gen" class="b64-tab active">' + t("qrcode.generate") + '</button>' +
      '    <button id="qr-tab-parse" class="b64-tab">' + t("qrcode.parse") + '</button>' +
      '  </div>' +
      // ── generate pane ──
      '  <div id="qr-pane-gen" class="b64-pane">' +
      '    <div class="qr-gen-wrap">' +
      '      <div class="qr-gen-left">' +
      '        <div class="qr-tpl-bar">' +
      '          <button type="button" class="jt-btn jt-btn-primary" data-qr-tpl="text">' + t("qrcode.tplText") + '</button>' +
      '          <button type="button" class="jt-btn" data-qr-tpl="wifi">' + t("qrcode.tplWifi") + '</button>' +
      '          <button type="button" class="jt-btn" data-qr-tpl="vcard">' + t("qrcode.tplVcard") + '</button>' +
      '        </div>' +
      '        <div id="qr-tpl-wifi" class="qr-tpl-form hidden">' +
      '          <input id="qr-wifi-ssid" class="crypto-input" placeholder="' + t("qrcode.wifiSsid") + '">' +
      '          <input id="qr-wifi-pass" class="crypto-input" placeholder="' + t("qrcode.wifiPass") + '">' +
      '          <select id="qr-wifi-enc" class="settings-select"><option value="WPA">WPA/WPA2</option><option value="WEP">WEP</option><option value="nopass">' + t("qrcode.wifiNoPass") + '</option></select>' +
      '          <label class="local-check"><input id="qr-wifi-hidden" type="checkbox"> <span>' + t("qrcode.wifiHidden") + '</span></label>' +
      '        </div>' +
      '        <div id="qr-tpl-vcard" class="qr-tpl-form hidden">' +
      '          <input id="qr-vc-name" class="crypto-input" placeholder="' + t("qrcode.vcName") + '">' +
      '          <input id="qr-vc-phone" class="crypto-input" placeholder="' + t("qrcode.vcPhone") + '">' +
      '          <input id="qr-vc-email" class="crypto-input" placeholder="' + t("qrcode.vcEmail") + '">' +
      '          <input id="qr-vc-org" class="crypto-input" placeholder="' + t("qrcode.vcOrg") + '">' +
      '        </div>' +
      '        <textarea id="qr-input" class="b64-textarea" placeholder="' + t("qrcode.inputPlaceholder") + '" style="flex:1;min-height:120px"></textarea>' +
      '        <div class="qr-gen-opts">' +
      '          <label class="crypto-inline"><span>' + t("qrcode.size") + '</span>' +
      '            <select id="qr-size" class="settings-select" style="width:auto">' +
      '              <option value="256">256px</option><option value="192">192px</option>' +
      '              <option value="320">320px</option><option value="400">400px</option>' +
      '            </select></label>' +
      '          <label class="crypto-inline"><span>' + t("qrcode.ecc") + '</span>' +
      '            <select id="qr-ecc" class="settings-select" style="width:auto">' +
      '              <option value="L">L (7%)</option><option value="M" selected>M (15%)</option><option value="Q">Q (25%)</option><option value="H">H (30%)</option>' +
      '            </select></label>' +
      '          <label class="crypto-inline"><span>' + t("qrcode.fg") + '</span><input id="qr-fg" type="color" value="#000000"></label>' +
      '          <label class="crypto-inline"><span>' + t("qrcode.bg") + '</span><input id="qr-bg" type="color" value="#ffffff"></label>' +
      '          <button id="qr-gen-btn" class="jt-btn jt-btn-primary">' + t("qrcode.generate") + '</button>' +
      '          <button id="qr-dl-btn" class="jt-btn">' + t("qrcode.download") + '</button>' +
      '          <button id="qr-dl-svg-btn" class="jt-btn">' + t("qrcode.downloadSvg") + '</button>' +
      '          <span id="qr-gen-msg" class="jt-msg"></span>' +
      '        </div>' +
      '      </div>' +
      '      <div class="qr-gen-right">' +
      '        <canvas id="qr-canvas" style="display:none"></canvas>' +
      '        <div id="qr-preview" class="qr-preview">' +
      '          <div class="qr-empty">' + t("qrcode.emptyPreview") + '</div>' +
      '        </div>' +
      '      </div>' +
      '    </div>' +
      '    <div id="qr-history" class="history-bar"></div>' +
      '  </div>' +
      // ── parse pane ──
      '  <div id="qr-pane-parse" class="b64-pane hidden">' +
      '    <div class="qr-parse-wrap">' +
      '      <div class="qr-parse-left">' +
      '        <div class="qr-dropzone" id="qr-dropzone">' +
      '          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>' +
      '          <p>' + t("qrcode.dropText") + '</p>' +
      '          <p style="font-size:0.8rem;color:var(--text-muted)">' + t("qrcode.or") + '</p>' +
      '          <label class="jt-btn">' + t("qrcode.chooseImage") + '<input type="file" id="qr-file" accept="image/*" hidden></label>' +
      '          <p style="font-size:0.75rem;color:var(--text-muted);margin-top:4px">' + t("qrcode.pasteHint") + '</p>' +
      '        </div>' +
      '        <canvas id="qr-parse-canvas" style="display:none"></canvas>' +
      '        <img id="qr-preview-img" style="display:none;max-width:100%;max-height:240px;border-radius:8px;border:1px solid var(--border)">' +
      '      </div>' +
      '      <div class="qr-parse-right">' +
      '        <div class="b64-toolbar" style="margin-bottom:12px;padding-bottom:0;border-bottom:none">' +
      '          <span id="qr-parse-msg" class="jt-msg"></span>' +
      '          <a id="qr-open-url" class="jt-btn hidden" target="_blank" rel="noopener noreferrer">' + t("qrcode.openUrl") + '</a>' +
      '          <button id="qr-inspect-url" class="jt-btn hidden" type="button">' + t("qrcode.inspectUrl") + '</button>' +
      '          <button id="qr-copy-result" class="jt-btn" style="margin-left:auto;display:none">' + t("qrcode.copy") + '</button>' +
      '        </div>' +
      '        <textarea id="qr-result" class="b64-textarea" readonly placeholder="' + t("qrcode.resultPlaceholder") + '" style="flex:1;min-height:120px"></textarea>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    var action = new URLSearchParams(window.location.search).get("action");
    switchTab(action === "qr-parse" ? "parse" : "generate");
    bindEvents();
    renderHistory();
  }

  function switchTab(mode) {
    tab = mode;
    document.getElementById("qr-tab-gen").className = "b64-tab" + (mode === "generate" ? " active" : "");
    document.getElementById("qr-tab-parse").className = "b64-tab" + (mode === "parse" ? " active" : "");
    document.getElementById("qr-pane-gen").classList.toggle("hidden", mode !== "generate");
    document.getElementById("qr-pane-parse").classList.toggle("hidden", mode !== "parse");
  }

  function genMsg(text, err) {
    var el = document.getElementById("qr-gen-msg");
    el.textContent = text;
    el.className = "jt-msg" + (err ? " jt-msg-error" : " jt-msg-ok");
  }

  function bindEvents() {
    document.getElementById("qr-tab-gen").addEventListener("click", function () { switchTab("generate"); });
    document.getElementById("qr-tab-parse").addEventListener("click", function () { switchTab("parse"); });

    // generate
    document.getElementById("qr-gen-btn").addEventListener("click", function () { generateQr(); });
    document.getElementById("qr-dl-btn").addEventListener("click", downloadQr);
    document.getElementById("qr-dl-svg-btn").addEventListener("click", downloadQrSvg);
    ["qr-size", "qr-ecc", "qr-fg", "qr-bg"].forEach(function (id) {
      document.getElementById(id).addEventListener("change", function () { if (document.getElementById("qr-input").value.trim()) generateQr(); });
    });
    document.querySelectorAll("[data-qr-tpl]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll("[data-qr-tpl]").forEach(function (b) { b.classList.toggle("jt-btn-primary", b === btn); });
        var tpl = this.dataset.qrTpl;
        document.getElementById("qr-tpl-wifi").classList.toggle("hidden", tpl !== "wifi");
        document.getElementById("qr-tpl-vcard").classList.toggle("hidden", tpl !== "vcard");
        if (tpl === "wifi") applyWifiTemplate();
        if (tpl === "vcard") applyVcardTemplate();
      });
    });
    ["qr-wifi-ssid", "qr-wifi-pass", "qr-wifi-enc", "qr-wifi-hidden"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", applyWifiTemplate);
      document.getElementById(id).addEventListener("change", applyWifiTemplate);
    });
    ["qr-vc-name", "qr-vc-phone", "qr-vc-email", "qr-vc-org"].forEach(function (id) {
      document.getElementById(id).addEventListener("input", applyVcardTemplate);
    });
    document.getElementById("qr-input").addEventListener("input", function () {
      // auto-generate on input (debounce 300ms)
      clearTimeout(this._qrTimer);
      this._qrTimer = setTimeout(function () { generateQr(); }, 300);
    });

    // parse
    var drop = document.getElementById("qr-dropzone");
    drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("b64-dragover"); });
    drop.addEventListener("dragleave", function () { drop.classList.remove("b64-dragover"); });
    drop.addEventListener("drop", function (e) { e.preventDefault(); drop.classList.remove("b64-dragover"); handleParseFile(e.dataTransfer.files[0]); });
    document.getElementById("qr-file").addEventListener("change", function () { if (this.files[0]) handleParseFile(this.files[0]); });
    document.removeEventListener("paste", handlePaste);
    document.addEventListener("paste", handlePaste);
    document.getElementById("qr-copy-result").addEventListener("click", function () {
      var v = document.getElementById("qr-result").value;
      if (v) { navigator.clipboard.writeText(v); showCopyToast(t("qrcode.copied")); }
    });
    document.getElementById("qr-inspect-url").addEventListener("click", function () {
      var v = document.getElementById("qr-result").value.trim();
      if (v && window.__openToolWithPayload) window.__openToolWithPayload("url", v);
    });
  }

  function applyWifiTemplate() {
    var ssid = document.getElementById("qr-wifi-ssid").value.replace(/([\\;,:"])/g, "\\$1");
    var pass = document.getElementById("qr-wifi-pass").value.replace(/([\\;,:"])/g, "\\$1");
    var enc = document.getElementById("qr-wifi-enc").value;
    var hid = document.getElementById("qr-wifi-hidden").checked;
    document.getElementById("qr-input").value = "WIFI:T:" + enc + ";S:" + ssid + ";P:" + (enc === "nopass" ? "" : pass) + ";H:" + (hid ? "true" : "false") + ";;";
    if (ssid) generateQr();
  }

  function applyVcardTemplate() {
    var name = document.getElementById("qr-vc-name").value.trim();
    var phone = document.getElementById("qr-vc-phone").value.trim();
    var email = document.getElementById("qr-vc-email").value.trim();
    var org = document.getElementById("qr-vc-org").value.trim();
    var lines = ["BEGIN:VCARD", "VERSION:3.0", "FN:" + name];
    if (org) lines.push("ORG:" + org);
    if (phone) lines.push("TEL:" + phone);
    if (email) lines.push("EMAIL:" + email);
    lines.push("END:VCARD");
    document.getElementById("qr-input").value = lines.join("\n");
    if (name || phone || email) generateQr();
  }

  // ═══ Generate ═══

  async function generateQr() {
    var text = document.getElementById("qr-input").value.trim();
    var preview = document.getElementById("qr-preview");
    if (!text) {
      preview.innerHTML = '<div class="qr-empty">' + t("qrcode.emptyPreview") + '</div>';
      genMsg("", false);
      return;
    }
    var size = parseInt(document.getElementById("qr-size").value);
    var ecc = document.getElementById("qr-ecc").value || "M";
    var fg = document.getElementById("qr-fg").value || "#000000";
    var bg = document.getElementById("qr-bg").value || "#ffffff";
    var canvas = document.getElementById("qr-canvas");
    try {
      await ensureScript("qrcode", QR_GEN_URL);
      // qrcode-generator defaults to one byte per JavaScript code unit, which
      // truncates Chinese and other Unicode text. Use its bundled UTF-8 codec.
      qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"];
      var qr = qrcode(0, ecc); // type 0=auto
      qr.addData(text);
      qr.make();
      var moduleCount = qr.getModuleCount();
      var cellSize = Math.floor(size / moduleCount);
      var imgSize = moduleCount * cellSize;
      canvas.width = imgSize;
      canvas.height = imgSize;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, imgSize, imgSize);
      ctx.fillStyle = fg;
      var rects = [];
      for (var row = 0; row < moduleCount; row++) {
        for (var col = 0; col < moduleCount; col++) {
          if (qr.isDark(row, col)) {
            ctx.fillRect(col * cellSize, row * cellSize, cellSize, cellSize);
            rects.push('<rect x="' + col + '" y="' + row + '" width="1" height="1"/>');
          }
        }
      }
      lastSvgString = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + moduleCount + ' ' + moduleCount + '" shape-rendering="crispEdges"><rect width="' + moduleCount + '" height="' + moduleCount + '" fill="' + bg + '"/><g fill="' + fg + '">' + rects.join("") + '</g></svg>';
      var dataUrl = canvas.toDataURL("image/png");
      preview.innerHTML = '<img src="' + dataUrl + '" style="max-width:100%;max-height:100%" alt="QR Code">';
      saveHistory(text);
      renderHistory();
      genMsg("✓ " + t("qrcode.generated"), false);
    } catch (e) {
      genMsg("✗ " + (e.message || e), true);
    }
  }

  function downloadQr() {
    var canvas = document.getElementById("qr-canvas");
    if (!canvas.width) { genMsg(t("qrcode.emptyInput"), true); return; }
    var a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "qrcode_" + dateStamp() + ".png";
    a.click();
    genMsg("✓ " + t("qrcode.downloaded"), false);
  }

  function downloadQrSvg() {
    if (!lastSvgString) { genMsg(t("qrcode.emptyInput"), true); return; }
    var blob = new Blob([lastSvgString], { type: "image/svg+xml" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "qrcode_" + dateStamp() + ".svg";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    genMsg("✓ " + t("qrcode.downloaded"), false);
  }

  // ═══ Parse ═══

  function parseMsg(text, err) {
    var el = document.getElementById("qr-parse-msg");
    el.textContent = text;
    el.className = "jt-msg" + (err ? " jt-msg-error" : " jt-msg-ok");
  }

  function handleParseFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      showParsedImage(reader.result);
      decodeQr(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handlePaste(e) {
    if (tab !== "parse") return;
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        e.preventDefault();
        var blob = items[i].getAsFile();
        var reader = new FileReader();
        reader.onload = function () {
          showParsedImage(reader.result);
          decodeQr(reader.result);
        };
        reader.readAsDataURL(blob);
        return;
      }
    }
  }

  function showParsedImage(dataUrl) {
    var img = document.getElementById("qr-preview-img");
    img.src = dataUrl;
    img.style.display = "block";
    document.getElementById("qr-dropzone").style.display = "none";
  }

  function decodeQr(dataUrl) {
    var img = new Image();
    img.onload = async function () {
      var canvas = document.getElementById("qr-parse-canvas");
      var maxW = 800;
      var scale = img.width > maxW ? maxW / img.width : 1;
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var resultEl = document.getElementById("qr-result");
      var copyBtn = document.getElementById("qr-copy-result");
      var code;
      try {
        await ensureScript("jsQR", QR_PARSE_URL);
        code = jsQR(imageData.data, canvas.width, canvas.height);
      } catch (e) {
        resultEl.value = "";
        copyBtn.style.display = "none";
        parseMsg("✗ " + (e.message || e), true);
        return;
      }
      var openUrlEl = document.getElementById("qr-open-url");
      var inspectUrlEl = document.getElementById("qr-inspect-url");
      if (code) {
        resultEl.value = code.data;
        copyBtn.style.display = "";
        var isHttpUrl = /^https?:\/\/\S+$/i.test(code.data.trim());
        if (openUrlEl) {
          openUrlEl.classList.toggle("hidden", !isHttpUrl);
          if (isHttpUrl) openUrlEl.href = code.data.trim();
        }
        if (inspectUrlEl) inspectUrlEl.classList.toggle("hidden", !isHttpUrl);
        parseMsg("✓ " + t("qrcode.parsed"), false);
      } else {
        resultEl.value = "";
        copyBtn.style.display = "none";
        if (openUrlEl) openUrlEl.classList.add("hidden");
        if (inspectUrlEl) inspectUrlEl.classList.add("hidden");
        parseMsg("✗ " + t("qrcode.parseFailed"), true);
      }
    };
    img.src = dataUrl;
  }

  function ensureScript(globalName, src) {
    if (window[globalName]) return Promise.resolve();
    if (scriptPromises[globalName]) return scriptPromises[globalName];
    scriptPromises[globalName] = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = function () {
        if (window[globalName]) resolve();
        else reject(new Error(t("qrcode.loadFailed")));
      };
      script.onerror = function () { reject(new Error(t("qrcode.loadFailed"))); };
      document.head.appendChild(script);
    });
    return scriptPromises[globalName];
  }

  // ── history ──

  var HISTORY_KEY = "qrcode_history";
  var MAX_HISTORY = 20;

  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; }
  }

  function saveHistory(text) {
    var list = loadHistory();
    var idx = list.indexOf(text);
    if (idx !== -1) list.splice(idx, 1);
    list.unshift(text);
    if (list.length > MAX_HISTORY) list.pop();
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  }

  function renderHistory() {
    var list = loadHistory();
    var el = document.getElementById("qr-history");
    if (!el) return;
    if (!list.length) { el.innerHTML = ""; return; }
    var html = '<span class="history-label">' + t("history.label") + '</span>';
    list.forEach(function (item) {
      html += '<button class="history-chip" title="' + escapeHtml(item) + '">' + escapeHtml(item.substring(0, 60)) + '</button>';
    });
    el.innerHTML = html;
    el.querySelectorAll(".history-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        document.getElementById("qr-input").value = this.getAttribute("title");
        generateQr();
      });
    });
  }

  function dateStamp() {
    var d = new Date();
    return d.getFullYear() +
      String(d.getMonth() + 1).padStart(2, "0") +
      String(d.getDate()).padStart(2, "0") + "_" +
      String(d.getHours()).padStart(2, "0") +
      String(d.getMinutes()).padStart(2, "0") +
      String(d.getSeconds()).padStart(2, "0");
  }

  function escapeHtml(s) { return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

  return { init: init, deactivate: deactivate };
})();
