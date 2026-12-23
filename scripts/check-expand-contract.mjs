import { execFileSync } from "node:child_process";

const ADD_COLUMN_RE =
  /ALTER\s+TABLE\s+(?:"?public"?\.)?"?(\w+)"?\s+ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?/gi;

const CODE_FILE_RE = /\.(?:[cm]?[jt]sx?)$/;
const IGNORED_PATH_RE =
  /^(?:packages\/db\/migrations\/|packages\/db\/src\/schema\/|docs\/)|(?:\.test\.|\.spec\.)/;

function toCamelCase(name) {
  return name.replace(/_([a-z0-9])/g, (_, ch) => ch.toUpperCase());
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseDiffFiles(diffText) {
  const files = [];
  let current = null;
  let lineNo = 0;

  for (const raw of diffText.split("\n")) {
    const header = raw.match(/^diff --git a\/.+ b\/(.+)$/);
    if (header) {
      current = { path: header[1], addedLines: [] };
      files.push(current);
      lineNo = 0;
      continue;
    }
    if (!current) continue;

    const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      lineNo = Number(hunk[1]);
      continue;
    }
    if (raw.startsWith("+++") || raw.startsWith("---")) continue;

    if (raw.startsWith("+")) {
      current.addedLines.push({ line: lineNo, text: raw.slice(1) });
      lineNo += 1;
    } else if (!raw.startsWith("-")) {
      lineNo += 1;
    }
  }

  return files;
}

/** Extract columns added via `ALTER TABLE ... ADD COLUMN` in migration SQL diffs. */
export function parseAddedColumns(diffText) {
  const seen = new Set();
  const columns = [];

  for (const file of parseDiffFiles(diffText)) {
    if (!file.path.startsWith("packages/db/migrations/") || !file.path.endsWith(".sql")) continue;

    for (const { text } of file.addedLines) {
      ADD_COLUMN_RE.lastIndex = 0;
      for (const match of text.matchAll(ADD_COLUMN_RE)) {
        const table = match[1];
        const column = match[2];
        const key = `${table}.${column}`;
        if (seen.has(key)) continue;
        seen.add(key);
        columns.push({
          file: file.path,
          table,
          column,
          camelColumn: toCamelCase(column),
        });
      }
    }
  }

  return columns;
}

/**
 * Return violations where a diff adds a column in a migration and non-schema code
 * in the same diff references that column.
 */
export function findExpandContractViolations(diffText) {
  const addedColumns = parseAddedColumns(diffText);
  if (addedColumns.length === 0) return [];

  const matchers = addedColumns.map((entry) => {
    const names = [...new Set([entry.column, entry.camelColumn])].map(escapeRegExp);
    const pattern = new RegExp(
      `(?:\\.|["'\`])${names.length > 1 ? `(?:${names.join("|")})` : names[0]}\\b`,
    );
    return { entry, pattern };
  });

  const violations = [];
  for (const file of parseDiffFiles(diffText)) {
    if (!CODE_FILE_RE.test(file.path) || IGNORED_PATH_RE.test(file.path)) continue;

    for (const { line, text } of file.addedLines) {
      const trimmed = text.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*")) continue;

      for (const { entry, pattern } of matchers) {
        if (pattern.test(text)) {
          violations.push({
            file: file.path,
            line,
            table: entry.table,
            column: entry.column,
            migration: entry.file,
          });
        }
      }
    }
  }

  return violations;
}

function resolveBaseRef() {
  if (process.env.EXPAND_CONTRACT_BASE) return process.env.EXPAND_CONTRACT_BASE;
  for (const candidate of ["origin/main", "main"]) {
    try {
      execFileSync("git", ["rev-parse", "--verify", "--quiet", candidate], { stdio: "ignore" });
      return candidate;
    } catch {
      continue;
    }
  }
  return null;
}

function main() {
  const base = resolveBaseRef();
  if (!base) return;

  const diffText = execFileSync("git", ["diff", "--unified=0", `${base}...HEAD`], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });

  const violations = findExpandContractViolations(diffText);
  if (violations.length > 0) {
    console.error(
      violations
        .map(
          (v) =>
            `${v.file}:${v.line}: references "${v.table}.${v.column}" added in ${v.migration} in the same PR (expand, then contract: land the migration first, read the column in a follow-up PR)`,
        )
        .join("\n"),
    );
    process.exit(1);
  }
}

if (import.meta.main) main();
