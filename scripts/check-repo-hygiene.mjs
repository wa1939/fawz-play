import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const TEXT_EXTENSIONS = new Set([
  "", ".css", ".csv", ".env", ".html", ".js", ".json", ".jsx", ".md", ".mjs",
  ".sql", ".toml", ".ts", ".tsx", ".txt", ".yaml", ".yml",
]);

const PLACEHOLDER_PATTERN = /(?:your[-_ ]|placeholder|example|changeme|replace[-_ ]me|<[^>]+>)/i;
const ENV_LOOKUP_PATTERN = /(?:import\.meta\.env|process\.env|Deno\.env\.get)/;
const CREDENTIAL_NAME_PATTERN = /(?:api[_-]?key|private[_-]?key|service[_-]?role[_-]?key|secret|token|password|publishable[_-]?key)$/i;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

function consumeSingleQuotedLiteral(text, quoteIndex, escapeBackslashes) {
  let index = quoteIndex + 1;
  while (index < text.length) {
    if (escapeBackslashes && text[index] === "\\") {
      index += 2;
    } else if (text[index] === "'" && text[index + 1] === "'") {
      index += 2;
    } else if (text[index] === "'") {
      return index + 1;
    } else {
      index += 1;
    }
  }
  return text.length;
}

function sqlTokens(text) {
  const tokens = [];
  let index = 0;

  while (index < text.length) {
    const char = text[index];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    if (text.startsWith("--", index)) {
      const newline = text.indexOf("\n", index + 2);
      index = newline === -1 ? text.length : newline + 1;
      continue;
    }

    if (text.startsWith("/*", index)) {
      let depth = 1;
      index += 2;
      while (index < text.length && depth > 0) {
        if (text.startsWith("/*", index)) {
          depth += 1;
          index += 2;
        } else if (text.startsWith("*/", index)) {
          depth -= 1;
          index += 2;
        } else {
          index += 1;
        }
      }
      continue;
    }

    const dollarDelimiter = char === "$"
      ? text.slice(index).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/)?.[0]
      : undefined;
    if (dollarDelimiter) {
      const bodyStart = index + dollarDelimiter.length;
      const closingIndex = text.indexOf(dollarDelimiter, bodyStart);
      index = closingIndex === -1 ? text.length : closingIndex + dollarDelimiter.length;
      tokens.push({
        kind: "literal",
        dollarBody: closingIndex === -1 ? undefined : text.slice(bodyStart, closingIndex),
      });
      continue;
    }

    let prefixedQuoteLength = 0;
    if ((char === "e" || char === "E") && text[index + 1] === "'") {
      prefixedQuoteLength = 1;
    } else if ((char === "u" || char === "U")
        && text[index + 1] === "&"
        && text[index + 2] === "'") {
      prefixedQuoteLength = 2;
    }
    if (char === "'" || prefixedQuoteLength > 0) {
      const quoteIndex = index + prefixedQuoteLength;
      index = consumeSingleQuotedLiteral(text, quoteIndex, prefixedQuoteLength > 0);
      tokens.push({ kind: "literal" });
      continue;
    }

    if (char === '"') {
      let identifier = "";
      index += 1;
      while (index < text.length) {
        if (text[index] === '"' && text[index + 1] === '"') {
          identifier += '"';
          index += 2;
        } else if (text[index] === '"') {
          index += 1;
          break;
        } else {
          identifier += text[index];
          index += 1;
        }
      }
      tokens.push({ kind: "word", value: identifier.toLowerCase() });
      continue;
    }

    if (/[A-Za-z_]/.test(char)) {
      const start = index;
      index += 1;
      while (index < text.length && /[A-Za-z0-9_$]/.test(text[index])) index += 1;
      tokens.push({ kind: "word", value: text.slice(start, index).toLowerCase() });
      continue;
    }

    tokens.push({ kind: "symbol", value: char });
    index += 1;
  }

  return tokens;
}

function isWord(token, value) {
  return token?.kind === "word" && token.value === value;
}

function startsWithGroupedLiteral(tokens, start) {
  let cursor = start;
  while (tokens[cursor]?.value === "(") cursor += 1;
  return tokens[cursor]?.kind === "literal";
}

function tokensContainLiteralPasswordMutation(tokens) {
  for (let index = 0; index < tokens.length; index += 1) {
    if (isWord(tokens[index], "crypt")
        && tokens[index + 1]?.value === "("
        && startsWithGroupedLiteral(tokens, index + 2)) {
      return true;
    }

    if (!isWord(tokens[index], "update")) continue;
    let cursor = index + 1;
    if (isWord(tokens[cursor], "only")) cursor += 1;
    if (!isWord(tokens[cursor], "auth")
        || tokens[cursor + 1]?.value !== "."
        || !isWord(tokens[cursor + 2], "users")) {
      continue;
    }

    cursor += 3;
    while (cursor < tokens.length
      && tokens[cursor]?.value !== ";"
      && !isWord(tokens[cursor], "set")) cursor += 1;
    if (!isWord(tokens[cursor], "set")) continue;

    cursor += 1;
    while (cursor < tokens.length && tokens[cursor]?.value !== ";") {
      if (isWord(tokens[cursor], "where") || isWord(tokens[cursor], "returning")) break;
      if (isWord(tokens[cursor], "encrypted_password")
          && tokens[cursor + 1]?.value === "="
          && startsWithGroupedLiteral(tokens, cursor + 2)) {
        return true;
      }
      cursor += 1;
    }
  }

  return false;
}

function containsLiteralPasswordMutation(text) {
  const pendingBodies = [text];
  const inspectedBodies = new Set();

  while (pendingBodies.length > 0) {
    const body = pendingBodies.pop();
    if (inspectedBodies.has(body)) continue;
    inspectedBodies.add(body);

    const tokens = sqlTokens(body);
    if (tokensContainLiteralPasswordMutation(tokens)) return true;

    for (const token of tokens) {
      if (typeof token.dollarBody === "string"
          && token.dollarBody.length > 0
          && token.dollarBody.length < body.length
          && !inspectedBodies.has(token.dollarBody)) {
        pendingBodies.push(token.dollarBody);
      }
    }
  }

  return false;
}

function isTestFixture(file) {
  const normalized = file.replaceAll("\\", "/");
  return /(?:^|\/)(?:test|tests|__tests__)(?:\/|$)/.test(normalized)
    || /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(normalized);
}

function isCredentialConfigFile(file) {
  const normalized = file.replaceAll("\\", "/").toLowerCase();
  return /(?:^|\/)\.env(?:\.[^/]+)?$/.test(normalized)
    || /\.(?:toml|ya?ml)$/.test(normalized);
}

export function scanText(file, text) {
  const findings = new Set();
  const normalizedFile = file.replaceAll("\\", "/");
  const isReservedSyntheticFixture = normalizedFile === "tests/fixtures/synthetic-athletes.json";
  const testCandidate = isTestFixture(normalizedFile);
  const extension = path.extname(normalizedFile).toLowerCase();
  const athleteDataCandidate = testCandidate || [".csv", ".json", ".sql"].includes(extension);
  const fixtureCandidate = /(?:^|\/)(?:fixtures?)(?:\/|$)/i.test(normalizedFile);
  const sqlMigration = /^supabase\/migrations\/.*\.sql$/i.test(normalizedFile);

  if (!testCandidate
      && /\/(?:\.env)(?:\.[^/]+)?$|^(?:\.env)(?:\.[^/]+)?$/.test(normalizedFile)
      && !normalizedFile.endsWith(".env.example")) {
    findings.add("committed-environment-file");
  }

  if (!testCandidate && /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text)) {
    findings.add("private-key-header");
  }

  if (!testCandidate && JWT_PATTERN.test(text)) {
    findings.add("jwt-shaped-value");
  }
  JWT_PATTERN.lastIndex = 0;

  if (!testCandidate && extension === ".sql"
      && containsLiteralPasswordMutation(text)) {
    findings.add("literal-auth-password-mutation");
  }

  for (const line of text.split(/\r?\n/)) {
    const assignment = line.match(/^\s*(?:export\s+)?(?:const\s+|let\s+|var\s+)?["']?([A-Za-z_][A-Za-z0-9_-]*)["']?\s*([:=])\s*(.+?)\s*[,;]?\s*$/);
    if (!testCandidate && assignment && CREDENTIAL_NAME_PATTERN.test(assignment[1])) {
      const rawValue = assignment[3].trim();
      const value = rawValue.replace(/^['"`]|['"`]$/g, "").trim();
      const isLiteralAssignment = isCredentialConfigFile(file) || /^['"`]/.test(rawValue);
      const isSafe = !value
        || PLACEHOLDER_PATTERN.test(value)
        || ENV_LOOKUP_PATTERN.test(value)
        || /^(?:true|false|null|undefined|\d+)$/i.test(value);
      if (isLiteralAssignment && !isSafe) findings.add("credential-assignment");
    }

    if (!testCandidate && /console\.(?:log|debug|info)\s*\([^\n]*(?:qr|token|secret)/i.test(line)) {
      findings.add("raw-qr-token-output");
    }
  }

  if (!testCandidate
      && /(?:create[_-]?demo[_-]?user|seed[_-]?demo|demo@example\.com|is[_-]?demo\s*[:=]\s*true)/i.test(text)) {
    findings.add("demo-production-pattern");
  }

  if (!isReservedSyntheticFixture && athleteDataCandidate) {
    const hasLikelyDelimitedExportHeader = extension !== ".sql"
      && text.split(/\r?\n/).some((line) => {
      const normalizedLine = line.toLowerCase();
      return ["athlete_number", "email", "gender"].every((column) => normalizedLine.includes(column))
        && (normalizedLine.includes("full_name_en") || normalizedLine.includes("full_name_ar"));
      });
    const repeatedJsonExportColumns = ["athlete_number", "email", "gender"].every((column) =>
      (text.match(new RegExp(`["']${column}["']\\s*:`, "gi")) ?? []).length >= 2)
      && ((text.match(/["']full_name_en["']\s*:/gi) ?? []).length >= 2
        || (text.match(/["']full_name_ar["']\s*:/gi) ?? []).length >= 2);
    if (hasLikelyDelimitedExportHeader || repeatedJsonExportColumns) {
      findings.add("athlete-export-columns");
    }

    if (/insert\s+into\s+(?:public\.)?invited_guests[\s\S]*\bvalues\b/i.test(text)
        && (text.match(/\)\s*,\s*\(/g) ?? []).length >= 10) {
      findings.add("large-athlete-values");
    }
    // Any e-mail address in a migration, CSV export or fixture must use a reserved
    // placeholder domain (RFC 2606 / RFC 6761) so real people never enter the tree.
    if (sqlMigration || extension === ".csv" || fixtureCandidate) {
      for (const match of text.matchAll(/[A-Za-z0-9][A-Za-z0-9._%+-]{2,}@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g)) {
        if (!/(?:^|\.)(?:example(?:\.(?:com|org|net|invalid))?|test|invalid|localhost)$/i.test(match[1])) {
          findings.add("non-placeholder-address");
          break;
        }
      }
    }
  }

  return [...findings].sort().map((ruleId) => ({ file, ruleId }));
}

export function oversizedTextFinding(file, size) {
  const extension = path.extname(file).toLowerCase();
  if (size <= 2_000_000 || !TEXT_EXTENSIONS.has(extension)) return undefined;
  return { file, ruleId: "oversized-text-file" };
}

export function formatFindings(findings) {
  if (findings.length === 0) return "OK";

  const byFile = new Map();
  for (const { file, ruleId } of findings) {
    const rules = byFile.get(file) ?? new Set();
    rules.add(ruleId);
    byFile.set(file, rules);
  }

  const lines = [...byFile.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([file, rules]) => `${file}: ${[...rules].sort().join(",")}`);
  return [`HYGIENE_FAIL count=${findings.length}`, ...lines].join("\n");
}

function gitLines(args) {
  const output = execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
}

function filesToScan(diffOnly) {
  if (!diffOnly) return gitLines(["ls-files"]);

  return [...new Set([
    ...gitLines(["diff", "--name-only", "--diff-filter=ACMR", "HEAD"]),
    ...gitLines(["diff", "--cached", "--name-only", "--diff-filter=ACMR", "HEAD"]),
    ...gitLines(["ls-files", "--others", "--exclude-standard"]),
  ])];
}

function scanRepository(diffOnly) {
  const findings = [];
  for (const file of filesToScan(diffOnly)) {
    if (file.replaceAll("\\", "/").startsWith(".agents/skills/")) continue;
    const extension = path.extname(file).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension)) continue;

    try {
      const oversized = oversizedTextFinding(file, statSync(file).size);
      if (oversized) {
        findings.push(oversized);
        continue;
      }
      findings.push(...scanText(file, readFileSync(file, "utf8")));
    } catch {
      // Deleted or transient files have no current contents to inspect.
    }
  }
  return findings;
}

function main() {
  const findings = scanRepository(process.argv.includes("--diff"));
  console.log(formatFindings(findings));
  process.exitCode = findings.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
