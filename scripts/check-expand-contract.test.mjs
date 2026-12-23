import assert from "node:assert/strict";
import { test } from "node:test";
import { findExpandContractViolations, parseAddedColumns } from "./check-expand-contract.mjs";

const PR_486_DIFF = `diff --git a/packages/db/migrations/0048_outstanding_stick.sql b/packages/db/migrations/0048_outstanding_stick.sql
new file mode 100644
--- /dev/null
+++ b/packages/db/migrations/0048_outstanding_stick.sql
@@ -0,0 +1,2 @@
+ALTER TABLE "mailboxes" ADD COLUMN "label" text;
+ALTER TABLE "mailboxes" ADD COLUMN "picture" text;
diff --git a/packages/db/src/schema/mail.ts b/packages/db/src/schema/mail.ts
--- a/packages/db/src/schema/mail.ts
+++ b/packages/db/src/schema/mail.ts
@@ -40,0 +41,2 @@
+  label: text("label"),
+  picture: text("picture"),
diff --git a/packages/db/src/mail/mailboxes.ts b/packages/db/src/mail/mailboxes.ts
--- a/packages/db/src/mail/mailboxes.ts
+++ b/packages/db/src/mail/mailboxes.ts
@@ -20,0 +21,2 @@
+  label: mailboxes.label,
+  picture: mailboxes.picture,
`;

const PR_489_DIFF = `diff --git a/packages/db/migrations/0048_outstanding_stick.sql b/packages/db/migrations/0048_outstanding_stick.sql
new file mode 100644
--- /dev/null
+++ b/packages/db/migrations/0048_outstanding_stick.sql
@@ -0,0 +1,2 @@
+ALTER TABLE "mailboxes" ADD COLUMN "label" text;
+ALTER TABLE "mailboxes" ADD COLUMN "picture" text;
diff --git a/packages/db/src/schema/mail.ts b/packages/db/src/schema/mail.ts
--- a/packages/db/src/schema/mail.ts
+++ b/packages/db/src/schema/mail.ts
@@ -40,0 +41,2 @@
+  label: text("label"),
+  picture: text("picture"),
`;

test("fails on a replay of #486 (adds migration columns and reads them in the same diff)", () => {
  const violations = findExpandContractViolations(PR_486_DIFF);
  assert.deepEqual(violations, [
    {
      file: "packages/db/src/mail/mailboxes.ts",
      line: 21,
      table: "mailboxes",
      column: "label",
      migration: "packages/db/migrations/0048_outstanding_stick.sql",
    },
    {
      file: "packages/db/src/mail/mailboxes.ts",
      line: 22,
      table: "mailboxes",
      column: "picture",
      migration: "packages/db/migrations/0048_outstanding_stick.sql",
    },
  ]);
});

test("passes on a replay of #489 (schema and migration only)", () => {
  assert.deepEqual(findExpandContractViolations(PR_489_DIFF), []);
});

test("detects camelCase references to snake_case migration columns", () => {
  const diff = `diff --git a/packages/db/migrations/0090_common_mentallo.sql b/packages/db/migrations/0090_common_mentallo.sql
new file mode 100644
--- /dev/null
+++ b/packages/db/migrations/0090_common_mentallo.sql
@@ -0,0 +1,1 @@
+ALTER TABLE "public"."storage_uploads" ADD COLUMN IF NOT EXISTS "page_attachment" boolean DEFAULT false NOT NULL;
diff --git a/apps/worker/src/uploads.ts b/apps/worker/src/uploads.ts
--- a/apps/worker/src/uploads.ts
+++ b/apps/worker/src/uploads.ts
@@ -12,0 +13,1 @@
+  const isPage = row.pageAttachment;
`;

  assert.deepEqual(parseAddedColumns(diff), [
    {
      file: "packages/db/migrations/0090_common_mentallo.sql",
      table: "storage_uploads",
      column: "page_attachment",
      camelColumn: "pageAttachment",
    },
  ]);
  const violations = findExpandContractViolations(diff);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].file, "apps/worker/src/uploads.ts");
  assert.equal(violations[0].line, 13);
});

test("passes when no migration columns are added", () => {
  const diff = `diff --git a/apps/worker/src/uploads.ts b/apps/worker/src/uploads.ts
--- a/apps/worker/src/uploads.ts
+++ b/apps/worker/src/uploads.ts
@@ -12,0 +13,1 @@
+  const isPage = row.pageAttachment;
`;
  assert.deepEqual(findExpandContractViolations(diff), []);
});
