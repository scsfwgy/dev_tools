// TOTP / 2FA Debugger — RFC 6238 / RFC 4226 local Web Crypto generator (no storage, no network).
var TotpTool = (function () {
  var B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  var tickTimer = null;

  function t(key) { return (window.__t && window.__t(key)) || key; }

  function decodeBase32(input) {
    var cleaned = String(input || "").toUpperCase().replace(/[\s-]+/g, "").replace(/=+$/, "");
    if (!cleaned) throw new Error(t("totp.emptySecret"));
    if (!/^[A-Z2-7]+$/.test(cleaned)) throw new Error(t("totp.invalidBase32"));
    var bits = 0;
    var value = 0;
    var out = [];
    for (var i = 0; i < cleaned.length; i++) {
      var idx = B32.indexOf(cleaned.charAt(i));
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  }

  function parseOtpAuthUri(raw) {
    var text = String(raw || "").trim();
    if (!/^otpauth:\/\/totp\//i.test(text)) return null;
    var url = new URL(text);
    var label = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    var params = url.searchParams;
    var algoRaw = (params.get("algorithm") || "SHA1").toUpperCase().replace(/-/g, "");
    var algorithm = algoRaw === "SHA256" ? "SHA-256" : (algoRaw === "SHA512" ? "SHA-512" : "SHA-1");
    var digits = Number(params.get("digits")) === 8 ? 8 : 6;
    var period = Math.max(5, Math.min(300, Number(params.get("period")) || 30));
    return {
      label: label,
      issuer: params.get("issuer") || "",
      secret: (params.get("secret") || "").trim(),
      algorithm: algorithm,
      digits: digits,
      period: period
    };
  }

  async function generateTotp(secretInput, options) {
    var opts = options || {};
    var keyBytes = secretInput instanceof Uint8Array ? secretInput : decodeBase32(secretInput);
    var algorithm = opts.algorithm || "SHA-1";
    var digits = Number(opts.digits) || 6;
    var period = Number(opts.period) || 30;
    var timestampSec = typeof opts.timestampSec === "number" && Number.isFinite(opts.timestampSec)
      ? Math.floor(opts.timestampSec)
      : Math.floor(Date.now() / 1000);
    var counter = Math.floor(timestampSec / period);
    var counterBytes = new Uint8Array(8);
    var high = Math.floor(counter / 0x100000000);
    var low = counter >>> 0;
    counterBytes[0] = (high >>> 24) & 0xff;
    counterBytes[1] = (high >>> 16) & 0xff;
    counterBytes[2] = (high >>> 8) & 0xff;
    counterBytes[3] = high & 0xff;
    counterBytes[4] = (low >>> 24) & 0xff;
    counterBytes[5] = (low >>> 16) & 0xff;
    counterBytes[6] = (low >>> 8) & 0xff;
    counterBytes[7] = low & 0xff;

    var key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: algorithm }, false, ["sign"]);
    var sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, counterBytes));
    var offset = sig[sig.length - 1] & 0x0f;
    var binary =
      ((sig[offset] & 0x7f) << 24) |
      ((sig[offset + 1] & 0xff) << 16) |
      ((sig[offset + 2] & 0xff) << 8) |
      (sig[offset + 3] & 0xff);
    var mod = Math.pow(10, digits);
    var code = String(binary % mod).padStart(digits, "0");
    var remaining = period - ((timestampSec % period + period) % period);
    return { code: code, counter: counter, remaining: remaining, period: period, timestampSec: timestampSec };
  }

  function formatCode(code) {
    if (code.length === 6) return code.slice(0, 3) + " " + code.slice(3);
    if (code.length === 8) return code.slice(0, 4) + " " + code.slice(4);
    return code;
  }

  function deactivate() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
  }

  function init(parent) {
    deactivate();
    parent.innerHTML =
      '<div class="local-tool totp-tool" data-clarity-mask="true">' +
      '  <p class="tool-intro">' + t("totp.intro") + '</p>' +
      '  <section class="tool-panel">' +
      '    <label class="tool-field"><span>' + t("totp.secretLabel") + '</span><input id="totp-secret" class="local-code-input" value="JBSWY3DPEHPK3PXP" placeholder="' + t("totp.secretPlaceholder") + '" spellcheck="false" autocomplete="off"></label>' +
      '    <div class="totp-options">' +
      '      <label class="tool-field"><span>' + t("totp.algorithm") + '</span><select id="totp-algo" class="settings-select"><option value="SHA-1" selected>SHA-1</option><option value="SHA-256">SHA-256</option><option value="SHA-512">SHA-512</option></select></label>' +
      '      <label class="tool-field"><span>' + t("totp.digits") + '</span><select id="totp-digits" class="settings-select"><option value="6" selected>6</option><option value="8">8</option></select></label>' +
      '      <label class="tool-field"><span>' + t("totp.period") + '</span><select id="totp-period" class="settings-select"><option value="15">15s</option><option value="30" selected>30s</option><option value="60">60s</option></select></label>' +
      '      <label class="tool-field"><span>' + t("totp.customTime") + '</span><input id="totp-timestamp" class="local-code-input" type="number" placeholder="' + t("totp.customTimePlaceholder") + '" autocomplete="off"></label>' +
      '    </div>' +
      '    <div class="tool-actions">' +
      '      <button id="totp-demo-uri" class="jt-btn" type="button">' + t("totp.loadSample") + '</button>' +
      '      <button id="totp-clear-time" class="jt-btn" type="button">' + t("totp.useLiveTime") + '</button>' +
      '      <span id="totp-status" class="jt-msg" role="status"></span>' +
      '    </div>' +
      '  </section>' +
      '  <section class="tool-panel totp-display">' +
      '    <div class="totp-code-card">' +
      '      <span class="totp-caption">' + t("totp.currentCode") + '</span>' +
      '      <button id="totp-code-btn" class="totp-code-value" type="button" title="' + t("totp.clickToCopy") + '">------</button>' +
      '      <div class="totp-progress-wrap"><div id="totp-progress-bar" class="totp-progress-bar"></div></div>' +
      '      <div class="totp-meta"><span id="totp-remaining"></span><span id="totp-counter"></span></div>' +
      '    </div>' +
      '    <div class="totp-next-card">' +
      '      <span class="totp-caption">' + t("totp.nextCode") + '</span>' +
      '      <code id="totp-next-code" class="totp-next-value">------</code>' +
      '      <small id="totp-label-info"></small>' +
      '    </div>' +
      '  </section>' +
      '</div>';

    var secretEl = parent.querySelector("#totp-secret");
    var algoEl = parent.querySelector("#totp-algo");
    var digitsEl = parent.querySelector("#totp-digits");
    var periodEl = parent.querySelector("#totp-period");
    var tsEl = parent.querySelector("#totp-timestamp");
    var statusEl = parent.querySelector("#totp-status");
    var codeBtn = parent.querySelector("#totp-code-btn");
    var nextEl = parent.querySelector("#totp-next-code");
    var remEl = parent.querySelector("#totp-remaining");
    var counterEl = parent.querySelector("#totp-counter");
    var labelEl = parent.querySelector("#totp-label-info");
    var barEl = parent.querySelector("#totp-progress-bar");
    var rawCode = "";
    var currentRevision = 0;

    function maybeApplyUri() {
      var val = secretEl.value.trim();
      if (!/^otpauth:\/\/totp\//i.test(val)) {
        labelEl.textContent = "";
        return;
      }
      try {
        var parsed = parseOtpAuthUri(val);
        if (parsed && parsed.secret) {
          secretEl.value = parsed.secret;
          algoEl.value = parsed.algorithm;
          digitsEl.value = String(parsed.digits);
          periodEl.value = String([15, 30, 60].includes(parsed.period) ? parsed.period : 30);
          labelEl.textContent = [parsed.issuer, parsed.label].filter(Boolean).join(" · ");
        }
      } catch (_) { /* ignore malformed URI while typing */ }
    }

    async function refresh() {
      var rev = ++currentRevision;
      var secretText = secretEl.value.trim();
      if (!secretText) {
        rawCode = "";
        codeBtn.textContent = "------";
        nextEl.textContent = "------";
        remEl.textContent = "";
        counterEl.textContent = "";
        barEl.style.width = "0%";
        statusEl.textContent = "";
        return;
      }
      var customTs = tsEl.value.trim() === "" ? null : Number(tsEl.value.trim());
      var opts = {
        algorithm: algoEl.value,
        digits: Number(digitsEl.value),
        period: Number(periodEl.value),
        timestampSec: customTs !== null && Number.isFinite(customTs) ? customTs : undefined
      };
      try {
        var cur = await generateTotp(secretText, opts);
        var nxt = await generateTotp(secretText, Object.assign({}, opts, { timestampSec: cur.timestampSec + cur.period }));
        if (rev !== currentRevision || !parent.isConnected) return;
        rawCode = cur.code;
        codeBtn.textContent = formatCode(cur.code);
        nextEl.textContent = formatCode(nxt.code);
        remEl.textContent = t("totp.remaining").replace("{sec}", cur.remaining);
        counterEl.textContent = "T=" + cur.counter;
        barEl.style.width = Math.max(0, Math.min(100, cur.remaining / cur.period * 100)) + "%";
        statusEl.className = "jt-msg jt-msg-ok";
        statusEl.textContent = "✓ " + opts.algorithm + " · " + opts.digits + " " + t("totp.digitsUnit") + " · " + opts.period + "s";
      } catch (e) {
        if (rev !== currentRevision) return;
        rawCode = "";
        codeBtn.textContent = "------";
        nextEl.textContent = "------";
        statusEl.className = "jt-msg jt-msg-error";
        statusEl.textContent = e.message || t("totp.invalidBase32");
      }
    }

    secretEl.addEventListener("input", function () { maybeApplyUri(); refresh(); });
    [algoEl, digitsEl, periodEl, tsEl].forEach(function (el) { el.addEventListener("input", refresh); el.addEventListener("change", refresh); });
    parent.querySelector("#totp-demo-uri").addEventListener("click", function () {
      secretEl.value = "otpauth://totp/Tools24:dev@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Tools24&algorithm=SHA1&digits=6&period=30";
      maybeApplyUri();
      refresh();
    });
    parent.querySelector("#totp-clear-time").addEventListener("click", function () {
      tsEl.value = "";
      refresh();
    });
    codeBtn.addEventListener("click", function () {
      if (!rawCode) return;
      navigator.clipboard.writeText(rawCode).then(function () {
        if (window.showCopyToast) window.showCopyToast(t("totp.copied"));
      }).catch(function () {});
    });

    refresh();
    tickTimer = setInterval(function () {
      if (!parent.isConnected) { deactivate(); return; }
      if (tsEl.value.trim() === "") refresh();
    }, 500);
  }

  return { init: init, deactivate: deactivate, decodeBase32: decodeBase32, parseOtpAuthUri: parseOtpAuthUri, generateTotp: generateTotp };
})();
