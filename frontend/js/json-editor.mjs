import { applyEdits, createScanner, format, SyntaxKind, visit } from "./vendor/developer-tools/jsonc-parser-3.3.1.mjs";

export function formatJsonText(source, pretty) {
  // Use native syntax errors, but keep the original tokens instead of serializing JS values.
  JSON.parse(source);
  const text = source.trim();
  if (pretty) return applyEdits(text, format(text, undefined, { insertSpaces: true, tabSize: 2, eol: "\n" }));

  const scanner = createScanner(text, true);
  const tokens = [];
  while (scanner.scan() !== SyntaxKind.EOF) {
    const offset = scanner.getTokenOffset();
    tokens.push(text.slice(offset, offset + scanner.getTokenLength()));
  }
  return tokens.join("");
}

export function indexJsonFields(text) {
  const fields = [];
  visit(text, {
    onObjectProperty(name, _offset, _length, line, _column, path) {
      const segments = [...path(), name];
      const jsonPath = segments.reduce((result, segment) => {
        if (typeof segment === "number") return result + `[${segment}]`;
        return result + (/^[A-Za-z_$][\w$]*$/.test(segment) ? "." + segment : `[${JSON.stringify(segment)}]`);
      }, "$");
      fields.push({ name: name.toLowerCase(), line, path: jsonPath });
    }
  });
  return fields;
}
