// Text Hash & HMAC — Web Crypto over the exact UTF-8 input.
var TextHashTool = (function () {
  const algorithms = ["SHA-256", "SHA-384", "SHA-512"];
  const t = key => window.__t("textHash." + key);

  async function digest(text, algorithm, secret) {
    const encoder = new TextEncoder();
    const bytes = encoder.encode(text);
    if (secret === null) return new Uint8Array(await crypto.subtle.digest(algorithm, bytes));
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: algorithm }, false, ["sign"]);
    return new Uint8Array(await crypto.subtle.sign("HMAC", key, bytes));
  }

  function init(parent) {
    parent.innerHTML = `<form class="local-tool" autocomplete="off">
      <p class="tool-intro">${t("intro")}</p>
      <div class="local-tool-fields">
        <label class="local-tool-field">${t("mode")}<select class="settings-select" name="mode"><option value="hash">${t("hash")}</option><option value="hmac">HMAC</option></select></label>
        <label class="local-tool-field">${t("algorithm")}<select class="settings-select" name="algorithm">${algorithms.map(value => `<option>${value}</option>`).join("")}</select></label>
        <label class="local-tool-field">${t("encoding")}<select class="settings-select" name="encoding"><option value="hex">Hex</option><option value="base64">Base64</option></select></label>
      </div>
      <label class="local-tool-field">${t("input")}<textarea class="b64-textarea" name="message" spellcheck="false" autocomplete="off"></textarea></label>
      <label class="local-tool-field hidden" data-hmac-key>${t("key")}<input class="settings-select" name="secret" type="password" autocomplete="off" disabled></label>
      <label class="local-tool-field">${t("expected")}<input class="settings-select" name="expected" spellcheck="false" autocomplete="off"></label>
      <div class="local-tool-actions">
        <button type="submit" class="jt-btn jt-btn-primary">${t("compute")}</button>
        <button type="button" class="jt-btn" data-copy disabled>${window.__t("localTools.copy")}</button>
        <span class="jt-msg" role="status"></span>
      </div>
      <label class="local-tool-field">${t("result")}<textarea class="b64-textarea" name="result" rows="2" readonly spellcheck="false"></textarea></label>
    </form>`;
    const form = parent.querySelector("form");
    const { mode, algorithm, encoding, message, secret, expected, result } = form.elements;
    const copy = form.querySelector("[data-copy]");
    const status = form.querySelector("[role=status]");
    let revision = 0;
    function report(key, error) {
      status.className = "jt-msg " + (error ? "jt-msg-error" : "jt-msg-ok");
      status.textContent = key ? t(key) : "";
    }

    form.addEventListener("input", () => {
      revision++;
      result.value = "";
      copy.disabled = true;
      report("");
      secret.disabled = mode.value !== "hmac";
      form.querySelector("[data-hmac-key]").classList.toggle("hidden", secret.disabled);
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const current = ++revision;
      const key = mode.value === "hmac" ? secret.value : null;
      if (key === "") { report("missingKey", true); return; }
      const format = encoding.value;
      const expectedValue = expected.value.trim();
      const prefix = expectedValue.match(/^(sha(?:256|384|512))=/i);
      const wanted = prefix ? expectedValue.slice(prefix[0].length) : expectedValue;
      try {
        const bytes = await digest(message.value, algorithm.value, key);
        if (current !== revision || !form.isConnected) return;
        const hex = format === "hex";
        result.value = hex ? Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("") : btoa(String.fromCharCode(...bytes));
        copy.disabled = false;
        const rightAlgorithm = !prefix || prefix[1].toUpperCase() === algorithm.value.replace("-", "");
        const matches = rightAlgorithm && (hex ? wanted.toLowerCase() : wanted) === result.value;
        report(expectedValue ? (matches ? "matched" : "notMatched") : "done", expectedValue && !matches);
      } catch (_) {
        if (current === revision) report("failed", true);
      }
    });
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(result.value);
        showCopyToast(window.__t("localTools.copied"));
      } catch (_) { report("copyFailed", true); }
    });
  }

  return { init };
})();
