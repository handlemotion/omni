import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { createDb } from "../src/client.ts";
import { readDatabaseUrl } from "../src/env.ts";
import { createMigratedDatabase } from "./template.ts";
import { mailboxAccess, mailboxes, members, organizations, users } from "../src/schema/index.ts";

export const migrationsFolder = join(import.meta.dirname, "../migrations");

const adminUrl = () => readDatabaseUrl(join(import.meta.dirname, ".."));

/** Creates an empty database and returns its URL plus a function that drops it. */
export function createEmptyDatabase() {
  return createDatabase((admin, name) => admin.unsafe(`create database ${name}`));
}

async function createDatabase(create: (admin: postgres.Sql, name: string) => Promise<unknown>) {
  const name = `omni_e2e_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const admin = postgres(adminUrl(), { max: 1, onnotice: () => {} });
  await create(admin, name);
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  return {
    url: url.toString(),
    drop: async () => {
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

/** A migrated database for one test file. Call `teardown` in `afterAll`. */
export async function createTestDatabase() {
  const { url, drop } = await createDatabase((admin, name) =>
    createMigratedDatabase(admin, adminUrl(), name),
  );
  const { db, close } = createDb(url, { onnotice: () => {} });
  return {
    db,
    url,
    teardown: async () => {
      await close();
      await drop();
    },
  };
}

type TestDb = Awaited<ReturnType<typeof createTestDatabase>>["db"];

export async function createOrg(db: TestDb, slug: string) {
  const [org] = await db
    .insert(organizations)
    .values({ id: randomUUID(), name: slug, slug, createdAt: new Date() })
    .returning();
  return org!;
}

export async function createMember(db: TestDb, orgId: string, name: string) {
  const [user] = await db
    .insert(users)
    .values({ id: randomUUID(), name, email: `${name}-${randomUUID()}@example.test` })
    .returning();
  const [member] = await db
    .insert(members)
    .values({ id: randomUUID(), organizationId: orgId, userId: user!.id, createdAt: new Date() })
    .returning();
  return member!;
}

export async function createMailbox(db: TestDb, orgId: string, address: string) {
  const [mailbox] = await db
    .insert(mailboxes)
    .values({ orgId, address, kind: "shared", credentialsEnc: "not-a-real-ciphertext" })
    .returning();
  return mailbox!;
}

export async function grant(db: TestDb, orgId: string, mailboxId: string, memberId: string) {
  await db.insert(mailboxAccess).values({ orgId, mailboxId, memberId });
}

async function lockWaiters(db: TestDb) {
  const [row] = (await db.execute(sql`
    select count(*)::int as waiting from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'`)) as unknown as {
    waiting: number;
  }[];
  return row?.waiting ?? 0;
}

/**
 * Resolves once `count` connections wait for a lock, or `settled` says the wait is moot (the
 * call under test finished without waiting). Postgres announces no lock wait, so this reads
 * `pg_stat_activity` until it shows one.
 */
export async function untilLockWaiters(
  db: TestDb,
  count: number,
  settled: () => boolean = () => false,
) {
  for (let attempt = 0; attempt < 500; attempt++) {
    if (settled() || (await lockWaiters(db)) >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`never saw ${count} lock waiter(s)`);
}
