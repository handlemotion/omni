import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type postgres from "postgres";
import { createDb } from "../src/client.ts";

const migrationsFolder = join(import.meta.dirname, "../migrations");
const TEMPLATE_LOCK = 7_215_330;

function templateName() {
  const hash = createHash("sha256");
  for (const entry of readdirSync(migrationsFolder, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => join(file.parentPath, file.name))
    .toSorted()) {
    hash.update(entry.slice(migrationsFolder.length)).update(readFileSync(entry));
  }
  return `omni_template_${hash.digest("hex").slice(0, 16)}`;
}

/**
 * Creates `name` as a copy of a database that already ran every migration, so a test file does
 * not run them all again. The first caller builds the copy's source, once per set of migrations;
 * test files in other processes wait for it.
 */
export async function createMigratedDatabase(admin: postgres.Sql, serverUrl: string, name: string) {
  const template = templateName();
  await admin`select pg_advisory_lock(${TEMPLATE_LOCK})`;
  try {
    const [ready] = await admin`select 1 from pg_database where datname = ${template}`;
    if (!ready) {
      const building = `${template}_building`;
      await admin.unsafe(`drop database if exists ${building} with (force)`);
      await admin.unsafe(`create database ${building}`);
      const url = new URL(serverUrl);
      url.pathname = `/${building}`;
      const { db, close } = createDb(url.toString(), { onnotice: () => {} });
      try {
        await migrate(db, { migrationsFolder });
      } finally {
        await close();
      }
      await admin.unsafe(`alter database ${building} rename to ${template}`);
    }
    await admin.unsafe(`create database ${name} template ${template}`);
  } finally {
    await admin`select pg_advisory_unlock(${TEMPLATE_LOCK})`;
  }
}
