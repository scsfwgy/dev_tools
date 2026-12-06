// Markdown Tool — live preview, file upload, download as HTML/DOC/MD.
var MdTool = (function () {
  var container, editor, preview, resizer, leftPane, rightPane;
  var splitRatio = 0.5;
  var HISTORY_KEY = "md_history";
  var MAX_HISTORY = 20;
  var MARKED_URL = "https://cdn.jsdelivr.net/npm/marked/marked.min.js";
  var HTML2PDF_URL = "https://cdn.jsdelivr.net/npm/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js";
  var scriptPromises = {};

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
    container = parent;
    container.innerHTML =
      '<div class="md-tool">' +
      '  <div class="b64-tabs" role="tablist">' +
      '    <button id="md-tab-editor" class="b64-tab active" type="button" role="tab" aria-selected="true">' + t("markdown.tabEditor") + '</button>' +
      '    <button id="md-tab-table" class="b64-tab" type="button" role="tab" aria-selected="false">' + t("markdown.tabTable") + '</button>' +
      '  </div>' +
      '  <div id="md-pane-editor">' +
      '    <div class="md-toolbar">' +
      '      <button id="md-upload-btn" class="jt-btn">' + t("markdown.upload") + '</button>' +
      '      <input type="file" id="md-file-input" accept=".md,.markdown,.txt" style="display:none">' +
      '      <button id="md-dl-html" class="jt-btn jt-btn-primary">' + t("markdown.downloadHtml") + '</button>' +
      '      <button id="md-dl-doc" class="jt-btn">' + t("markdown.downloadDoc") + '</button>' +
      '      <button id="md-dl-pdf" class="jt-btn">' + t("markdown.downloadPdf") + '</button>' +
      '      <button id="md-dl-md" class="jt-btn">' + t("markdown.downloadMd") + '</button>' +
      '      <button id="md-copy-html" class="jt-btn">' + t("markdown.copyHtml") + '</button>' +
      '      <span id="md-msg" class="jt-msg"></span>' +
      '    </div>' +
      '    <div class="md-panes">' +
      '      <div class="md-pane md-pane-left">' +
      '        <textarea id="md-editor" class="jt-editor" placeholder="' + t("markdown.placeholder") + '"></textarea>' +
      '      </div>' +
      '      <div id="md-resizer" class="jt-resizer"></div>' +
      '      <div class="md-pane md-pane-right">' +
      '        <div id="md-preview" class="jt-output md-preview"></div>' +
      '      </div>' +
      '    </div>' +
      '    <div id="md-history" class="history-bar"></div>' +
      '  </div>' +
      '  <div id="md-pane-table" class="hidden">' +
      '    <div class="local-tool mdt-tool">' +
      '      <p class="tool-intro">' + t("mdTable.intro") + '</p>' +
      '      <div class="tool-panel mdt-toolbar">' +
      '        <button id="mdt-add-row" class="jt-btn" type="button">+ ' + t("mdTable.addRow") + '</button>' +
      '        <button id="mdt-add-col" class="jt-btn" type="button">+ ' + t("mdTable.addCol") + '</button>' +
      '        <button id="mdt-import-toggle" class="jt-btn" type="button">' + t("mdTable.importBtn") + '</button>' +
      '        <label class="local-check"><input id="mdt-compact" type="checkbox"> <span>' + t("mdTable.compact") + '</span></label>' +
      '        <button id="mdt-clear" class="jt-btn" type="button">' + t("mdTable.clear") + '</button>' +
      '        <button id="mdt-insert-editor" class="jt-btn jt-btn-primary" type="button">' + t("mdTable.insertToEditor") + '</button>' +
      '        <button id="mdt-copy" class="jt-btn" type="button">' + t("mdTable.copy") + '</button>' +
      '      </div>' +
      '      <div id="mdt-import-panel" class="tool-panel hidden">' +
      '        <label class="local-tool-field"><span>' + t("mdTable.importHint") + '</span><textarea id="mdt-import-input" class="b64-textarea" rows="4" placeholder="' + t("mdTable.importPlaceholder") + '"></textarea></label>' +
      '        <div class="tool-actions"><button id="mdt-import-apply" class="jt-btn jt-btn-primary" type="button">' + t("mdTable.applyImport") + '</button></div>' +
      '      </div>' +
      '      <div class="mdt-grid-wrap tool-panel"><table id="mdt-grid" class="mdt-grid"></table></div>' +
      '      <div class="tool-panel">' +
      '        <label class="local-tool-field"><span>' + t("mdTable.outputLabel") + '</span><textarea id="mdt-output" class="b64-textarea mdt-output" rows="7" readonly spellcheck="false"></textarea></label>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    editor = document.getElementById("md-editor");
    preview = document.getElementById("md-preview");
    resizer = document.getElementById("md-resizer");
    leftPane = container.querySelector(".md-pane-left");
    rightPane = container.querySelector(".md-pane-right");

    applySplit();

    document.getElementById("md-upload-btn").addEventListener("click", function () {
      document.getElementById("md-file-input").click();
    });
    document.getElementById("md-file-input").addEventListener("change", handleFileUpload);
    document.getElementById("md-dl-html").addEventListener("click", downloadHtml);
    document.getElementById("md-dl-doc").addEventListener("click", downloadDoc);
    document.getElementById("md-dl-pdf").addEventListener("click", downloadPdf);
    document.getElementById("md-dl-md").addEventListener("click", downloadMd);
    document.getElementById("md-copy-html").addEventListener("click", copyHtml);

    editor.addEventListener("input", function () {
      renderPreview();
    });

    // Ctrl+Enter saves to history
    editor.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        var raw = editor.value.trim();
        if (raw) {
          saveHistory(raw);
          renderHistory();
          setMsg("✓ " + t("markdown.saved"), false);
        }
      }
    });

    // drag resizer — same pattern as JSON tool
    resizer.addEventListener("mousedown", function (e) {
      e.preventDefault();
      var panes = container.querySelector(".md-panes");
      var startX = e.clientX;
      var startRatio = splitRatio;
      var panesWidth = panes.getBoundingClientRect().width;

      function onMove(ev) {
        var newRatio = startRatio + (ev.clientX - startX) / panesWidth;
        splitRatio = Math.max(0.2, Math.min(0.8, newRatio));
        applySplit();
      }
      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });

    // ponytail: render empty state
    preview.innerHTML = '<div class="md-empty">' + t("markdown.emptyPreview") + '</div>';
    renderHistory();

    function switchMdTab(name) {
      var isTable = name === "table";
      document.getElementById("md-tab-editor").classList.toggle("active", !isTable);
      document.getElementById("md-tab-editor").setAttribute("aria-selected", String(!isTable));
      document.getElementById("md-tab-table").classList.toggle("active", isTable);
      document.getElementById("md-tab-table").setAttribute("aria-selected", String(isTable));
      document.getElementById("md-pane-editor").classList.toggle("hidden", isTable);
      document.getElementById("md-pane-table").classList.toggle("hidden", !isTable);
    }

    document.getElementById("md-tab-editor").addEventListener("click", function () { switchMdTab("editor"); });
    document.getElementById("md-tab-table").addEventListener("click", function () { switchMdTab("table"); });
    initTablePane(parent, switchMdTab);

    if (new URLSearchParams(window.location.search).get("action") === "md-table" || window.__toolSubpage === "table-editor") {
      switchMdTab("table");
    }
  }

  function applySplit() {
    leftPane.style.flex = "0 0 " + (splitRatio * 100) + "%";
    rightPane.style.flex = "0 0 " + ((1 - splitRatio) * 100) + "%";
  }

  function setMsg(text, isError) {
    var el = document.getElementById("md-msg");
    if (!el) return;
    el.textContent = text;
    el.className = "jt-msg" + (isError ? " jt-msg-error" : " jt-msg-ok");
  }

  function renderPreview() {
    var raw = editor.value;
    if (!raw.trim()) {
      preview.innerHTML = '<div class="md-empty">' + t("markdown.emptyPreview") + '</div>';
      return;
    }
    if (!window.marked) { ensureScript("marked", MARKED_URL).then(renderPreview); return; }
    try {
      preview.innerHTML = marked.parse(raw);
    } catch (e) {
      preview.innerHTML = '<div class="jt-error">' + escapeHtml(e.message) + '</div>';
    }
  }

  function handleFileUpload(e) {
    var file = e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      editor.value = reader.result;
      renderPreview();
      saveHistory(reader.result);
      renderHistory();
      setMsg("✓ " + t("markdown.uploaded"), false);
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  function getRenderedHtml() {
    var raw = editor.value;
    if (!raw.trim()) return "";
    try { return marked.parse(raw); } catch (e) { return ""; }
  }

  async function downloadHtml() {
    var md = editor.value.trim();
    if (!md) { setMsg(t("markdown.emptyInput"), true); return; }
    await ensureScript("marked", MARKED_URL);
    var rendered = getRenderedHtml();
    var fullHtml = '<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<style>\n' +
      'body{max-width:900px;margin:0 auto;padding:20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.6;color:#24292f;background:#fff;}\n' +
      'pre{background:#f6f8fa;padding:16px;border-radius:6px;overflow:auto;}\ncode{font-family:"SF Mono",monospace;font-size:0.9em;}\n' +
      'table{border-collapse:collapse;width:100%;}th,td{border:1px solid #d0d7de;padding:8px 12px;text-align:left;}\n' +
      'blockquote{border-left:4px solid #d0d7de;padding-left:16px;color:#656d76;margin-left:0;}\n' +
      'img{max-width:100%;}\n</style>\n</head>\n<body>\n' + rendered + '\n</body>\n</html>';
    downloadBlob(fullHtml, "document.html", "text/html");
    setMsg("✓ " + t("markdown.htmlDownloaded"), false);
  }

  async function downloadPdf() {
    var md = editor.value.trim();
    if (!md) { setMsg(t("markdown.emptyInput"), true); return; }
    var el = document.getElementById("md-preview");
    setMsg("⏳ " + t("markdown.generating"), false);
    await ensureScript("html2pdf", HTML2PDF_URL);
    var opt = {
      margin: [10, 10, 10, 10],
      filename: "document.pdf",
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        // ponytail: onclone runs on the temp doc html2canvas creates — apply print styles there
        onclone: function (clonedDoc) {
          var clonedEl = clonedDoc.getElementById("md-preview");
          if (clonedEl) {
            clonedEl.style.background = "#ffffff";
            clonedEl.style.color = "#24292f";
            clonedEl.style.width = "800px";
            clonedEl.style.padding = "20px";
          }
        },
      },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
    };
    html2pdf().set(opt).from(el).save().then(function () {
      setMsg("✓ " + t("markdown.pdfDownloaded"), false);
    }).catch(function (err) {
      console.error("PDF failed:", err);
      setMsg("✗ " + t("markdown.pdfFailed"), true);
    });
  }

  async function downloadDoc() {
    var md = editor.value.trim();
    if (!md) { setMsg(t("markdown.emptyInput"), true); return; }
    await ensureScript("marked", MARKED_URL);
    var rendered = getRenderedHtml();
    // ponytail: Word opens HTML files — wrap with Office namespace for .doc
    var docHtml = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Type" content="text/html; charset=utf-8">\n<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->\n<style>\n' +
      'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.6;}\n' +
      'pre{background:#f6f8fa;padding:12px;border-radius:4px;}code{font-family:"SF Mono",monospace;}\n' +
      'table{border-collapse:collapse;}th,td{border:1px solid #999;padding:6px 10px;}\n' +
      'blockquote{border-left:3px solid #ccc;padding-left:12px;color:#666;}\n' +
      '</style>\n</head>\n<body>\n' + rendered + '\n</body>\n</html>';
    downloadBlob(docHtml, "document.doc", "application/msword");
    setMsg("✓ " + t("markdown.docDownloaded"), false);
  }

  function downloadMd() {
    var md = editor.value.trim();
    if (!md) { setMsg(t("markdown.emptyInput"), true); return; }
    downloadBlob(md, "document.md", "text/markdown");
    setMsg("✓ " + t("markdown.mdDownloaded"), false);
  }

  async function copyHtml() {
    await ensureScript("marked", MARKED_URL);
    var rendered = getRenderedHtml();
    if (!rendered) { setMsg(t("markdown.emptyInput"), true); return; }
    navigator.clipboard.writeText(rendered).then(function () {
      showCopyToast(t("markdown.htmlCopied"));
    }).catch(function () {
      setMsg("✗ " + t("markdown.copyFailed"), true);
    });
  }

  function downloadBlob(content, filename, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function escapeHtml(s) { return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

  function ensureScript(name, url) {
    if (window[name]) return Promise.resolve();
    if (scriptPromises[name]) return scriptPromises[name];
    scriptPromises[name] = new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = url;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
    return scriptPromises[name];
  }

  function renderHistory() {
    var list = loadHistory();
    var el = document.getElementById("md-history");
    if (!el) return;
    if (!list.length) { el.innerHTML = ""; return; }
    var html = '<span class="history-label">' + t("history.label") + '</span>';
    list.forEach(function (item) {
      html += '<button class="history-chip" title="' + escapeHtml(item) + '">' + escapeHtml(item.substring(0, 80)) + '</button>';
    });
    el.innerHTML = html;
    el.querySelectorAll(".history-chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        editor.value = this.getAttribute("title");
        renderPreview();
      });
    });
  }

  // ── Visual Markdown Table Editor ──

  function parseCsvLine(line, delimiter) {
    var cells = [];
    var cur = "";
    var inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      if (inQuotes) {
        if (ch === '"' && line.charAt(i + 1) === '"') { cur += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cur += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === delimiter) { cells.push(cur.trim()); cur = ""; }
        else cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseMarkdownTable(raw) {
    var lines = String(raw || "").trim().split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length < 2) return null;
    function splitRow(line) {
      var trimmed = line.replace(/^\|/, "").replace(/\|$/, "");
      var out = [];
      var cur = "";
      for (var i = 0; i < trimmed.length; i++) {
        if (trimmed[i] === "\\" && trimmed[i + 1] === "|") { cur += "|"; i++; }
        else if (trimmed[i] === "|") { out.push(cur.trim()); cur = ""; }
        else cur += trimmed[i];
      }
      out.push(cur.trim());
      return out;
    }
    var sepCells = splitRow(lines[1]);
    if (!sepCells.every(function (c) { return /^:?-{2,}:?$/.test(c); })) return null;
    var alignments = sepCells.map(function (c) {
      if (c.startsWith(":") && c.endsWith(":")) return "center";
      if (c.endsWith(":")) return "right";
      return "left";
    });
    var rows = [splitRow(lines[0])];
    for (var r = 2; r < lines.length; r++) rows.push(splitRow(lines[r]));
    var colCount = Math.max.apply(null, rows.map(function (r) { return r.length; }).concat([alignments.length]));
    while (alignments.length < colCount) alignments.push("left");
    rows = rows.map(function (r) { while (r.length < colCount) r.push(""); return r; });
    return { rows: rows, alignments: alignments };
  }

  function parseTabularInput(raw) {
    var text = String(raw || "").trim();
    if (!text) return { rows: [["Header 1", "Header 2", "Header 3"], ["Value A", "Value B", "Value C"]], alignments: ["left", "left", "left"] };
    var md = parseMarkdownTable(text);
    if (md) return md;
    var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ""; });
    var delimiter = lines[0].indexOf("\t") !== -1 ? "\t" : (lines[0].indexOf(",") !== -1 ? "," : null);
    var rows = lines.map(function (line) { return delimiter ? parseCsvLine(line, delimiter) : line.trim().split(/\s{2,}/); });
    var colCount = Math.max(1, Math.max.apply(null, rows.map(function (r) { return r.length; })));
    rows = rows.map(function (r) { while (r.length < colCount) r.push(""); return r; });
    var alignments = [];
    for (var i = 0; i < colCount; i++) alignments.push("left");
    return { rows: rows, alignments: alignments };
  }

  function escapeCell(text) {
    return String(text == null ? "" : text).replace(/\r?\n/g, " ").replace(/\|/g, "\\|");
  }

  function displayWidth(text) {
    var w = 0;
    for (var i = 0; i < text.length; i++) w += text.charCodeAt(i) > 255 ? 2 : 1;
    return w;
  }

  function renderMarkdownTable(model, options) {
    var opts = options || {};
    var padded = opts.compact !== true;
    var rows = model.rows;
    var alignments = model.alignments;
    if (!rows.length || !rows[0].length) return "";
    var colCount = rows[0].length;
    var escapedRows = rows.map(function (r) {
      var out = [];
      for (var c = 0; c < colCount; c++) out.push(escapeCell(r[c] || ""));
      return out;
    });
    var widths = [];
    for (var c = 0; c < colCount; c++) {
      var minW = alignments[c] === "center" ? 5 : (alignments[c] === "right" ? 4 : 3);
      var maxW = minW;
      if (padded) escapedRows.forEach(function (r) { maxW = Math.max(maxW, displayWidth(r[c])); });
      widths.push(maxW);
    }
    function padCell(val, width, align) {
      if (!padded) return val;
      var diff = Math.max(0, width - displayWidth(val));
      if (align === "right") return " ".repeat(diff) + val;
      if (align === "center") {
        var left = Math.floor(diff / 2);
        return " ".repeat(left) + val + " ".repeat(diff - left);
      }
      return val + " ".repeat(diff);
    }
    function sepCell(width, align) {
      var w = Math.max(3, width);
      if (align === "center") return ":" + "-".repeat(Math.max(1, w - 2)) + ":";
      if (align === "right") return "-".repeat(Math.max(2, w - 1)) + ":";
      return ":" + "-".repeat(Math.max(2, w - 1));
    }
    var header = "| " + escapedRows[0].map(function (v, c) { return padCell(v, widths[c], alignments[c]); }).join(" | ") + " |";
    var sep = "| " + widths.map(function (w, c) { return sepCell(w, alignments[c]); }).join(" | ") + " |";
    var body = escapedRows.slice(1).map(function (r) {
      return "| " + r.map(function (v, c) { return padCell(v, widths[c], alignments[c]); }).join(" | ") + " |";
    });
    return [header, sep].concat(body).join("\n");
  }

  function initTablePane(parent, switchMdTab) {
    var model = {
      rows: [["Tool", "Category", "Local"], ["JSON", "Dev & Debug", "Yes"], ["Linux", "Reference", "Yes"]],
      alignments: ["left", "center", "right"]
    };
    var gridEl = parent.querySelector("#mdt-grid");
    var outEl = parent.querySelector("#mdt-output");
    var compactEl = parent.querySelector("#mdt-compact");
    var importPanel = parent.querySelector("#mdt-import-panel");

    function updateOutput() { outEl.value = renderMarkdownTable(model, { compact: compactEl.checked }); }
    function nextAlign(cur) { return cur === "left" ? "center" : (cur === "center" ? "right" : "left"); }
    function alignLabel(a) { return a === "center" ? "↔" : (a === "right" ? "⇥" : "⇤"); }

    function renderGrid() {
      var colCount = model.rows[0].length;
      var html = "<thead><tr><th></th>";
      for (var c = 0; c < colCount; c++) {
        html += '<th><div class="mdt-col-controls">' +
          '<button type="button" class="jt-btn mdt-align-btn" data-col="' + c + '" title="' + t("mdTable.toggleAlign") + '">' + alignLabel(model.alignments[c]) + ' ' + model.alignments[c] + '</button>' +
          (colCount > 1 ? '<button type="button" class="mdt-del-btn" data-del-col="' + c + '" aria-label="' + t("mdTable.deleteCol") + '">×</button>' : '') +
          '</div></th>';
      }
      html += "</tr></thead><tbody>";
      model.rows.forEach(function (row, rIdx) {
        html += '<tr class="' + (rIdx === 0 ? "mdt-header-row" : "") + '">';
        html += '<td class="mdt-row-ctrl">' + (rIdx > 0 && model.rows.length > 2 ? '<button type="button" class="mdt-del-btn" data-del-row="' + rIdx + '" aria-label="' + t("mdTable.deleteRow") + '">×</button>' : (rIdx === 0 ? "H" : rIdx)) + '</td>';
        row.forEach(function (val, cIdx) {
          html += '<td><input class="mdt-cell-input" data-r="' + rIdx + '" data-c="' + cIdx + '" value="' + escapeHtml(val).replace(/"/g, "&quot;") + '" style="text-align:' + model.alignments[cIdx] + '"></td>';
        });
        html += "</tr>";
      });
      html += "</tbody>";
      gridEl.innerHTML = html;

      gridEl.querySelectorAll(".mdt-cell-input").forEach(function (input) {
        input.addEventListener("input", function () {
          model.rows[Number(this.dataset.r)][Number(this.dataset.c)] = this.value;
          updateOutput();
        });
      });
      gridEl.querySelectorAll("[data-col]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var c = Number(this.dataset.col);
          model.alignments[c] = nextAlign(model.alignments[c]);
          renderGrid();
          updateOutput();
        });
      });
      gridEl.querySelectorAll("[data-del-col]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var c = Number(this.dataset.delCol);
          if (model.rows[0].length <= 1) return;
          model.alignments.splice(c, 1);
          model.rows.forEach(function (r) { r.splice(c, 1); });
          renderGrid();
          updateOutput();
        });
      });
      gridEl.querySelectorAll("[data-del-row]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var r = Number(this.dataset.delRow);
          if (model.rows.length <= 2) return;
          model.rows.splice(r, 1);
          renderGrid();
          updateOutput();
        });
      });
      updateOutput();
    }

    parent.querySelector("#mdt-add-row").addEventListener("click", function () {
      model.rows.push(model.rows[0].map(function () { return ""; }));
      renderGrid();
    });
    parent.querySelector("#mdt-add-col").addEventListener("click", function () {
      model.alignments.push("left");
      model.rows.forEach(function (r, idx) { r.push(idx === 0 ? "Header " + (r.length + 1) : ""); });
      renderGrid();
    });
    parent.querySelector("#mdt-clear").addEventListener("click", function () {
      model = { rows: [["Header 1", "Header 2"], ["", ""]], alignments: ["left", "left"] };
      renderGrid();
    });
    parent.querySelector("#mdt-import-toggle").addEventListener("click", function () { importPanel.classList.toggle("hidden"); });
    parent.querySelector("#mdt-import-apply").addEventListener("click", function () {
      model = parseTabularInput(parent.querySelector("#mdt-import-input").value);
      importPanel.classList.add("hidden");
      renderGrid();
    });
    compactEl.addEventListener("change", updateOutput);
    parent.querySelector("#mdt-copy").addEventListener("click", function () {
      if (!outEl.value) return;
      navigator.clipboard.writeText(outEl.value).then(function () {
        if (window.showCopyToast) window.showCopyToast(t("mdTable.copied"));
      }).catch(function () {});
    });
    parent.querySelector("#mdt-insert-editor").addEventListener("click", function () {
      if (!outEl.value) return;
      var cur = editor.value;
      editor.value = cur ? cur.replace(/\n*$/, "\n\n") + outEl.value + "\n" : outEl.value + "\n";
      switchMdTab("editor");
      renderPreview();
      if (window.showCopyToast) window.showCopyToast(t("mdTable.inserted"));
    });
    renderGrid();
  }

  return { init: init, parseTabularInput: parseTabularInput, parseMarkdownTable: parseMarkdownTable, renderMarkdownTable: renderMarkdownTable };
})();
