// Decode public X.509 fields from PEM. No trust-chain or network lookups.
var CertificateTool = (function () {
  const pemPattern = /-----BEGIN CERTIFICATE-----\s+[A-Za-z0-9+/=\s]+?-----END CERTIFICATE-----/g;
  const t = key => window.__t("certificateTool." + key);

  function init(parent) {
    parent.innerHTML = `<form class="local-tool" autocomplete="off">
      <p class="tool-intro">${t("intro")}</p>
      <label class="local-tool-field">${t("input")}<textarea name="pem" class="b64-textarea" rows="8" maxlength="524288" spellcheck="false" placeholder="-----BEGIN CERTIFICATE-----"></textarea></label>
      <div class="local-tool-actions"><button type="submit" class="jt-btn jt-btn-primary">${t("decode")}</button><span class="jt-msg" role="status"></span></div>
      <div class="local-tool-results" aria-live="polite"></div>
    </form>`;
    const form = parent.querySelector("form");
    const status = form.querySelector("[role=status]");
    const results = form.querySelector(".local-tool-results");
    let revision = 0;
    form.addEventListener("input", () => {
      revision++;
      status.textContent = "";
      results.replaceChildren();
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const current = ++revision;
      const text = form.elements.pem.value.trim();
      const blocks = text.match(pemPattern);
      const report = (key, error) => {
        if (current !== revision) return;
        status.className = "jt-msg " + (error ? "jt-msg-error" : "jt-msg-ok");
        status.textContent = t(key);
      };
      if (!blocks || text.replace(pemPattern, "").trim()) { report("invalid", true); return; }
      if (blocks.length > 20) { report("tooMany", true); return; }
      report("working", false);
      try {
        const { X509Certificate, SubjectAlternativeNameExtension } = await import(window.__toolAssetUrl("/js/vendor/developer-tools/certificate.mjs"));
        const formatter = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: "medium", timeStyle: "long", timeZone: "UTC" });
        const now = Date.now();
        const entries = await Promise.all(blocks.map(async (pem, index) => {
          const cert = new X509Certificate(pem);
          const names = cert.getExtension(SubjectAlternativeNameExtension)?.names.items || [];
          const domains = names.filter(name => name.type === "dns" || name.type === "ip").map(name => name.value);
          const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", cert.rawData));
          const fingerprint = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join(":").toUpperCase();
          const validity = now < +cert.notBefore ? "notYetValid" : now > +cert.notAfter ? "expired" : "withinDates";
          const rows = [
            [t("subject"), cert.subject], [t("issuer"), cert.issuer], [t("domains"), domains.join(", ")],
            [t("from"), formatter.format(cert.notBefore)], [t("until"), formatter.format(cert.notAfter)],
            [t("validity"), t(validity)], [t("serial"), cert.serialNumber], [t("fingerprint"), fingerprint]
          ];
          const section = document.createElement("section");
          const title = document.createElement("h2");
          title.textContent = t("entry").replace("{number}", index + 1);
          section.append(title, window.__toolFacts(rows));
          return section;
        }));
        if (current !== revision || !form.isConnected) return;
        results.replaceChildren(...entries);
        status.textContent = "";
      } catch (_) { report("failed", true); }
    });
  }

  return { init };
})();
