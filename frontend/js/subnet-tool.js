// Subnet Calculator — address parsing via ipaddr.js and exact range arithmetic.
var SubnetTool = (function () {
  const t = key => window.__t("subnetTool." + key);

  function parseAddress(ipaddr, text) {
    const address = ipaddr.parse(text);
    if (text.includes("%") || (address.kind() === "ipv4" && address.toString() !== text)) throw new Error();
    return address;
  }

  function toInteger(address) {
    return address.toByteArray().reduce((value, byte) => (value << 8n) | BigInt(byte), 0n);
  }

  function toAddress(ipaddr, value, size) {
    const bytes = Array.from({ length: size }, (_, index) => Number((value >> BigInt(8 * (size - index - 1))) & 255n));
    return ipaddr.fromByteArray(bytes).toString();
  }

  function calculate(ipaddr, block) {
    const match = block.match(/^([^/\s]+)\/(0|[1-9]\d{0,2})$/);
    if (!match) throw new Error();
    const address = parseAddress(ipaddr, match[1]);
    const ipv4 = address.kind() === "ipv4";
    const size = ipv4 ? 4 : 16;
    const prefix = Number(match[2]);
    if (prefix > size * 8) throw new Error();
    const total = 1n << BigInt(size * 8 - prefix);
    const network = toInteger(address) & -total;
    const last = network + total - 1n;
    const format = value => toAddress(ipaddr, value, size);
    const rows = [[t("network"), `${format(network)}/${prefix}`], [t("range"), `${format(network)} – ${format(last)}`], [t("count"), total.toString()]];
    if (ipv4) {
      rows.push([t("mask"), format((1n << 32n) - total)]);
      if (prefix < 31) {
        rows.push([t("broadcast"), format(last)], [t("usable"), `${format(network + 1n)} – ${format(last - 1n)}`]);
      } else {
        rows.push([t("usable"), prefix === 31 ? `${format(network)} – ${format(last)}` : format(network)]);
      }
    }
    return { rows, contains(check) {
      const target = parseAddress(ipaddr, check);
      if (target.kind() !== address.kind()) return false;
      const value = toInteger(target);
      return network <= value && value <= last;
    } };
  }

  function init(parent) {
    parent.innerHTML = `<form class="local-tool" autocomplete="off">
      <p class="tool-intro">${t("intro")}</p>
      <div class="local-tool-fields">
        <label class="local-tool-field">${t("block")}<input name="block" class="settings-select" placeholder="192.168.1.42/24" maxlength="60" spellcheck="false"></label>
        <label class="local-tool-field">${t("check")}<input name="check" class="settings-select" placeholder="192.168.1.100" maxlength="50" spellcheck="false"></label>
      </div>
      <div class="local-tool-actions"><button type="submit" class="jt-btn jt-btn-primary">${t("calculate")}</button><span class="jt-msg" role="status"></span></div>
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
      const block = form.elements.block.value.trim();
      const check = form.elements.check.value.trim();
      const displayError = key => {
        if (current !== revision) return;
        status.className = "jt-msg jt-msg-error";
        status.textContent = t(key);
      };
      let ipaddr;
      try { ({ ipaddr } = await import(window.__toolAssetUrl("/js/vendor/developer-tools/ipaddr.mjs"))); }
      catch (_) { displayError("loadFailed"); return; }
      if (current !== revision || !form.isConnected) return;
      let subnet;
      try { subnet = calculate(ipaddr, block); }
      catch (_) { displayError("invalidBlock"); return; }
      if (check) {
        try { subnet.rows.push([t("membership"), t(subnet.contains(check) ? "inside" : "outside")]); }
        catch (_) { displayError("invalidIp"); }
      }
      results.replaceChildren(window.__toolFacts(subnet.rows));
    });
  }

  return { init };
})();
