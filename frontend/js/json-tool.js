// JSON Tool — focused formatter, automatic side-by-side comparison, and structured-data conversion.
var JsonTool = (function () {
  var editor, lineNumbers, viewer, viewerGutter, viewerCode;
  var viewMode = "edit";
  var foldModel = {};
  var folded = {};
  var formatRequest = 0;
  var buildFieldIndex;
  var fieldIndex;
  var fieldMatches = [];
  var activeField = -1;
  var convertRatio = 0.5;
  var compareRatio = 0.5;
  var convertTimer = null;
  var compareTimer = null;
  var compareRunId = 0;
  var compareLeftHl = null;
  var compareRightHl = null;

  // ponytail: conversion and diff engines are shared with the dedicated tools.
  var CONVERTER_URL = "/js/converter-tool.js?v=20261206";
  var DIFF_URL = "/js/diff-tool.js";
  var FORMATS = ["json", "yaml", "csv", "xml"];
  var CONVERT_TARGETS = {
    json: ["yaml", "csv", "xml"],
    yaml: ["json", "csv", "xml"],
    csv: ["json", "yaml", "xml"],
    xml: ["json", "yaml", "csv"]
  };
  var EXAMPLES = {
    api: { status: "ok", data: [{ id: 101, name: "Tools24", active: true }], pagination: { page: 1, total: 1 } },
    config: { app: { name: "DevTools", locale: "zh-CN", theme: "dark" }, features: ["json", "jwt", "image"], debug: false },
    nested: { user: { id: 42, profile: { nickname: "developer", tags: ["web", "mobile"] } }, permissions: { read: true, write: false } }
  };

  function t(key) { return (window.__t && window.__t(key)) || key; }

  function init(parent) {
    parent.innerHTML =
      '<div class="json-tool json-tool-single" data-clarity-mask="true">' +
      '  <div class="b64-tabs" role="tablist" aria-label="' + t("json.tabGroup") + '">' +
      '    <button id="jt-tab-format" class="b64-tab active" type="button" role="tab" aria-selected="true" aria-controls="jt-pane-format">' + t("json.format") + '</button>' +
      '    <button id="jt-tab-compare" class="b64-tab" type="button" role="tab" aria-selected="false" aria-controls="jt-pane-compare">' + t("json.compare") + '</button>' +
      '    <button id="jt-tab-convert" class="b64-tab" type="button" role="tab" aria-selected="false" aria-controls="jt-pane-convert">' + t("json.convert") + '</button>' +
      '    <button id="jt-tab-schema" class="b64-tab" type="button" role="tab" aria-selected="false" aria-controls="jt-pane-schema">' + t("schemaTool.tab") + '</button>' +
      '    <button id="jt-tab-codegen" class="b64-tab" type="button" role="tab" aria-selected="false" aria-controls="jt-pane-codegen">' + t("json.codegenTab") + '</button>' +
      '  </div>' +
      '  <div id="jt-pane-format" class="b64-pane" role="tabpanel">' +
      '    <div class="json-toolbar">' +
      '      <button id="jt-format" class="jt-btn jt-btn-primary" type="button">' + t("json.formatBtn") + '</button>' +
      '      <button id="jt-compact" class="jt-btn" type="button">' + t("json.compact") + '</button>' +
      '      <button id="jt-expand-all" class="jt-btn" type="button" disabled>' + t("json.expandAll") + '</button>' +
      '      <button id="jt-collapse-all" class="jt-btn" type="button" disabled>' + t("json.collapseAll") + '</button>' +
      '      <button id="jt-edit" class="jt-btn hidden" type="button">' + t("json.edit") + '</button>' +
      '      <button id="jt-copy" class="jt-btn" type="button">' + t("json.copy") + '</button>' +
      '      <button id="jt-clear" class="jt-btn" type="button">' + t("json.clear") + '</button>' +
      '      <button id="jt-to-code" class="jt-btn" type="button">' + t("json.toCode") + '</button>' +
      '      <select id="jt-example" class="settings-select jt-example-select" aria-label="' + t("json.loadExample") + '"><option value="">' + t("json.loadExample") + '</option><option value="api">' + t("json.exampleApi") + '</option><option value="config">' + t("json.exampleConfig") + '</option><option value="nested">' + t("json.exampleNested") + '</option></select>' +
      '      <span id="jt-msg" class="jt-msg" aria-live="polite"></span>' +
      '    </div>' +
      '    <div id="jt-edit-shell" class="jt-editor-wrap json-editor-single">' +
      '      <pre id="jt-line-numbers" class="jt-line-numbers" aria-hidden="true">1</pre>' +
      '      <textarea id="jt-editor" class="jt-editor" spellcheck="false" placeholder="' + t("json.placeholder") + '" aria-label="' + t("json.placeholder") + '"></textarea>' +
      '    </div>' +
      '    <div id="jt-field-toolbar" class="json-toolbar jt-field-toolbar hidden">' +
      '      <input id="jt-field-search" class="search-input" type="search" autocomplete="off" aria-label="' + t("json.fieldSearch") + '" placeholder="' + t("json.fieldSearch") + '">' +
      '      <button id="jt-field-prev" class="jt-btn" type="button" aria-label="' + t("json.previousField") + '" disabled>↑</button>' +
      '      <button id="jt-field-next" class="jt-btn" type="button" aria-label="' + t("json.nextField") + '" disabled>↓</button>' +
      '      <button id="jt-copy-path" class="jt-btn" type="button" disabled>' + t("json.copyPath") + '</button>' +
      '      <span id="jt-field-status" class="jt-msg" role="status"></span><code id="jt-field-path"></code>' +
      '    </div>' +
      '    <div id="jt-view" class="jt-view json-editor-single hidden" tabindex="0" role="region" aria-label="' + t("json.foldedView") + '">' +
      '      <div id="jt-view-gutter" class="jt-view-gutter" aria-hidden="true"></div>' +
      '      <div id="jt-view-code" class="jt-view-code"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div id="jt-pane-compare" class="b64-pane hidden" role="tabpanel">' +
      '    <div class="json-toolbar json-compare-toolbar">' +
      '      <span id="jc-compare-msg" class="jt-msg" aria-live="polite">' + t("json.compareReady") + '</span>' +
      '    </div>' +
      '    <div class="json-panes">' +
      '      <section class="json-pane jt-compare-pane" aria-label="' + t("json.compareLabelLeft") + '">' +
      '        <div class="jt-pane-label">' + t("json.compareLabelLeft") + '</div>' +
      '        <div class="jt-cmp-editor">' +
      '          <div id="jc-left-hl" class="jt-cmp-hl" aria-hidden="true"></div>' +
      '          <textarea id="jc-left" class="jt-cmp-input" spellcheck="false" wrap="off" placeholder="' + t("json.comparePlaceholder") + '"></textarea>' +
      '        </div>' +
      '      </section>' +
      '      <div id="jc-cmp-resizer" class="jt-resizer" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50" aria-label="' + t("json.resizePanes") + '"></div>' +
      '      <section class="json-pane jt-compare-pane" aria-label="' + t("json.compareLabelRight") + '">' +
      '        <div class="jt-pane-label">' + t("json.compareLabelRight") + '</div>' +
      '        <div class="jt-cmp-editor">' +
      '          <div id="jc-right-hl" class="jt-cmp-hl" aria-hidden="true"></div>' +
      '          <textarea id="jc-right" class="jt-cmp-input" spellcheck="false" wrap="off" placeholder="' + t("json.comparePlaceholder") + '"></textarea>' +
      '        </div>' +
      '      </section>' +
      '    </div>' +
      '  </div>' +
      '  <div id="jt-pane-convert" class="b64-pane hidden" role="tabpanel">' +
      '    <div class="json-toolbar">' +
      '      <select id="jc-from" class="settings-select" aria-label="' + t("json.cvFrom") + '">' + renderFormatOptions() + '</select>' +
      '      <span aria-hidden="true">→</span>' +
      '      <select id="jc-to" class="settings-select" aria-label="' + t("json.cvTo") + '"></select>' +
      '      <button id="jc-convert" class="jt-btn jt-btn-primary" type="button">' + t("json.convertBtn") + '</button>' +
      '      <button id="jc-swap" class="jt-btn" type="button" aria-label="' + t("json.swapDir") + '" title="' + t("json.swapDir") + '">⇄</button>' +
      '      <button id="jc-copy" class="jt-btn" type="button">' + t("json.copy") + '</button>' +
      '      <span id="jc-msg" class="jt-msg" aria-live="polite"></span>' +
      '    </div>' +
      '    <div class="json-panes">' +
      '      <div class="json-pane json-pane-left"><textarea id="jc-input" class="jt-editor" spellcheck="false" placeholder="' + t("json.cvPlaceholder") + '"></textarea></div>' +
      '      <div id="jc-resizer" class="jt-resizer" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="20" aria-valuemax="80" aria-valuenow="50" aria-label="' + t("json.resizePanes") + '"></div>' +
      '      <div class="json-pane json-pane-right"><textarea id="jc-output" class="jt-editor" readonly spellcheck="false" placeholder="' + t("json.cvOutputPlaceholder") + '"></textarea></div>' +
      '    </div>' +
      '  </div>' +
      '  <div id="jt-pane-schema" class="b64-pane local-tool hidden" role="tabpanel" aria-labelledby="jt-tab-schema" data-clarity-mask="true">' +
      '    <p class="tool-intro">' + t("schemaTool.intro") + '</p>' +
      '    <div class="local-tool-fields">' +
      '      <label class="local-tool-field">' + t("schemaTool.schema") + '<textarea id="jt-schema-input" class="b64-textarea" rows="9" maxlength="262144" spellcheck="false" autocomplete="off"></textarea></label>' +
      '      <label class="local-tool-field">' + t("schemaTool.data") + '<textarea id="jt-schema-data" class="b64-textarea" rows="9" maxlength="262144" spellcheck="false" autocomplete="off"></textarea></label>' +
      '    </div>' +
      '    <div class="local-tool-actions"><button id="jt-schema-validate" class="jt-btn jt-btn-primary" type="button">' + t("schemaTool.validate") + '</button>' +
      '    <button id="jt-schema-example" class="jt-btn" type="button">' + t("schemaTool.example") + '</button><span id="jt-schema-status" class="jt-msg" role="status"></span></div>' +
      '    <ol id="jt-schema-errors" class="local-tool-list" aria-live="polite"></ol>' +
      '  </div>' +
      '  <div id="jt-pane-codegen" class="b64-pane local-tool hidden" role="tabpanel" aria-labelledby="jt-tab-codegen" data-clarity-mask="true">' +
      '    <p class="tool-intro">' + t("jsonToCode.intro") + '</p>' +
      '    <div class="b64-tabs" id="j2c-langs">' +
      '      <button type="button" class="b64-tab active" data-lang="typescript">TypeScript</button>' +
      '      <button type="button" class="b64-tab" data-lang="kotlin">Kotlin</button>' +
      '      <button type="button" class="b64-tab" data-lang="swift">Swift</button>' +
      '      <button type="button" class="b64-tab" data-lang="dart">Dart</button>' +
      '      <button type="button" class="b64-tab" data-lang="go">Go</button>' +
      '      <button type="button" class="b64-tab" data-lang="python">Python</button>' +
      '    </div>' +
      '    <div class="j2c-options tool-panel">' +
      '      <label class="tool-field"><span>' + t("jsonToCode.rootName") + '</span><input id="j2c-root" class="settings-select" type="text" value="Root" spellcheck="false"></label>' +
      '      <label class="local-check"><input id="j2c-nullable" type="checkbox"> <span>' + t("jsonToCode.nullable") + '</span></label>' +
      '      <div class="tool-actions">' +
      '        <button id="j2c-generate" class="jt-btn jt-btn-primary" type="button">' + t("jsonToCode.generate") + '</button>' +
      '        <button id="j2c-example" class="jt-btn" type="button">' + t("jsonToCode.example") + '</button>' +
      '        <button id="j2c-copy" class="jt-btn" type="button">' + t("jsonToCode.copy") + '</button>' +
      '        <span id="j2c-msg" class="jt-msg" role="status"></span>' +
      '      </div>' +
      '    </div>' +
      '    <div class="j2c-panes">' +
      '      <label class="local-tool-field"><span>' + t("jsonToCode.inputLabel") + '</span><textarea id="j2c-input" class="b64-textarea j2c-textarea" spellcheck="false" placeholder="' + t("jsonToCode.inputPlaceholder") + '"></textarea></label>' +
      '      <label class="local-tool-field"><span>' + t("jsonToCode.outputLabel") + '</span><textarea id="j2c-output" class="b64-textarea j2c-textarea" readonly spellcheck="false"></textarea></label>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    editor = document.getElementById("jt-editor");
    lineNumbers = document.getElementById("jt-line-numbers");
    viewer = document.getElementById("jt-view");
    viewerGutter = document.getElementById("jt-view-gutter");
    viewerCode = document.getElementById("jt-view-code");

    document.getElementById("jt-tab-format").addEventListener("click", function () { switchTab("format"); });
    document.getElementById("jt-tab-compare").addEventListener("click", function () { switchTab("compare"); });
    document.getElementById("jt-tab-convert").addEventListener("click", function () { switchTab("convert"); });
    document.getElementById("jt-tab-schema").addEventListener("click", function () { switchTab("schema"); });
    document.getElementById("jt-tab-codegen").addEventListener("click", function () { switchTab("codegen"); });
    document.getElementById("jt-format").addEventListener("click", formatJson);
    document.getElementById("jt-compact").addEventListener("click", compactJson);
    document.getElementById("jt-expand-all").addEventListener("click", expandAll);
    document.getElementById("jt-collapse-all").addEventListener("click", collapseAll);
    document.getElementById("jt-edit").addEventListener("click", function () { showEditor(true); });
    document.getElementById("jt-copy").addEventListener("click", copyJson);
    document.getElementById("jt-field-search").addEventListener("input", searchFields);
    document.getElementById("jt-field-search").addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault();
        selectField(activeField + (event.shiftKey ? -1 : 1));
      }
    });
    document.getElementById("jt-field-prev").addEventListener("click", function () { selectField(activeField - 1); });
    document.getElementById("jt-field-next").addEventListener("click", function () { selectField(activeField + 1); });
    document.getElementById("jt-copy-path").addEventListener("click", function () {
      var field = fieldMatches[activeField];
      if (field) copyText(field.path, "json.pathCopied");
    });
    document.getElementById("jt-clear").addEventListener("click", clearJson);
    document.getElementById("jt-to-code").addEventListener("click", function () {
      var raw = currentJsonText().trim();
      if (!raw) { setMsg("✗ " + t("json.emptyToCode"), true); return; }
      var codeInput = document.getElementById("j2c-input");
      if (codeInput) codeInput.value = raw;
      switchTab("codegen");
      runCodegen();
    });
    document.getElementById("jt-example").addEventListener("change", loadExample);
    editor.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        formatJson();
      }
    });
    bindLineNumbers(editor, lineNumbers);
    viewer.addEventListener("copy", copyViewerSelection);
    initComparePane(parent);
    initConvertPane(parent);
    initSchemaPane(parent);
    initCodegenPane(parent);
    var action = new URLSearchParams(location.search).get("action");
    if (action === "json-schema") switchTab("schema");
    else if (action === "json-to-code" || window.__toolSubpage === "to-code") switchTab("codegen");
    var handoff = window.__consumeToolPayload && window.__consumeToolPayload("json");
    if (handoff) {
      editor.value = String(handoff);
      updateLineNumbers(editor, lineNumbers);
      formatJson();
    }
  }

  function initSchemaPane(parent) {
    const pane = parent.querySelector("#jt-pane-schema");
    const schema = pane.querySelector("#jt-schema-input");
    const data = pane.querySelector("#jt-schema-data");
    const status = pane.querySelector("#jt-schema-status");
    const button = pane.querySelector("#jt-schema-validate");
    const errors = pane.querySelector("#jt-schema-errors");
    let worker, timer;

    function stop() {
      clearTimeout(timer);
      if (worker) worker.terminate();
      worker = null;
      button.disabled = false;
    }
    function report(key, ok, count) {
      status.className = "jt-msg " + (ok ? "jt-msg-ok" : "jt-msg-error");
      status.textContent = t("schemaTool." + key).replace("{count}", count);
    }
    function clear() {
      stop();
      status.textContent = "";
      errors.replaceChildren();
    }
    pane.addEventListener("input", clear);
    pane.querySelector("#jt-schema-example").addEventListener("click", function () {
      clear();
      schema.value = JSON.stringify({ type: "object", properties: { id: { type: "integer" } }, required: ["id"] }, null, 2);
      data.value = JSON.stringify({ id: "42" }, null, 2);
    });
    button.addEventListener("click", function () {
      clear();
      if (!schema.value.trim() || !data.value.trim()) { report("missing", false); return; }
      button.disabled = true;
      report("working", true);
      try {
        const task = new Worker(window.__toolAssetUrl("/js/schema-worker.js"), { type: "module" });
        worker = task;
        task.onmessage = function (event) {
          if (worker !== task) return;
          stop();
          if (!pane.isConnected) return;
          const result = event.data;
          report(result.status, result.status === "valid", result.count);
          (result.errors || []).forEach(function (error) {
            const row = document.createElement("li");
            const key = "schemaTool.issues." + error.rule;
            let message = t(key);
            if (message === key) message = t("schemaTool.ruleFailed").replace("{rule}", error.rule);
            message = message.replace(/\{(\w+)\}/g, (_, field) => String(error.params[field] ?? "—"));
            row.textContent = `${error.path || "$"} ${message}`;
            errors.append(row);
          });
        };
        task.onerror = function () {
          if (worker === task) { stop(); report("loadFailed", false); }
        };
        timer = setTimeout(function () { stop(); report("timeout", false); }, 4000);
        task.postMessage({ schema: schema.value, data: data.value });
      } catch (_) { stop(); report("loadFailed", false); }
    });
  }

  // ═══ Format tab ═══

  function currentJsonText() { return editor ? editor.value : ""; }

  async function rewriteJson(pretty) {
    var request = ++formatRequest;
    var input = editor;
    var raw = input.value;
    if (!raw.trim()) { setMsg("", false); return; }
    var json;
    try {
      json = await import(window.__toolAssetUrl("/js/json-editor.mjs"));
    } catch (_) {
      if (request === formatRequest && input.isConnected) setMsg("✗ " + t("toolHeader.resourceLoadFailed"), true);
      return;
    }
    if (request !== formatRequest || !input.isConnected || input.value !== raw) return;
    try {
      input.value = json.formatJsonText(raw, pretty);
    } catch (error) { showJsonError(error, raw); return; }
    if (pretty) showViewer(input.value, json.indexJsonFields);
    else showEditor(false);
    updateLineNumbers(editor, lineNumbers);
    setMsg("✓ " + t(pretty ? "json.valid" : "json.compacted"), false);
  }

  function formatJson() { return rewriteJson(true); }
  function compactJson() { return rewriteJson(false); }

  function showViewer(text, indexFields) {
    viewMode = "view";
    foldModel = computeFoldModel(text);
    folded = {};
    buildFieldIndex = indexFields;
    fieldIndex = null;
    fieldMatches = [];
    activeField = -1;
    document.getElementById("jt-field-search").value = "";
    updateFieldControls();
    document.getElementById("jt-field-toolbar").classList.remove("hidden");
    document.getElementById("jt-edit-shell").classList.add("hidden");
    viewer.classList.remove("hidden");
    updateViewControls();
    renderViewer();
    viewer.focus();
  }

  function showEditor(focus) {
    viewMode = "edit";
    document.getElementById("jt-field-toolbar").classList.add("hidden");
    viewer.classList.add("hidden");
    document.getElementById("jt-edit-shell").classList.remove("hidden");
    updateViewControls();
    updateLineNumbers(editor, lineNumbers);
    if (focus) editor.focus();
  }

  function searchFields() {
    var query = document.getElementById("jt-field-search").value.trim().toLowerCase();
    if (query && fieldIndex === null) {
      try { fieldIndex = buildFieldIndex(currentJsonText()); }
      catch (_) { fieldIndex = []; }
    }
    fieldMatches = query ? fieldIndex.filter(function (field) { return field.name.includes(query); }) : [];
    selectField(0);
  }

  function selectField(index) {
    var count = fieldMatches.length;
    activeField = count ? (index + count) % count : -1;
    var field = fieldMatches[activeField];
    var unfolded = false;
    if (field) {
      Object.keys(folded).forEach(function (line) {
        if (Number(line) < field.line && field.line <= foldModel[line].end) {
          delete folded[line];
          unfolded = true;
        }
      });
    }
    updateFieldControls();
    if (unfolded) renderViewer();
    else viewerCode.querySelector(".is-field-match")?.classList.remove("is-field-match");
    if (!field) return;
    var match = viewerCode.querySelector('.jt-code-line[data-line="' + field.line + '"]');
    match?.classList.add("is-field-match");
    match?.scrollIntoView({ block: "nearest" });
  }

  function updateFieldControls() {
    var field = fieldMatches[activeField];
    var count = fieldMatches.length;
    document.getElementById("jt-field-prev").disabled = count < 2;
    document.getElementById("jt-field-next").disabled = count < 2;
    document.getElementById("jt-copy-path").disabled = !field;
    document.getElementById("jt-field-path").textContent = field ? field.path : "";
    document.getElementById("jt-field-status").textContent = field
      ? t("json.fieldPosition").replace("{index}", activeField + 1).replace("{count}", count)
      : (document.getElementById("jt-field-search").value.trim() ? t("json.noFields") : "");
  }

  function updateViewControls() {
    var viewing = viewMode === "view";
    document.getElementById("jt-expand-all").disabled = !viewing;
    document.getElementById("jt-collapse-all").disabled = !viewing;
    document.getElementById("jt-edit").classList.toggle("hidden", !viewing);
  }

  function renderViewer() {
    var lines = currentJsonText().split("\n");
    var selected = fieldMatches[activeField];
    viewerGutter.innerHTML = "";
    viewerCode.innerHTML = "";
    for (var index = 0; index < lines.length; index++) {
      var hidden = isFoldHidden(index);
      var gutterRow = document.createElement("div");
      gutterRow.className = "jt-view-gutter-row" + (hidden ? " hidden" : "");
      var number = document.createElement("span");
      number.className = "jt-view-line-number";
      number.textContent = String(index + 1);
      gutterRow.appendChild(number);
      if (foldModel[index]) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "jt-view-fold";
        button.dataset.line = String(index);
        button.textContent = folded[index] ? "▸" : "▾";
        button.title = t("json.toggleNode");
        button.setAttribute("aria-label", t("json.toggleNode"));
        button.setAttribute("aria-expanded", String(!folded[index]));
        button.addEventListener("click", function () { toggleFold(Number(this.dataset.line)); });
        gutterRow.appendChild(button);
      }
      viewerGutter.appendChild(gutterRow);

      var codeRow = document.createElement("div");
      codeRow.className = "jt-code-line" + (hidden ? " hidden" : "") + (folded[index] ? " is-collapsed" : "") + (selected?.line === index ? " is-field-match" : "");
      codeRow.dataset.line = String(index);
      if (folded[index]) codeRow.dataset.preview = " … " + (foldModel[index].isArray ? "]" : "}");
      codeRow.innerHTML = highlightJsonLine(lines[index]);
      viewerCode.appendChild(codeRow);
    }
  }

  function toggleFold(line) {
    if (!foldModel[line]) return;
    if (folded[line]) delete folded[line];
    else folded[line] = true;
    renderViewer();
  }

  function isFoldHidden(line) {
    return Object.keys(folded).some(function (startValue) {
      var start = Number(startValue);
      var info = foldModel[start];
      return info && line > start && line <= info.end;
    });
  }

  function expandAll() {
    folded = {};
    renderViewer();
  }

  function collapseAll() {
    folded = {};
    Object.keys(foldModel).forEach(function (line) { folded[line] = true; });
    renderViewer();
  }

  // Records every multi-line JSON object/array and its closing line.
  function computeFoldModel(text) {
    var model = {};
    var stack = [];
    var inString = false;
    var escaped = false;
    var lines = text.split("\n");
    for (var lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      var line = lines[lineIndex];
      for (var charIndex = 0; charIndex < line.length; charIndex++) {
        var character = line[charIndex];
        if (inString) {
          if (escaped) escaped = false;
          else if (character === "\\") escaped = true;
          else if (character === '"') inString = false;
          continue;
        }
        if (character === '"') { inString = true; continue; }
        if (character === "{" || character === "[") {
          stack.push({ line: lineIndex, isArray: character === "[", count: 0, hasValue: false });
          continue;
        }
        if (character === "," && stack.length) {
          stack[stack.length - 1].count++;
          stack[stack.length - 1].hasValue = true;
          continue;
        }
        if (character === "}" || character === "]") {
          var entry = stack.pop();
          if (entry && lineIndex > entry.line) {
            var openLine = lines[entry.line].trim();
            var empty = (openLine.endsWith("{") && line.trim().startsWith("}")) || (openLine.endsWith("[") && line.trim().startsWith("]"));
            model[entry.line] = { end: lineIndex, count: empty ? 0 : entry.count + 1, isArray: entry.isArray };
          }
          if (stack.length) stack[stack.length - 1].hasValue = true;
        }
      }
      inString = false;
    }
    return model;
  }

  function highlightJsonLine(line) {
    var tokenPattern = /("(?:\\.|[^"\\])*")(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\b(?:true|false)\b|\bnull\b|[{}\[\],]/g;
    var html = "";
    var lastIndex = 0;
    var match;
    while ((match = tokenPattern.exec(line))) {
      html += escapeHtml(line.slice(lastIndex, match.index));
      var token = match[0];
      var className = "jt-bracket";
      if (token[0] === '"') className = match[2] ? "jt-key" : "jt-string";
      else if (token === "true" || token === "false") className = "jt-bool";
      else if (token === "null") className = "jt-null";
      else if (/^-?\d/.test(token)) className = "jt-number";
      html += '<span class="' + className + '">' + escapeHtml(token) + '</span>';
      lastIndex = tokenPattern.lastIndex;
    }
    return html + escapeHtml(line.slice(lastIndex));
  }

  function copyViewerSelection(event) {
    var selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", selection.toString());
  }

  function copyJson() {
    var value = currentJsonText();
    if (value) copyText(value, "json.copied");
  }

  function copyText(value, key) {
    navigator.clipboard.writeText(value).then(function () {
      showCopyToast(t(key));
      setMsg("✓ " + t(key), false);
    }).catch(function () {
      setMsg("✗ " + t("json.copyFailed"), true);
    });
  }

  function clearJson() {
    editor.value = "";
    showEditor(true);
    updateLineNumbers(editor, lineNumbers);
    setMsg("", false);
  }

  function loadExample() {
    var select = document.getElementById("jt-example");
    if (!EXAMPLES[select.value]) return;
    editor.value = JSON.stringify(EXAMPLES[select.value], null, 2);
    select.value = "";
    updateLineNumbers(editor, lineNumbers);
    showViewer(editor.value);
    setMsg("✓ " + t("json.exampleLoaded"), false);
  }

  function bindLineNumbers(textarea, gutter) {
    textarea.addEventListener("input", function () { updateLineNumbers(textarea, gutter); });
    textarea.addEventListener("scroll", function () { gutter.scrollTop = textarea.scrollTop; });
    updateLineNumbers(textarea, gutter);
  }

  function updateLineNumbers(textarea, gutter, activeLine) {
    var count = Math.max(1, textarea.value.split("\n").length);
    var numbers = [];
    for (var line = 1; line <= count; line++) {
      numbers.push('<span' + (line === activeLine ? ' class="active"' : "") + '>' + line + '</span>');
    }
    gutter.innerHTML = numbers.join("");
    gutter.scrollTop = textarea.scrollTop;
  }

  function showJsonError(error, raw) {
    showEditor(false);
    var details = locateJsonError(error, raw);
    var location = details.line ? t("json.errorLocation").replace("{line}", details.line).replace("{column}", details.column) : error.message;
    setMsg("✗ " + location, true);
    if (Number.isInteger(details.position)) {
      editor.focus();
      editor.setSelectionRange(details.position, Math.min(details.position + 1, raw.length));
    }
    updateLineNumbers(editor, lineNumbers, details.line);
  }

  function locateJsonError(error, raw) {
    var positionMatch = String(error.message).match(/position\s+(\d+)/i);
    var lineMatch = String(error.message).match(/line\s+(\d+)\s+column\s+(\d+)/i);
    var position = positionMatch ? Number(positionMatch[1]) : null;
    var line = lineMatch ? Number(lineMatch[1]) : null;
    var column = lineMatch ? Number(lineMatch[2]) : null;
    if (position !== null) {
      var before = raw.slice(0, position);
      line = before.split("\n").length;
      column = position - before.lastIndexOf("\n");
    }
    return { position: position, line: line, column: column };
  }

  // ═══ Compare tab ═══

  function initComparePane(parent) {
    var left = document.getElementById("jc-left");
    var right = document.getElementById("jc-right");
    compareLeftHl = document.getElementById("jc-left-hl");
    compareRightHl = document.getElementById("jc-right-hl");
    var panes = parent.querySelector("#jt-pane-compare .json-panes");
    var comparePanes = parent.querySelectorAll("#jt-pane-compare .json-pane");
    var leftPane = comparePanes[0];
    var rightPane = comparePanes[1];
    left.addEventListener("input", function () { renderCompareHl(compareLeftHl, left.value, null); scheduleCompare(); });
    right.addEventListener("input", function () { renderCompareHl(compareRightHl, right.value, null); scheduleCompare(); });
    bindCompareScroll(left, right, compareLeftHl, compareRightHl);
    bindHorizontalResizer(document.getElementById("jc-cmp-resizer"), panes, leftPane, rightPane, function () { return compareRatio; }, function (value) { compareRatio = value; });
    applySplit(leftPane, rightPane, compareRatio);
    renderCompareHl(compareLeftHl, "", null);
    renderCompareHl(compareRightHl, "", null);
  }

  function scheduleCompare() {
    clearTimeout(compareTimer);
    compareTimer = setTimeout(runCompare, 350);
  }

  function ensureDiffTool() {
    if (window.DiffTool && window.DiffTool.compareStatuses) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = DIFF_URL;
      script.onload = resolve;
      script.onerror = function () { reject(new Error(t("json.compareLoadFailed"))); };
      document.head.appendChild(script);
    });
  }

  function runCompare() {
    var runId = ++compareRunId;
    var leftEl = document.getElementById("jc-left");
    var rightEl = document.getElementById("jc-right");
    if (!leftEl || !rightEl) return;
    var left = leftEl.value;
    var right = rightEl.value;
    var leftValid = jsonValidity(left);
    var rightValid = jsonValidity(right);
    leftEl.parentElement.classList.toggle("is-invalid", leftValid === false);
    rightEl.parentElement.classList.toggle("is-invalid", rightValid === false);
    if (!left && !right) {
      renderCompareHl(compareLeftHl, left, null);
      renderCompareHl(compareRightHl, right, null);
      setCompareMsg(t("json.compareReady"), false);
      return;
    }
    if (leftValid === false || rightValid === false) {
      var invalidLabel = leftValid === false && rightValid === false ? t("json.compareBothInvalid") : leftValid === false ? t("json.compareLeftInvalid") : t("json.compareRightInvalid");
      setCompareMsg("✗ " + invalidLabel, true);
    }
    ensureDiffTool().then(function () {
      if (runId !== compareRunId || !leftEl.isConnected) return;
      var result = window.DiffTool.compareStatuses(left, right);
      if (!result) {
        renderCompareHl(compareLeftHl, left, null);
        renderCompareHl(compareRightHl, right, null);
        setCompareMsg("✗ " + t("json.compareTooLarge"), true);
        return;
      }
      renderCompareHl(compareLeftHl, left, result.left);
      renderCompareHl(compareRightHl, right, result.right);
      if (leftValid !== false && rightValid !== false) {
        setCompareMsg(result.added || result.removed ? t("json.compareDifferent") : "✓ " + t("json.compareSame"), false);
      }
    }).catch(function (error) {
      if (runId === compareRunId && leftEl.isConnected) setCompareMsg("✗ " + (error.message || error), true);
    });
  }

  function jsonValidity(text) {
    if (!text.trim()) return null;
    try { JSON.parse(text); return true; } catch (error) { return false; }
  }

  function renderCompareHl(highlight, text, status) {
    var scrollTop = highlight.scrollTop;
    var scrollLeft = highlight.scrollLeft;
    highlight.innerHTML = text.split("\n").map(function (line, index) {
      var state = status && status[index + 1] && status[index + 1] !== "same" ? " cmp-" + status[index + 1] : "";
      return '<div class="cmp-line' + state + '">' + (line ? escapeHtml(line) : "&nbsp;") + '</div>';
    }).join("");
    highlight.scrollTop = scrollTop;
    highlight.scrollLeft = scrollLeft;
  }

  function bindCompareScroll(left, right, leftHighlight, rightHighlight) {
    var syncing = false;
    left.addEventListener("scroll", function () {
      leftHighlight.scrollTop = left.scrollTop;
      leftHighlight.scrollLeft = left.scrollLeft;
      if (!syncing) {
        syncing = true;
        right.scrollTop = left.scrollTop;
        syncing = false;
      }
    });
    right.addEventListener("scroll", function () {
      rightHighlight.scrollTop = right.scrollTop;
      rightHighlight.scrollLeft = right.scrollLeft;
      if (!syncing) {
        syncing = true;
        left.scrollTop = right.scrollTop;
        syncing = false;
      }
    });
  }

  function setCompareMsg(text, isError) {
    var message = document.getElementById("jc-compare-msg");
    message.textContent = text;
    message.className = "jt-msg" + (isError ? " jt-msg-error" : " jt-msg-ok");
  }

  // ═══ Convert tab ═══

  function initConvertPane(parent) {
    renderTargets("json", "yaml");
    var input = document.getElementById("jc-input");
    var panes = parent.querySelector("#jt-pane-convert .json-panes");
    var leftPane = parent.querySelector("#jt-pane-convert .json-pane-left");
    var rightPane = parent.querySelector("#jt-pane-convert .json-pane-right");
    document.getElementById("jc-convert").addEventListener("click", doConvert);
    document.getElementById("jc-swap").addEventListener("click", swapDirection);
    document.getElementById("jc-copy").addEventListener("click", copyConvertResult);
    document.getElementById("jc-from").addEventListener("change", function () { renderTargets(this.value); scheduleConvert(); });
    input.addEventListener("input", scheduleConvert);
    bindHorizontalResizer(document.getElementById("jc-resizer"), panes, leftPane, rightPane, function () { return convertRatio; }, function (value) { convertRatio = value; });
    applySplit(leftPane, rightPane, convertRatio);
  }

  function scheduleConvert() {
    clearTimeout(convertTimer);
    convertTimer = setTimeout(doConvert, 300);
  }

  function renderFormatOptions() {
    return FORMATS.map(function (format) { return '<option value="' + format + '">' + format.toUpperCase() + '</option>'; }).join("");
  }

  function renderTargets(from, keep) {
    var targets = CONVERT_TARGETS[from] || [];
    var select = document.getElementById("jc-to");
    select.innerHTML = targets.map(function (format) { return '<option value="' + format + '">' + format.toUpperCase() + '</option>'; }).join("");
    if (keep !== undefined && targets.indexOf(keep) !== -1) select.value = keep;
  }

  function ensureConverter() {
    if (window.ConverterTool && window.ConverterTool.convertText) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = CONVERTER_URL;
      script.onload = resolve;
      script.onerror = function () { reject(new Error(t("json.cvLoadFailed"))); };
      document.head.appendChild(script);
    });
  }

  function convertStructuredText(from, to, raw) {
    if (from === "json" || to === "json") return window.ConverterTool.convertText(from, to, raw);
    return window.ConverterTool.convertText(from, "json", raw).then(function (intermediate) {
      return window.ConverterTool.convertText("json", to, intermediate.content);
    });
  }

  function doConvert() {
    var input = document.getElementById("jc-input");
    var output = document.getElementById("jc-output");
    var from = document.getElementById("jc-from").value;
    var to = document.getElementById("jc-to").value;
    var raw = input.value;
    if (!raw.trim()) { output.value = ""; setConvertMsg("", false); return; }
    setConvertMsg(t("json.converting"), false);
    ensureConverter().then(function () { return convertStructuredText(from, to, raw); }).then(function (result) {
      output.value = result.content;
      setConvertMsg("✓ " + t("json.cvConverted"), false);
    }).catch(function (error) {
      output.value = "";
      setConvertMsg("✗ " + (error && error.message ? error.message : error), true);
    });
  }

  function copyConvertResult() {
    var output = document.getElementById("jc-output");
    if (!output.value) return;
    navigator.clipboard.writeText(output.value).then(function () {
      showCopyToast(t("json.copied"));
      setConvertMsg("✓ " + t("json.copied"), false);
    }).catch(function () { setConvertMsg("✗ " + t("json.copyFailed"), true); });
  }

  function swapDirection() {
    var fromElement = document.getElementById("jc-from");
    var toElement = document.getElementById("jc-to");
    var input = document.getElementById("jc-input");
    var output = document.getElementById("jc-output");
    var previousFrom = fromElement.value;
    var nextFrom = toElement.value;
    fromElement.value = nextFrom;
    renderTargets(nextFrom, previousFrom);
    var inputValue = input.value;
    input.value = output.value;
    output.value = inputValue;
    setConvertMsg("", false);
    if (input.value.trim()) doConvert();
  }

  // ═══ Shared UI helpers ═══

  function switchTab(mode) {
    ["format", "compare", "convert", "schema", "codegen"].forEach(function (name) {
      var active = mode === name;
      document.getElementById("jt-tab-" + name).classList.toggle("active", active);
      document.getElementById("jt-tab-" + name).setAttribute("aria-selected", String(active));
      document.getElementById("jt-pane-" + name).classList.toggle("hidden", !active);
    });
    if (mode === "compare") scheduleCompare();
    if (mode === "codegen") {
      var codeInput = document.getElementById("j2c-input");
      var formatted = currentJsonText().trim();
      if (codeInput && formatted && (!codeInput.value.trim() || codeInput.dataset.seeded === "1")) {
        codeInput.value = formatted;
        codeInput.dataset.seeded = "0";
      }
      runCodegen();
    }
  }

  function bindHorizontalResizer(resizer, container, leftPane, rightPane, getRatio, setRatio) {
    function updateRatio(next) {
      setRatio(next);
      applySplit(leftPane, rightPane, next);
      resizer.setAttribute("aria-valuenow", String(Math.round(next * 100)));
    }
    resizer.addEventListener("pointerdown", function (event) {
      if (window.matchMedia("(max-width: 760px)").matches) return;
      event.preventDefault();
      var bounds = container.getBoundingClientRect();
      var startX = event.clientX;
      var startRatio = getRatio();
      resizer.setPointerCapture(event.pointerId);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      function onMove(moveEvent) {
        var next = Math.max(0.2, Math.min(0.8, startRatio + (moveEvent.clientX - startX) / bounds.width));
        updateRatio(next);
      }
      function onUp(upEvent) {
        resizer.releasePointerCapture(upEvent.pointerId);
        resizer.removeEventListener("pointermove", onMove);
        resizer.removeEventListener("pointerup", onUp);
        resizer.removeEventListener("pointercancel", onUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      }
      resizer.addEventListener("pointermove", onMove);
      resizer.addEventListener("pointerup", onUp);
      resizer.addEventListener("pointercancel", onUp);
    });
    resizer.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      var direction = event.key === "ArrowLeft" ? -1 : 1;
      updateRatio(Math.max(0.2, Math.min(0.8, getRatio() + direction * 0.05)));
    });
  }

  function applySplit(leftPane, rightPane, ratio) {
    leftPane.style.flex = ratio + " 1 0";
    rightPane.style.flex = (1 - ratio) + " 1 0";
  }

  function setMsg(text, isError) {
    var message = document.getElementById("jt-msg");
    if (!message) return;
    message.textContent = text;
    message.className = "jt-msg" + (isError ? " jt-msg-error" : " jt-msg-ok");
  }

  function setConvertMsg(text, isError) {
    var message = document.getElementById("jc-msg");
    if (!message) return;
    message.textContent = text;
    message.className = "jt-msg" + (isError ? " jt-msg-error" : " jt-msg-ok");
  }

  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\"/g, "&quot;");
  }

  // ═══ JSON to Code Models ═══

  var CODEGEN_EXAMPLE = JSON.stringify({
    code: 0,
    message: "ok",
    data: {
      userId: 10042,
      display_name: "Alice",
      score: 98.5,
      verified: true,
      tags: ["pro", "early-adopter"],
      items: [
        { id: 1, title: "Starter", note: null },
        { id: 2, title: "Enterprise", discount: 0.15 }
      ]
    }
  }, null, 2);

  function sanitizeIdent(name, fallback) {
    var parts = String(name || "").replace(/[^a-zA-Z0-9_$]+/g, " ").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return fallback || "Root";
    var pascal = parts.map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join("");
    if (/^\d/.test(pascal)) pascal = "Item" + pascal;
    return pascal;
  }

  function toCamel(name) {
    var clean = String(name || "").replace(/[^a-zA-Z0-9_$]+/g, " ").trim();
    if (!clean) return "field";
    var parts = clean.split(/\s+/);
    var first = parts[0].charAt(0).toLowerCase() + parts[0].slice(1);
    var rest = parts.slice(1).map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join("");
    var out = first + rest;
    if (/^\d/.test(out)) out = "f" + out;
    return out;
  }

  function toSnake(name) {
    var out = String(name || "")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase();
    if (!out) out = "field";
    if (/^\d/.test(out)) out = "f_" + out;
    return out;
  }

  function singularize(name) {
    var s = sanitizeIdent(name, "Item");
    if (s.length > 3 && s.endsWith("ies")) return s.slice(0, -3) + "y";
    if (s.length > 2 && s.endsWith("s") && !s.endsWith("ss")) return s.slice(0, -1);
    return s + "Item";
  }

  function inferSchema(value, hint, definitions, seenNames) {
    if (value === null || value === undefined) return { kind: "null", nullable: true };
    if (Array.isArray(value)) {
      if (!value.length) return { kind: "array", elem: { kind: "any", nullable: false }, nullable: false };
      var elemHint = singularize(hint);
      var elems = value.map(function (item) { return inferSchema(item, elemHint, definitions, seenNames); });
      var merged = mergeSchemas(elems, elemHint, definitions, seenNames);
      return { kind: "array", elem: merged, nullable: false };
    }
    if (typeof value === "object") {
      var typeName = sanitizeIdent(hint, "Root");
      if (seenNames[typeName]) {
        var n = 2;
        while (seenNames[typeName + n]) n++;
        typeName = typeName + n;
      }
      seenNames[typeName] = true;
      var fields = Object.keys(value).map(function (key) {
        return { key: key, schema: inferSchema(value[key], key, definitions, seenNames) };
      });
      var def = { kind: "object", name: typeName, fields: fields, nullable: false };
      definitions.push(def);
      return def;
    }
    if (typeof value === "number") return { kind: Number.isInteger(value) ? "int" : "double", nullable: false };
    if (typeof value === "boolean") return { kind: "bool", nullable: false };
    return { kind: "string", nullable: false };
  }

  function mergeSchemas(schemas, hint, definitions, seenNames) {
    var nullable = schemas.some(function (s) { return s.nullable || s.kind === "null"; });
    var nonNull = schemas.filter(function (s) { return s.kind !== "null"; });
    if (!nonNull.length) return { kind: "any", nullable: true };
    var firstKind = nonNull[0].kind;
    if (nonNull.every(function (s) { return s.kind === "object"; })) {
      var fieldMap = {};
      var keyOrder = [];
      nonNull.forEach(function (obj) {
        obj.fields.forEach(function (f) {
          if (!fieldMap[f.key]) { fieldMap[f.key] = []; keyOrder.push(f.key); }
          fieldMap[f.key].push(f.schema);
        });
      });
      nonNull.forEach(function (obj) {
        var idx = definitions.indexOf(obj);
        if (idx !== -1) definitions.splice(idx, 1);
      });
      var mergedFields = keyOrder.map(function (key) {
        var list = fieldMap[key];
        var mergedField = mergeSchemas(list, key, definitions, seenNames);
        if (list.length < nonNull.length) mergedField.nullable = true;
        return { key: key, schema: mergedField };
      });
      var name = sanitizeIdent(hint, "Item");
      if (definitions.some(function (d) { return d.name === name; })) {
        var n = 2;
        while (definitions.some(function (d) { return d.name === name + n; })) n++;
        name = name + n;
      }
      var mergedDef = { kind: "object", name: name, fields: mergedFields, nullable: nullable };
      definitions.push(mergedDef);
      return mergedDef;
    }
    if (nonNull.every(function (s) { return s.kind === "int" || s.kind === "double"; })) {
      var hasDouble = nonNull.some(function (s) { return s.kind === "double"; });
      return { kind: hasDouble ? "double" : "int", nullable: nullable };
    }
    if (nonNull.every(function (s) { return s.kind === firstKind; })) {
      if (firstKind === "array") {
        var elem = mergeSchemas(nonNull.map(function (s) { return s.elem; }), hint, definitions, seenNames);
        return { kind: "array", elem: elem, nullable: nullable };
      }
      return { kind: firstKind, nullable: nullable };
    }
    return { kind: "any", nullable: nullable };
  }

  function formatModelType(schema, lang, makeAllNullable) {
    var nullable = schema.nullable || makeAllNullable;
    function wrap(base) {
      if (!nullable) return base;
      if (lang === "typescript") return base + " | null";
      if (lang === "kotlin" || lang === "swift" || lang === "dart") return base + "?";
      if (lang === "go") return "*" + base;
      if (lang === "python") return "Optional[" + base + "]";
      return base;
    }
    if (schema.kind === "object") return wrap(schema.name);
    if (schema.kind === "array") {
      var elem = formatModelType(schema.elem, lang, false);
      if (lang === "typescript") return wrap(elem.indexOf("|") !== -1 ? "(" + elem + ")[]" : elem + "[]");
      if (lang === "kotlin") return wrap("List<" + elem + ">");
      if (lang === "swift") return wrap("[" + elem + "]");
      if (lang === "dart") return wrap("List<" + elem + ">");
      if (lang === "go") return nullable ? "*[]" + elem : "[]" + elem;
      if (lang === "python") return wrap("list[" + elem + "]");
    }
    var map = {
      typescript: { string: "string", int: "number", double: "number", bool: "boolean", any: "unknown", null: "null" },
      kotlin: { string: "String", int: "Int", double: "Double", bool: "Boolean", any: "Any", null: "Any" },
      swift: { string: "String", int: "Int", double: "Double", bool: "Bool", any: "AnyCodable", null: "AnyCodable" },
      dart: { string: "String", int: "int", double: "double", bool: "bool", any: "dynamic", null: "dynamic" },
      go: { string: "string", int: "int64", double: "float64", bool: "bool", any: "any", null: "any" },
      python: { string: "str", int: "int", double: "float", bool: "bool", any: "Any", null: "Any" }
    };
    if (schema.kind === "null") {
      if (lang === "typescript") return "null";
      if (lang === "python") return "Optional[Any]";
      if (lang === "go") return "any";
      return map[lang].any + (lang === "kotlin" || lang === "swift" || lang === "dart" ? "?" : "");
    }
    if (schema.kind === "any" && lang === "dart") return "dynamic";
    return wrap(map[lang][schema.kind] || map[lang].any);
  }

  function renderModelObject(def, lang, makeAllNullable) {
    var fields = def.fields;
    if (lang === "typescript") {
      return "export interface " + def.name + " {\n" + fields.map(function (f) {
        var opt = (f.schema.nullable || makeAllNullable) ? "?" : "";
        var prop = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(f.key) ? f.key : JSON.stringify(f.key);
        return "  " + prop + opt + ": " + formatModelType(f.schema, lang, makeAllNullable) + ";";
      }).join("\n") + "\n}";
    }
    if (lang === "kotlin") {
      if (!fields.length) return "class " + def.name;
      return "data class " + def.name + "(\n" + fields.map(function (f, i) {
        var prop = toCamel(f.key);
        var ann = prop !== f.key ? '    @SerialName("' + f.key + '")\n' : "";
        var defVal = (f.schema.nullable || makeAllNullable) ? " = null" : "";
        return ann + "    val " + prop + ": " + formatModelType(f.schema, lang, makeAllNullable) + defVal + (i < fields.length - 1 ? "," : "");
      }).join("\n") + "\n)";
    }
    if (lang === "swift") {
      var sLines = fields.map(function (f) {
        return "    let " + toCamel(f.key) + ": " + formatModelType(f.schema, lang, makeAllNullable);
      });
      var coding = "";
      if (fields.some(function (f) { return toCamel(f.key) !== f.key; })) {
        coding = "\n\n    enum CodingKeys: String, CodingKey {\n" + fields.map(function (f) {
          var prop = toCamel(f.key);
          return prop === f.key ? "        case " + prop : '        case ' + prop + ' = "' + f.key + '"';
        }).join("\n") + "\n    }";
      }
      return "struct " + def.name + ": Codable {\n" + sLines.join("\n") + coding + "\n}";
    }
    if (lang === "dart") {
      var dFields = fields.map(function (f) {
        return "  final " + formatModelType(f.schema, lang, makeAllNullable) + " " + toCamel(f.key) + ";";
      });
      var dParams = fields.map(function (f) {
        var req = (f.schema.nullable || makeAllNullable) ? "" : "required ";
        return "    " + req + "this." + toCamel(f.key) + ",";
      });
      var fromJson = fields.map(function (f) {
        var prop = toCamel(f.key);
        var expr = "json['" + f.key + "']";
        if (f.schema.kind === "object") {
          expr = (f.schema.nullable || makeAllNullable)
            ? expr + " != null ? " + f.schema.name + ".fromJson(" + expr + ") : null"
            : f.schema.name + ".fromJson(" + expr + ")";
        } else if (f.schema.kind === "array" && f.schema.elem.kind === "object") {
          expr = "(" + expr + " as List? ?? []).map((e) => " + f.schema.elem.name + ".fromJson(e)).toList()";
        }
        return "      " + prop + ": " + expr + ",";
      });
      return "class " + def.name + " {\n" + dFields.join("\n") + "\n\n  const " + def.name + "({\n" + dParams.join("\n") + "\n  });\n\n  factory " + def.name + ".fromJson(Map<String, dynamic> json) => " + def.name + "(\n" + fromJson.join("\n") + "\n  );\n}";
    }
    if (lang === "go") {
      return "type " + def.name + " struct {\n" + fields.map(function (f) {
        var prop = sanitizeIdent(f.key, "Field");
        var omit = (f.schema.nullable || makeAllNullable) ? ",omitempty" : "";
        return "\t" + prop + " " + formatModelType(f.schema, lang, makeAllNullable) + ' `json:"' + f.key + omit + '"`';
      }).join("\n") + "\n}";
    }
    if (lang === "python") {
      var pLines = fields.map(function (f) {
        var defVal = (f.schema.nullable || makeAllNullable) ? " = None" : "";
        return "    " + toSnake(f.key) + ": " + formatModelType(f.schema, lang, makeAllNullable) + defVal;
      });
      if (!pLines.length) pLines.push("    pass");
      return "@dataclass\nclass " + def.name + ":\n" + pLines.join("\n");
    }
    return "";
  }

  function generateModels(jsonText, options) {
    var opts = options || {};
    var lang = opts.language || "typescript";
    var rootName = sanitizeIdent(opts.rootName || "Root", "Root");
    var makeAllNullable = Boolean(opts.nullable);
    var data = JSON.parse(jsonText);
    var definitions = [];
    var seenNames = {};
    var rootSchema = inferSchema(data, rootName, definitions, seenNames);
    var blocks = [];
    if (lang === "python") blocks.push("from dataclasses import dataclass\nfrom typing import Any, Optional");
    if (rootSchema.kind !== "object") {
      var aliasType = formatModelType(rootSchema, lang, makeAllNullable);
      if (lang === "typescript") blocks.push("export type " + rootName + " = " + aliasType + ";");
      else if (lang === "go") blocks.push("type " + rootName + " = " + aliasType);
      else if (lang === "kotlin" || lang === "swift") blocks.push("typealias " + rootName + " = " + aliasType);
      else if (lang === "python") blocks.push(rootName + " = " + aliasType);
      else if (lang === "dart") blocks.push("typedef " + rootName + " = " + aliasType + ";");
    }
    definitions.slice().reverse().forEach(function (def) {
      blocks.push(renderModelObject(def, lang, makeAllNullable));
    });
    return blocks.join("\n\n");
  }

  var codegenLang = "typescript";
  function runCodegen() {
    var input = document.getElementById("j2c-input");
    var output = document.getElementById("j2c-output");
    var rootInput = document.getElementById("j2c-root");
    var nullableInput = document.getElementById("j2c-nullable");
    var msg = document.getElementById("j2c-msg");
    if (!input || !output) return;
    var raw = input.value.trim();
    if (!raw) { output.value = ""; msg.textContent = ""; return; }
    try {
      output.value = generateModels(raw, {
        language: codegenLang,
        rootName: (rootInput && rootInput.value.trim()) || "Root",
        nullable: Boolean(nullableInput && nullableInput.checked)
      });
      msg.className = "jt-msg jt-msg-ok";
      msg.textContent = "✓ " + t("jsonToCode.done");
    } catch (e) {
      output.value = "";
      msg.className = "jt-msg jt-msg-error";
      msg.textContent = "✗ " + (e.message || t("jsonToCode.invalidJson"));
    }
  }

  function initCodegenPane(parent) {
    codegenLang = "typescript";
    var input = parent.querySelector("#j2c-input");
    var output = parent.querySelector("#j2c-output");
    parent.querySelectorAll("#j2c-langs .b64-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        codegenLang = this.dataset.lang;
        parent.querySelectorAll("#j2c-langs .b64-tab").forEach(function (b) { b.classList.toggle("active", b === btn); });
        runCodegen();
      });
    });
    parent.querySelector("#j2c-generate").addEventListener("click", runCodegen);
    parent.querySelector("#j2c-example").addEventListener("click", function () {
      input.value = CODEGEN_EXAMPLE;
      input.dataset.seeded = "0";
      runCodegen();
    });
    parent.querySelector("#j2c-copy").addEventListener("click", function () {
      if (output.value) copyText(output.value, "jsonToCode.copied");
    });
    input.addEventListener("input", function () { input.dataset.seeded = "0"; runCodegen(); });
    parent.querySelector("#j2c-root").addEventListener("input", runCodegen);
    parent.querySelector("#j2c-nullable").addEventListener("change", runCodegen);
    input.value = CODEGEN_EXAMPLE;
    input.dataset.seeded = "1";
    runCodegen();
  }

  return { init: init, generateModels: generateModels };
})();
