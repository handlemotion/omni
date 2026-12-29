import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  firstSyncDone,
  hasUnsyncedWork,
  listMisplacedMailboxes,
  placeForAddress,
} from "../src/mail/placement.ts";
import { transferConnectedMailbox } from "../src/mail/transfer.ts";
import {
  drafts,
  mailActions,
  mailboxFolders,
  mailboxAccess,
  mailboxes,
  mailDomains,
  members,
  personalSpaces,
} from "../src/schema/index.ts";
import { createMember, createOrg, createTestDatabase } from "./support.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database?.teardown());

async function personalMailbox(address: string) {
  const { db } = database;
  const space = await createOrg(db, `personal-${randomUUID()}`);
  const owner = await createMember(db, space.id, "owner");
  await db.insert(personalSpaces).values({ orgId: space.id, userId: owner.userId });
  const [box] = await db
    .insert(mailboxes)
    .values({ orgId: space.id, address, kind: "personal", provider: "gmail", credentialsEnc: "x" })
    .returning();
  await db
    .insert(mailboxAccess)
    .values({ orgId: space.id, mailboxId: box!.id, memberId: owner.id, role: "owner" });
  return { box: box!, userId: owner.userId };
}

async function company(domain: string, ...userIds: string[]) {
  const { db } = database;
  const org = await createOrg(db, `co-${randomUUID()}`);
  await db.insert(mailDomains).values({ orgId: org.id, domain, provider: "imap" });
  const memberIds: string[] = [];
  for (const userId of userIds) {
    const [member] = await db
      .insert(members)
      .values({ id: randomUUID(), organizationId: org.id, userId, createdAt: new Date() })
      .returning();
    memberIds.push(member!.id);
  }
  return { orgId: org.id, memberIds };
}

test("the closest company lock decides; a member of a parent's company does not take a subdomain", async () => {
  const tag = randomUUID().slice(0, 8);
  const ana = await personalMailbox(`ana@team.${tag}.test`);
  const bo = await personalMailbox(`bo@${tag}.test`);
  await company(`team.${tag}.test`);
  const b = await company(`${tag}.test`, ana.userId, bo.userId);

  const misplaced = await listMisplacedMailboxes(database.db);
  expect(misplaced.map((m) => m.id)).not.toContain(ana.box.id);
  expect(misplaced.find((m) => m.id === bo.box.id)).toMatchObject({
    targetOrgId: b.orgId,
    targetMemberId: b.memberIds[1],
  });
});

test("a teammate's inbox in someone's Personal space moves only with the teammate, as the teammate", async () => {
  const { db } = database;
  const tag = randomUUID().slice(0, 8);
  const alice = await personalMailbox(`alice@${tag}.test`);
  const [space] = await db
    .select({ orgId: personalSpaces.orgId })
    .from(personalSpaces)
    .where(eq(personalSpaces.userId, alice.userId));
  const bob = await createMember(db, space!.orgId, "bob");
  const [bobs] = await db
    .insert(mailboxes)
    .values({
      orgId: space!.orgId,
      address: `bob@${tag}.test`,
      kind: "personal",
      provider: "gmail",
      credentialsEnc: "x",
    })
    .returning();
  await db
    .insert(mailboxAccess)
    .values({ orgId: space!.orgId, mailboxId: bobs!.id, memberId: bob.id, role: "owner" });

  const onlyAlice = await company(`${tag}.test`, alice.userId);
  let misplaced = await listMisplacedMailboxes(db);
  expect(misplaced.find((m) => m.id === alice.box.id)).toMatchObject({
    targetOrgId: onlyAlice.orgId,
  });
  expect(misplaced.map((m) => m.id)).not.toContain(bobs!.id);

  await db.insert(members).values({
    id: randomUUID(),
    organizationId: onlyAlice.orgId,
    userId: bob.userId,
    createdAt: new Date(),
  });
  const [bobThere] = await db
    .select({ id: members.id })
    .from(members)
    .where(eq(members.userId, bob.userId))
    .then((rows) => rows.filter((row) => row.id !== bob.id));
  misplaced = await listMisplacedMailboxes(db);
  expect(misplaced.find((m) => m.id === bobs!.id)).toMatchObject({
    targetOrgId: onlyAlice.orgId,
    targetMemberId: bobThere!.id,
  });
});

test("a Personal space's domain places like a company's: its members land there, others are refused", async () => {
  const { db } = database;
  const tag = randomUUID().slice(0, 8);
  const alice = await personalMailbox(`alice@${tag}.test`);
  const [space] = await db
    .select({ orgId: personalSpaces.orgId })
    .from(personalSpaces)
    .where(eq(personalSpaces.userId, alice.userId));
  await db
    .insert(mailDomains)
    .values({ orgId: space!.orgId, domain: `${tag}.test`, provider: "imap" });
  const bob = await createMember(db, space!.orgId, "bob");
  const outsider = await createOrg(db, `out-${tag}`);
  const carol = await createMember(db, outsider.id, "carol");

  expect(await placeForAddress(db, { userId: bob.userId, address: `bob@${tag}.test` })).toEqual({
    ok: true,
    orgId: space!.orgId,
    memberId: bob.id,
    kind: "company",
  });
  expect(await placeForAddress(db, { userId: carol.userId, address: `carol@${tag}.test` })).toEqual(
    { ok: false, reason: "not_a_member", orgId: space!.orgId },
  );
  expect((await listMisplacedMailboxes(db)).map((m) => m.id)).not.toContain(alice.box.id);
});

test("a draft or an unfinished action keeps a mailbox busy; a finished action does not", async () => {
  const { db } = database;
  const { box } = await personalMailbox(`cara-${randomUUID().slice(0, 8)}@gmail.test`);
  expect(await hasUnsyncedWork(db, box.id)).toBe(false);

  const [draft] = await db
    .insert(drafts)
    .values({ orgId: box.orgId, mailboxId: box.id, kind: "new", subject: "unsent" })
    .returning();
  expect(await hasUnsyncedWork(db, box.id)).toBe(true);
  await db.delete(drafts).where(eq(drafts.id, draft!.id));

  const action = (status: "pending" | "done") =>
    db
      .insert(mailActions)
      .values({
        orgId: box.orgId,
        mailboxId: box.id,
        kind: "archive",
        payload: {},
        idempotencyKey: randomUUID(),
        status,
      })
      .returning();
  await action("done");
  expect(await hasUnsyncedWork(db, box.id)).toBe(false);
  await action("pending");
  expect(await hasUnsyncedWork(db, box.id)).toBe(true);
});

test("a copy has finished its first sync only when every folder completed an import", async () => {
  const { db } = database;
  const { box } = await personalMailbox(`dee-${randomUUID().slice(0, 8)}@gmail.test`);
  expect(await firstSyncDone(db, box.id)).toBe(false);
  const folder = (path: string) =>
    db
      .insert(mailboxFolders)
      .values({
        orgId: box.orgId,
        mailboxId: box.id,
        path,
        role: path === "INBOX" ? "inbox" : "other",
      })
      .returning();
  const [inbox] = await folder("INBOX");
  const [archive] = await folder("[Gmail]/All Mail");
  const position = (id: string, uidnext: number) =>
    db
      .update(mailboxFolders)
      .set({ uidvalidity: 1, uidnext, syncedAt: new Date() })
      .where(eq(mailboxFolders.id, id));

  await position(inbox!.id, 0);
  await position(archive!.id, 0);
  expect(await firstSyncDone(db, box.id)).toBe(false);
  await position(inbox!.id, 42);
  expect(await firstSyncDone(db, box.id)).toBe(false);
  await position(archive!.id, 900);
  expect(await firstSyncDone(db, box.id)).toBe(true);
});

test("connected accounts belong to the org they were connected in and can move between orgs", async () => {
  const { db } = database;
  const tag = randomUUID().slice(0, 8);
  const companyA = await createOrg(db, `co-a-${tag}`);
  const companyB = await createOrg(db, `co-b-${tag}`);
  await db
    .insert(mailDomains)
    .values({ orgId: companyA.id, domain: `${tag}.test`, provider: "imap" });
  const ownerA = await createMember(db, companyA.id, "owner");
  const [ownerB] = await db
    .insert(members)
    .values({
      id: randomUUID(),
      organizationId: companyB.id,
      userId: ownerA.userId,
      createdAt: new Date(),
    })
    .returning();

  expect(
    await placeForAddress(db, {
      userId: ownerA.userId,
      address: `me-${tag}@gmail.test`,
      orgId: companyA.id,
    }),
  ).toEqual({ ok: true, orgId: companyA.id, memberId: ownerA.id, kind: "company" });

  const box = async (
    address: string,
    provider: "gmail" | "microsoft" | "icloud" | "imap",
    kind: "personal" | "shared" = "personal",
  ) => {
    const [row] = await db
      .insert(mailboxes)
      .values({ orgId: companyA.id, address, kind, provider, credentialsEnc: "x" })
      .returning();
    await db
      .insert(mailboxAccess)
      .values({ orgId: companyA.id, mailboxId: row!.id, memberId: ownerA.id, role: "owner" });
    return row!;
  };
  const gmail = await box(`me-${tag}@gmail.test`, "gmail");
  const outlook = await box(`me-${tag}@outlook.test`, "microsoft");
  const icloud = await box(`me-${tag}@icloud.test`, "icloud");
  const lockedWork = await box(`me@${tag}.test`, "gmail");
  const hosted = await box(`ops-${tag}@unclaimed-${tag}.test`, "imap");

  const misplaced = await listMisplacedMailboxes(db);
  for (const id of [gmail.id, outlook.id, icloud.id, lockedWork.id, hosted.id]) {
    expect(misplaced.map((m) => m.id)).not.toContain(id);
  }

  for (const connected of [gmail, outlook, icloud]) {
    expect(
      await transferConnectedMailbox(db, {
        mailboxId: connected.id,
        fromOrgId: companyA.id,
        fromMemberId: ownerA.id,
        toOrgId: companyB.id,
        toMemberId: ownerB!.id,
      }),
    ).toEqual({ ok: true, mailboxId: connected.id });
    const [moved] = await db.select().from(mailboxes).where(eq(mailboxes.id, connected.id));
    expect(moved).toMatchObject({ orgId: companyB.id, kind: "personal" });
  }

  expect(
    await transferConnectedMailbox(db, {
      mailboxId: lockedWork.id,
      fromOrgId: companyA.id,
      fromMemberId: ownerA.id,
      toOrgId: companyB.id,
      toMemberId: ownerB!.id,
    }),
  ).toEqual({ ok: false, reason: "domain_locked" });

  expect(
    await transferConnectedMailbox(db, {
      mailboxId: hosted.id,
      fromOrgId: companyA.id,
      fromMemberId: ownerA.id,
      toOrgId: companyB.id,
      toMemberId: ownerB!.id,
    }),
  ).toEqual({ ok: false, reason: "not_movable" });
});
