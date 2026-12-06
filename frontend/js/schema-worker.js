// User-defined schema compilation is isolated from the page and can be terminated.
self.onmessage = async function (event) {
  let schema, data;
  try { schema = JSON.parse(event.data.schema); }
  catch (_) { self.postMessage({ status: "schemaSyntax" }); return; }
  try { data = JSON.parse(event.data.data); }
  catch (_) { self.postMessage({ status: "dataSyntax" }); return; }

  const dialect = schema && schema.$schema;
  const draft07 = /^https?:\/\/json-schema\.org\/draft-07\/schema#?$/;
  const draft2020 = /^https?:\/\/json-schema\.org\/draft\/2020-12\/schema#?$/;
  if (dialect !== undefined && dialect !== null && (typeof dialect !== "string" || (!draft07.test(dialect) && !draft2020.test(dialect)))) {
    self.postMessage({ status: "unsupportedDraft" });
    return;
  }
  const modern = typeof dialect === "string" && draft2020.test(dialect);
  if (typeof dialect === "string") schema.$schema = modern ? "https://json-schema.org/draft/2020-12/schema" : "http://json-schema.org/draft-07/schema#";

  let dependencies;
  try { dependencies = await import("./vendor/developer-tools/schema.mjs" + self.location.search); }
  catch (_) { self.postMessage({ status: "loadFailed" }); return; }

  try {
    const Validator = modern ? dependencies.Ajv2020 : dependencies.Ajv;
    const validator = new Validator({ allErrors: true, ownProperties: true, strictTypes: false, strictTuples: false, logger: false });
    dependencies.addFormats(validator);
    // Synchronous compilation resolves only in-document and bundled references.
    const validate = validator.compile(schema);
    if (validate.$async) { self.postMessage({ status: "invalidSchema" }); return; }
    const valid = validate(data);
    const errors = validate.errors || [];
    const details = errors.slice(0, 30).map(error => ({ path: error.instancePath, rule: error.keyword, params: error.params }));
    self.postMessage({ status: valid ? "valid" : "invalidData", errors: details, count: errors.length });
  } catch (_) {
    self.postMessage({ status: "invalidSchema" });
  }
};
