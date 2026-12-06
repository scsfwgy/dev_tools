// UUID v4/v7 and ULID generator/parser — local browser processing only.
var UuidTool = (function () {
  var HISTORY_KEY = "devtools_uuid_history";
  var ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  var container;

  function t(key) { return (window.__t && window.__t(key)) || key; }
  function byId(id) { return container.querySelector("#" + id); }
  function escapeHtml(value) { return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function randomBytes(length) { var bytes = new Uint8Array(length); window.crypto.getRandomValues(bytes); return bytes; }
  function bytesToUuid(bytes) {
    var hex = Array.from(bytes, function (byte) { return byte.toString(16).padStart(2, "0"); }).join("");
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
  }

  function generateUuidV4() {
    var bytes = randomBytes(16);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return bytesToUuid(bytes);
  }

  function generateUuidV7(now) {
    var timestamp = BigInt(now === undefined ? Date.now() : now);
    var bytes = randomBytes(16);
    for (var index = 5; index >= 0; index -= 1) {
      bytes[index] = Number(timestamp & 255n);
      timestamp >>= 8n;
    }
    bytes[6] = (bytes[6] & 15) | 112;
    bytes[8] = (bytes[8] & 63) | 128;
    return bytesToUuid(bytes);
  }

  function generateUlid(now) {
    var timestamp = BigInt(now === undefined ? Date.now() : now);
    var bytes = randomBytes(16);
    for (var index = 5; index >= 0; index -= 1) {
      bytes[index] = Number(timestamp & 255n);
      timestamp >>= 8n;
    }
    var value = 0n;
    bytes.forEach(function (byte) { value = (value << 8n) | BigInt(byte); });
    var output = new Array(26);
    for (var position = 25; position >= 0; position -= 1) {
      output[position] = ALPHABET[Number(value & 31n)];
      value >>= 5n;
    }
    return output.join("");
  }

  function analyze(raw) {
    var value = String(raw || "").trim();
    var uuid = value.match(/^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f])([0-9a-f]{3})-([0-9a-f])([0-9a-f]{3})-([0-9a-f]{12})$/i);
    if (uuid) {
      var version = parseInt(uuid[3], 16);
      var variantNibble = parseInt(uuid[5], 16);
      var result = { valid: true, type: "UUID", version: version, variant: (variantNibble & 8) === 8 ? "RFC 4122 / RFC 9562" : "Other" };
      if (version === 7) {
        var millis = Number(BigInt("0x" + value.replace(/-/g, "").slice(0, 12)));
        result.timestamp = new Date(millis);
      }
      return result;
    }
    var upper = value.toUpperCase();
    if (/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(upper)) {
      var timeValue = 0n;
      for (var i = 0; i < 10; i += 1) timeValue = timeValue * 32n + BigInt(ALPHABET.indexOf(upper[i]));
      return { valid: true, type: "ULID", version: null, variant: null, timestamp: new Date(Number(timeValue)) };
    }
    return { valid: false };
  }

  function loadHistory() { try { var value = JSON.parse(localStorage.getItem(HISTORY_KEY)); return Array.isArray(value) ? value.slice(0, 10) : []; } catch (error) { return []; } }
  function saveHistory(values) {
    var list = values.concat(loadHistory()).filter(function (value, index, source) { return source.indexOf(value) === index; }).slice(0, 10);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list)); } catch (error) { /* storage unavailable */ }
  }
  function renderHistory() {
    var bar = byId("uuid-history");
    var values = loadHistory();
    bar.innerHTML = values.length ? '<span class="history-label">' + t("uuid.history") + '</span>' + values.map(function (value) {
      return '<button type="button" class="history-item" data-uuid-history="' + escapeHtml(value) + '">' + escapeHtml(value) + '</button>';
    }).join("") : "";
    bar.querySelectorAll("[data-uuid-history]").forEach(function (button) {
      button.addEventListener("click", function () { byId("uuid-inspect-input").value = this.dataset.uuidHistory; inspect(); });
    });
  }
  function copy(value) {
    navigator.clipboard.writeText(value).then(function () { showCopyToast(t("uuid.copied")); }).catch(function () {});
  }
  function generate() {
    var type = byId("uuid-type").value;
    var count = Math.max(1, Math.min(100, Number(byId("uuid-count").value) || 1));
    byId("uuid-count").value = count;
    var generator = type === "v7" ? generateUuidV7 : (type === "ulid" ? generateUlid : generateUuidV4);
    var values = Array.from({ length: count }, generator);
    byId("uuid-output").value = values.join("\n");
    byId("uuid-copy-all").disabled = false;
    saveHistory(values);
    renderHistory();
  }
  function inspect() {
    var result = analyze(byId("uuid-inspect-input").value);
    var output = byId("uuid-analysis");
    if (!result.valid) { output.innerHTML = '<p class="local-tool-error">' + t("uuid.invalid") + '</p>'; return; }
    var rows = [[t("uuid.type"), result.type]];
    if (result.version !== null) rows.push([t("uuid.version"), "v" + result.version], [t("uuid.variant"), result.variant]);
    if (result.timestamp) rows.push([t("uuid.timestamp"), result.timestamp.toISOString()]);
    output.innerHTML = rows.map(function (row) { return '<div class="local-detail-row"><span>' + row[0] + '</span><code>' + escapeHtml(row[1]) + '</code></div>'; }).join("");
  }

  var passwordGroups = {
    lower: "abcdefghijklmnopqrstuvwxyz",
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    digits: "0123456789",
    symbols: "!@#$%^&*()-_=+[]{}:;,.?"
  };

  function pwdT(key) { return (window.__t && window.__t("passwordTool." + key)) || key; }

  function randomInt(max) {
    var limit = Math.floor(0x100000000 / max) * max;
    var buf = new Uint32Array(1);
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % max;
  }

  function generatePassword(length, selectedGroups) {
    var size = Math.max(4, Math.min(128, Number(length) || 16));
    var chosen = selectedGroups.map(function (nameOrChars) {
      return passwordGroups[nameOrChars] || (typeof nameOrChars === "string" && nameOrChars.length ? nameOrChars : "");
    }).filter(Boolean);
    if (!chosen.length) throw new Error("Choose at least one character group");
    var all = chosen.join("");
    var chars = chosen.map(function (charsStr) { return charsStr[randomInt(charsStr.length)]; });
    while (chars.length < size) chars.push(all[randomInt(all.length)]);
    for (var i = chars.length - 1; i > 0; i--) {
      var j = randomInt(i + 1);
      var tmp = chars[i]; chars[i] = chars[j]; chars[j] = tmp;
    }
    return chars.join("");
  }

  function init(parent) {
    container = parent;
    container.innerHTML = '<div class="local-tool uuid-tool">' +
      '<div class="b64-tabs" id="uuid-mode-tabs">' +
      '<button type="button" class="b64-tab active" data-uuid-mode="id">' + t("uuid.tabId") + '</button>' +
      '<button type="button" class="b64-tab" data-uuid-mode="password">' + t("uuid.tabPassword") + '</button>' +
      '</div>' +
      '<div id="uuid-pane-id">' +
      '<p class="tool-intro">' + t("uuid.intro") + '</p>' +
      '<div class="local-tool-grid"><section class="tool-panel"><h2>' + t("uuid.generateTitle") + '</h2>' +
      '<div class="local-inline-fields"><label class="tool-field"><span>' + t("uuid.format") + '</span><select id="uuid-type"><option value="v4">UUID v4</option><option value="v7">UUID v7</option><option value="ulid">ULID</option></select></label>' +
      '<label class="tool-field"><span>' + t("uuid.count") + '</span><input id="uuid-count" type="number" min="1" max="100" value="5" inputmode="numeric"></label></div>' +
      '<div class="tool-actions"><button id="uuid-generate" class="local-primary" type="button">' + t("uuid.generate") + '</button><button id="uuid-copy-all" type="button" disabled>' + t("uuid.copyAll") + '</button></div>' +
      '<label class="tool-field"><span>' + t("uuid.result") + '</span><textarea id="uuid-output" class="local-code-output" rows="8" readonly></textarea></label></section>' +
      '<section class="tool-panel"><h2>' + t("uuid.inspectTitle") + '</h2><label class="tool-field"><span>' + t("uuid.identifier") + '</span><input id="uuid-inspect-input" type="text" placeholder="018f47a4-5dac-7c6e-8000-000000000000" autocomplete="off" spellcheck="false"></label>' +
      '<button id="uuid-inspect" type="button">' + t("uuid.inspect") + '</button><div id="uuid-analysis" class="local-detail-list" role="status" aria-live="polite"></div></section></div>' +
      '<div id="uuid-history" class="history-bar"></div>' +
      '</div>' +
      '<div id="uuid-pane-password" class="hidden">' +
      '<form id="uuid-password-form" class="local-tool" autocomplete="off">' +
      '<p class="tool-intro">' + pwdT("intro") + '</p>' +
      '<div class="local-tool-fields">' +
      '<label class="local-tool-field">' + pwdT("length") + '<input class="settings-select" name="length" type="number" min="4" max="128" value="20"></label>' +
      Object.keys(passwordGroups).map(function (name) {
        return '<label class="local-check"><input type="checkbox" name="group" value="' + name + '" checked>' + pwdT(name) + '</label>';
      }).join("") +
      '</div>' +
      '<div class="local-tool-actions">' +
      '<button type="submit" class="jt-btn jt-btn-primary">' + pwdT("generate") + '</button>' +
      '<button type="button" class="jt-btn" data-copy disabled>' + (window.__t ? window.__t("localTools.copy") : "Copy") + '</button>' +
      '<span class="jt-msg" role="status"></span>' +
      '</div>' +
      '<input class="b64-textarea password-output" name="output" aria-label="' + pwdT("result") + '" readonly spellcheck="false" autocomplete="off">' +
      '</form>' +
      '</div>' +
      '</div>';

    byId("uuid-generate").addEventListener("click", generate);
    byId("uuid-copy-all").addEventListener("click", function () { copy(byId("uuid-output").value); });
    byId("uuid-inspect").addEventListener("click", inspect);
    byId("uuid-inspect-input").addEventListener("keydown", function (event) { if (event.key === "Enter") inspect(); });
    container.querySelectorAll("#uuid-mode-tabs [data-uuid-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchMode(this.dataset.uuidMode); });
    });
    bindPasswordForm(byId("uuid-password-form"));
    renderHistory();
    generate();

    var action = new URLSearchParams(window.location.search).get("action");
    var hash = (window.location.hash || "").replace("#", "");
    if (action === "password" || hash === "password" || window.__toolSubpage === "password-generator") switchMode("password");
  }

  function switchMode(mode) {
    var isPwd = mode === "password";
    container.querySelectorAll("#uuid-mode-tabs [data-uuid-mode]").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.uuidMode === (isPwd ? "password" : "id"));
    });
    byId("uuid-pane-id").classList.toggle("hidden", isPwd);
    byId("uuid-pane-password").classList.toggle("hidden", !isPwd);
  }

  function bindPasswordForm(form) {
    if (!form) return;
    var output = form.elements.output;
    var copyBtn = form.querySelector("[data-copy]");
    var status = form.querySelector("[role=status]");
    function render(isClick) {
      var selected = Array.prototype.slice.call(form.querySelectorAll('input[name="group"]:checked')).map(function (item) { return item.value; });
      if (!selected.length) {
        output.value = "";
        copyBtn.disabled = true;
        status.className = "jt-msg jt-msg-error";
        status.textContent = pwdT("selectCharacters");
        return;
      }
      var lengthInput = form.querySelector('input[name="length"]');
      var lenVal = Number(lengthInput && lengthInput.value);
      if (!Number.isInteger(lenVal) || lenVal < 4 || lenVal > 128) {
        output.value = "";
        copyBtn.disabled = true;
        status.className = "jt-msg jt-msg-error";
        status.textContent = pwdT("invalidLength");
        return;
      }
      output.value = generatePassword(lenVal, selected);
      copyBtn.disabled = false;
      status.className = "jt-msg jt-msg-ok";
      status.textContent = "";
    }
    form.addEventListener("submit", function (event) { event.preventDefault(); render(true); });
    copyBtn.addEventListener("click", async function () {
      try {
        await navigator.clipboard.writeText(output.value);
        if (window.showCopyToast) window.showCopyToast(window.__t("localTools.copied"));
      } catch (_) {
        status.className = "jt-msg jt-msg-error";
        status.textContent = window.__t("localTools.copyFailed");
      }
    });
    render(false);
  }

  return {
    init: init,
    generateUuidV4: generateUuidV4,
    generateUuidV7: generateUuidV7,
    generateUlid: generateUlid,
    analyze: analyze,
    generatePassword: generatePassword,
    passwordGroups: passwordGroups
  };
})();
