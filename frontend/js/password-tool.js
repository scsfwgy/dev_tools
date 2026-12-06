// Password Generator — unbiased selection with the browser's secure random source.
var PasswordTool = (function () {
  const groups = {
    upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    lower: "abcdefghijklmnopqrstuvwxyz",
    digits: "0123456789",
    symbols: "!@#$%^&*()-_=+[]{}:,.?"
  };
  const t = key => window.__t("passwordTool." + key);

  function generate(length, selectedGroups) {
    const alphabet = selectedGroups.join("");
    const limit = 256 - (256 % alphabet.length);
    const bytes = new Uint8Array(256);
    let offset = bytes.length;
    function draw() {
      while (true) {
        if (offset === bytes.length) { crypto.getRandomValues(bytes); offset = 0; }
        const value = bytes[offset++];
        if (value < limit) return alphabet[value % alphabet.length];
      }
    }
    // Resampling whole candidates keeps all strings meeting the group rules equally likely.
    let candidate;
    do {
      candidate = Array.from({ length }, draw).join("");
    } while (!selectedGroups.every(group => Array.from(candidate).some(char => group.includes(char))));
    return candidate;
  }

  function init(parent) {
    parent.innerHTML = `<form class="local-tool" autocomplete="off" novalidate>
      <p class="tool-intro">${t("intro")}</p>
      <div class="local-tool-fields">
        <label class="local-tool-field">${t("length")}<input class="settings-select" type="number" name="length" min="4" max="128" value="20" required></label>
      </div>
      <fieldset class="local-tool-checks">
        <legend>${t("characters")}</legend>
        ${Object.keys(groups).map(group => `<label><input type="checkbox" name="group" value="${group}" checked>${t(group)}</label>`).join("")}
      </fieldset>
      <label class="local-tool-field">${t("result")}<textarea class="b64-textarea" name="result" rows="2" readonly spellcheck="false" autocomplete="off"></textarea></label>
      <div class="local-tool-actions">
        <button type="submit" class="jt-btn jt-btn-primary">${t("generate")}</button>
        <button type="button" class="jt-btn" data-copy disabled>${window.__t("localTools.copy")}</button>
        <span class="jt-msg jt-msg-error" role="status"></span>
      </div>
    </form>`;
    const form = parent.querySelector("form");
    const result = form.elements.result;
    const copy = form.querySelector("[data-copy]");
    const status = form.querySelector("[role=status]");
    form.addEventListener("input", () => {
      result.value = "";
      copy.disabled = true;
      status.textContent = "";
    });
    form.addEventListener("submit", event => {
      event.preventDefault();
      const length = form.elements.namedItem("length").valueAsNumber;
      const selected = Array.from(form.querySelectorAll("[name=group]:checked"), box => groups[box.value]);
      if (!Number.isInteger(length) || length < 4 || length > 128) { status.textContent = t("invalidLength"); return; }
      if (!selected.length) { status.textContent = t("selectCharacters"); return; }
      try {
        result.value = generate(length, selected);
        copy.disabled = false;
        status.textContent = "";
      } catch (_) { status.textContent = t("failed"); }
    });
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(result.value);
        showCopyToast(window.__t("localTools.copied"));
      } catch (_) { status.textContent = window.__t("localTools.copyFailed"); }
    });
  }

  return { init };
})();
