#!/usr/bin/env node
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const SRC = join(process.argv[2] ?? "frontend/src");
const files = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (extname(p) === ".ts" || extname(p) === ".tsx" || extname(p) === ".css") files.push(p);
  }
}
walk(SRC);

// True if the *entire* line is a comment (after optional leading whitespace).
function isFullLineComment(line, trimmed) {
  if (!trimmed) return false;
  if (trimmed.startsWith("//")) return true;
  if (trimmed.startsWith("/*") && trimmed.endsWith("*/") && trimmed.length >= 4) return true;
  return false;
}

// True if the line has code before a trailing // comment.
// We only remove the trailing // part when it is clearly outside a string on that line.
function stripTrailing(line, trimmed) {
  const idx = trimmed.indexOf("//");
  if (idx === -1) return line;
  // Do not touch if there is an unterminated quote before the // (rough heuristic).
  const before = trimmed.slice(0, idx);
  if (before.split(/\\/).length % 2 !== 0) return line;
  const quoteBalance = (
    (before.split("'").length - 1) % 2 +
    (before.split('"').length - 1) % 2 +
    (before.split("`").length - 1) % 2
  );
  if (quoteBalance !== 0) return line;
  const code = line.slice(0, line.indexOf("//"));
  return code.replace(/\s+$/, "");
}

let changed = 0;
for (const f of files) {
  const raw = readFileSync(f, "utf8");
  const out = [];
  for (const line of raw.split(/(\r?\n)/)) {
    if (line === "\n" || line === "\r\n" || line === "\r") {
      out.push(line);
      continue;
    }
    const trimmed = line.trimEnd();
    if (isFullLineComment(line, trimmed)) {
      out.push("");
      continue;
    }
    const stripped = stripTrailing(line, trimmed);
    out.push(stripped);
  }
  const cleaned = out.join("");
  if (cleaned !== raw) {
    writeFileSync(f, cleaned, "utf8");
    changed++;
  }
}
console.log("stripped comments in " + changed + " file(s)");
