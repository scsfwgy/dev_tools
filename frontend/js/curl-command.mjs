// Parse one literal POSIX curl command. Nothing in the command is executed.
const escapes = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "\\": "\\", "'": "'", '"': '"' };
const aliases = { "-X": "--request", "-H": "--header", "-d": "--data", "-I": "--head", "-G": "--get", "-L": "--location" };
const valueFlags = new Set(["--request", "--header", "--url", "--data", "--data-raw", "--data-binary", "--data-ascii", "--json"]);
const displayFlags = new Set(["--compressed", "--silent", "--show-error", "--verbose", "--include", "-s", "-S", "-sS", "-v", "-i", "--globoff", "-g"]);

function fail(code) { throw new Error(code); }

function shellWords(source) {
  const words = [];
  let word = "", quote = "", started = false;
  const finish = () => {
    if (started) words.push(word);
    word = "";
    started = false;
  };

  for (let index = 0; index < source.length; index++) {
    const character = source[index];
    const next = source[index + 1];
    if (quote === "'" || quote === "ansi") {
      if (character === "'") quote = "";
      else if (quote === "ansi" && character === "\\") {
        const value = escapes[next];
        if (value === undefined) fail("syntax");
        word += value;
        index++;
      } else word += character;
      continue;
    }
    if (character === "\\") {
      if (next === "\n" || (next === "\r" && source[index + 2] === "\n")) {
        index += next === "\r" ? 2 : 1;
        continue;
      }
      if (next === undefined) fail("syntax");
      started = true;
      if (!quote || '\\"$`'.includes(next)) { word += next; index++; }
      else word += character;
      continue;
    }
    if (quote === '"') {
      if (character === '"') quote = "";
      else if (character === "$" || character === "`") fail("syntax");
      else word += character;
    } else if (character === "$" && next === "'") {
      started = true;
      quote = "ansi";
      index++;
    } else if (character === "'" || character === '"') {
      started = true;
      quote = character;
    } else if (/\s/.test(character)) {
      finish();
      if ((character === "\n" || character === "\r") && source.slice(index + 1).trim()) fail("syntax");
    } else {
      if ("$`|&;<>~*()".includes(character) || (character === "#" && !started)) fail("syntax");
      started = true;
      word += character;
    }
  }
  if (quote || source.includes("\0")) fail("syntax");
  finish();
  return words;
}

export function parseCurlCommand(source) {
  const words = shellWords(source.trim());
  const command = words.shift();
  if (command !== "curl" && command !== "curl.exe") fail("command");
  const headers = [];
  const data = [];
  let url, method, body = null, follow = false, head = false, get = false, json = false, globoff = false;

  function setUrl(value) {
    if (url !== undefined) fail("url");
    try { if (!/^https?:$/.test(new URL(value).protocol)) fail("url"); }
    catch (_) { fail("url"); }
    if (!/^https?:\/\//i.test(value) || /\s/.test(value)) fail("url");
    url = value;
  }
  function hasHeader(name) { return headers.some(([key]) => key.toLowerCase() === name); }
  for (let index = 0; index < words.length; index++) {
    const word = words[index];
    if (!word.startsWith("-")) { setUrl(word); continue; }
    const inline = word.match(/^(--[^=]+)=(.*)$/s) || word.match(/^(-[XHd])(.+)$/s);
    const flag = inline ? inline[1] : word;
    const option = aliases[flag] || flag;
    if (displayFlags.has(option) && !inline) {
      if (option === "-g" || option === "--globoff") globoff = true;
      continue;
    }
    if (option === "--location" && !inline) { follow = true; continue; }
    if (option === "--head" && !inline) { head = true; continue; }
    if (option === "--get" && !inline) { get = true; continue; }
    if (!valueFlags.has(option)) fail("option");
    const value = inline ? inline[2] : words[++index];
    if (value === undefined) fail("option");
    if (option === "--request") {
      if (!/^[A-Za-z][A-Za-z0-9!#$%&'*+.^_\x60|~-]*$/.test(value)) fail("method");
      method = value;
    } else if (option === "--url") {
      setUrl(value);
    } else if (option === "--header") {
      if (value.startsWith("@")) fail("file");
      const header = value.match(/^([!#$%&'*+.^_\x60|~\w-]+):[ \t]*([^\r\n]+)$/);
      if (!header || !header[2].trim() || hasHeader(header[1].toLowerCase())) fail("header");
      headers.push([header[1], header[2]]);
    } else {
      if (option !== "--data-raw" && value.startsWith("@")) fail("file");
      if (data.length && (json || option === "--json") && json !== (option === "--json")) fail("option");
      json = option === "--json";
      data.push(value);
    }
  }
  if (!url) fail("url");
  if (!globoff && /[\[\]{}]/.test(url.replace(/^https?:\/\/[^/?#]+/i, ""))) fail("option");
  if (head && data.length && !get) fail("bodyMethod");
  if (data.length) {
    body = data.join(json ? "" : "&");
    if (get) {
      const hash = url.indexOf("#");
      const base = hash < 0 ? url : url.slice(0, hash);
      const separator = /[?&]$/.test(base) ? "" : base.includes("?") ? "&" : "?";
      if (body) url = base + separator + body + (hash < 0 ? "" : url.slice(hash));
      body = null;
    } else if (!hasHeader("content-type")) {
      headers.push(["Content-Type", json ? "application/json" : "application/x-www-form-urlencoded"]);
    }
    if (json && !hasHeader("accept")) headers.push(["Accept", "application/json"]);
  }
  return { url, method: method || (head ? "HEAD" : body !== null ? "POST" : "GET"), headers, body, follow };
}

export function renderCurlCode(request, language) {
  const { url, method, headers, body, follow } = request;
  const hasBody = body !== null;
  const quote = value => JSON.stringify(value).replace(/\\.|\$/g, token => {
    if (token === "$" && language === "kotlin") return "\\$";
    if (token === "\\f" && language === "kotlin") return "\\u000c";
    return token;
  });
  const headerMap = headers.map(([name, value]) => `    ${quote(name)}: ${quote(value)}`).join(",\n");

  if (language === "python") {
    return `import requests\n\nurl = ${quote(url)}\n`
      + (headers.length ? `headers = {\n${headerMap}\n}\n` : "")
      + (hasBody ? `data = ${quote(body)}.encode("utf-8")\n` : "")
      + `\nresponse = requests.request(${quote(method)}, url`
      + (headers.length ? ", headers=headers" : "") + (hasBody ? ", data=data" : "")
      + `, allow_redirects=${follow ? "True" : "False"})\nprint(response.text)`;
  }
  if (language === "js") {
    if (hasBody && /^(GET|HEAD)$/i.test(method)) fail("bodyMethod");
    const entries = headers.map(([name, value]) => `    [${quote(name)}, ${quote(value)}]`).join(",\n");
    return `const url = ${quote(url)};\n\nconst options = {\n  method: ${quote(method)},\n  redirect: ${quote(follow ? "follow" : "manual")},\n`
      + (headers.length ? `  headers: [\n${entries}\n  ],\n` : "")
      + (hasBody ? `  body: ${quote(body)},\n` : "")
      + "};\n\nconst response = await fetch(url, options);\nconsole.log(await response.text());";
  }
  if (language === "go") {
    const reader = hasBody ? `strings.NewReader(${quote(body)})` : "nil";
    const lines = headers.map(([name, value]) => name.toLowerCase() === "host"
      ? `\treq.Host = ${quote(value)}\n` : `\treq.Header.Set(${quote(name)}, ${quote(value)})\n`).join("");
    const client = follow ? "http.DefaultClient" : "&http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}";
    return 'package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"log"\n\t"net/http"\n'
      + (hasBody ? '\t"strings"\n' : "") + ")\n\nfunc main() {\n"
      + `\treq, err := http.NewRequest(${quote(method)}, ${quote(url)}, ${reader})\n\tif err != nil { log.Fatal(err) }\n${lines}`
      + `\tclient := ${client}\n\tresp, err := client.Do(req)\n\tif err != nil { log.Fatal(err) }\n\tdefer resp.Body.Close()\n`
      + `\tbody, err := io.ReadAll(resp.Body)\n\tif err != nil { log.Fatal(err) }\n\tfmt.Print(string(body))\n}`;
  }
  if (language !== "java" && language !== "kotlin") fail("language");
  if (hasBody && /^(GET|HEAD)$/i.test(method)) fail("bodyMethod");
  const kotlin = language === "kotlin";
  const end = kotlin ? "" : ";";
  const content = quote(body ?? "");
  const bodyValue = hasBody || /^(POST|PUT|PATCH|PROPPATCH|REPORT)$/i.test(method)
    ? (kotlin ? `${content}.toRequestBody()` : `RequestBody.create(null, ${content})`) : "null";
  return `import okhttp3.*${end}\n` + (kotlin ? 'import okhttp3.RequestBody.Companion.toRequestBody\n' : '') + '\n'
    + `${kotlin ? "val client = OkHttpClient.Builder()" : "OkHttpClient client = new OkHttpClient.Builder()"}\n    .followRedirects(${follow})\n    .followSslRedirects(${follow})\n    .build()${end}\n\n`
    + `${kotlin ? "val request = Request.Builder()" : "Request request = new Request.Builder()"}\n    .url(${quote(url)})\n    .method(${quote(method)}, ${bodyValue})\n`
    + headers.map(([name, value]) => `    .addHeader(${quote(name)}, ${quote(value)})\n`).join("")
    + `    .build()${end}\n\n`
    + (kotlin ? 'client.newCall(request).execute().use { response ->\n    println(response.body?.string().orEmpty())\n}'
      : 'try (Response response = client.newCall(request).execute()) {\n    if (response.body() != null) System.out.println(response.body().string());\n}');
}
