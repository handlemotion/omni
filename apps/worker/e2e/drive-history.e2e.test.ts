import { randomUUID } from "node:crypto";
import { splitLiveRecord } from "@omni/contracts";
import { liveMarkdown, rewriteLive } from "@omni/docs";
import { schema } from "@omni/db";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import * as Y from "yjs";
import { base64, bytes, editor, S2, trim } from "./live-support.ts";
import { startStorageStack, type StorageStack } from "./storage-support.ts";
import { WEB_ORIGIN, type CookieJar } from "./support.ts";

let stack: StorageStack;
beforeAll(async () => {
  stack = await startStorageStack({
    vars: {
      WEB_APP_URL: WEB_ORIGIN,
      RATE_LIMIT_AUTH: "off",
      RATE_LIMIT_ACTIONS: "off",
      S2_BASIN_URL: S2.url,
      S2_BASIN: S2.basin,
    },
  });
}, 120_000);
afterAll(() => stack?.stop());

async function save(jar: CookieJar, nodeId: string, text: string, base: number) {
  const body = bytes(text);
  const opened = await stack.api(jar, "POST", `/files/${nodeId}/versions`, {
    size: body.length,
    mimeType: "text/markdown",
    ifContentVersion: base,
  });
  expect(opened.status).toBe(201);
  const { id } = opened.body.upload as { id: string };
  const part = await stack.putPart(jar, id, 1, body);
  expect(part.status).toBe(200);
  const done = await stack.api(jar, "POST", `/uploads/${id}/complete`);
  expect(done.status).toBe(200);
}

const changesOf = (nodeId: string) =>
  stack.db
    .select()
    .from(schema.storageDocChanges)
    .where(eq(schema.storageDocChanges.nodeId, nodeId))
    .orderBy(asc(schema.storageDocChanges.firstSeq));

const liveChangesOf = async (nodeId: string) =>
  (await changesOf(nodeId)).filter((run) => run.update !== "");

const settled = (nodeId: string, contentVersion: number) =>
  expect
    .poll(
      async () =>
        (
          await stack.db
            .select({ cv: schema.storageDocJournals.contentVersion })
            .from(schema.storageDocJournals)
            .where(eq(schema.storageDocJournals.nodeId, nodeId))
        )[0]?.cv,
      { timeout: 10_000 },
    )
    .toBe(contentVersion);

test("a doc's change log outlives its stream: runs by author in the order typed, over the seed, written once", async () => {
  const org = await stack.company(`history-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const bo = await stack.member(org.id);
  const first = "# Plan\n\nIntro";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "plan.md", bytes(first));
  await settled(doc.id, 1);
  const [anaTab, boTab] = [
    await editor(stack, ana.jar, doc.id),
    await editor(stack, bo.jar, doc.id),
  ];

  const page = new Y.Doc();
  const seed = base64(rewriteLive(page, first));
  const epoch = await anaTab.append({ t: "seed", cv: 1, u: seed }, 0);
  const typed = [
    [anaTab, `${first}\n\nAna's line`],
    [boTab, `${first}\n\nAna's line\n\nBo's line`],
    [anaTab, `${first}\n\nAna's line\n\nBo's line, Ana edits it`],
    [anaTab, `${first}\n\nAna's line, twice\n\nBo's line, Ana edits it`],
  ] as const;
  for (const [tab, text] of typed) {
    await tab.append({
      t: "update",
      e: epoch,
      u: base64(rewriteLive(page, text)),
    });
  }
  const last = typed.at(-1)![1];
  await save(ana.jar, doc.id, last, 1);
  await anaTab.append({ t: "fold", e: epoch, cv: 2, s: epoch + 4 });

  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(3);
  const runs = await liveChangesOf(doc.id);
  expect(runs.map((run) => [run.by, run.authorName, run.firstSeq, run.lastSeq])).toEqual([
    [`m:${ana.id}`, ana.email, epoch + 1, epoch + 1],
    [`m:${bo.id}`, bo.email, epoch + 2, epoch + 2],
    [`m:${ana.id}`, ana.email, epoch + 3, epoch + 4],
  ]);
  const baselines = await stack.db
    .select()
    .from(schema.storageDocBaselines)
    .where(eq(schema.storageDocBaselines.nodeId, doc.id));
  expect(baselines.map((b) => [b.epoch, b.seq, b.state])).toEqual([[epoch, epoch, seed]]);

  const replayed = new Y.Doc();
  Y.applyUpdate(replayed, Buffer.from(baselines[0]!.state, "base64"));
  for (const run of runs) Y.applyUpdate(replayed, Buffer.from(run.update, "base64"));
  expect(liveMarkdown(replayed)).toBe(last);

  await trim(doc.id, epoch + 5);
  expect(await stack.cron("* * * * *")).toBe("ok");
  expect(await liveChangesOf(doc.id)).toEqual(runs);
  const saves = (await changesOf(doc.id)).filter((run) => run.update === "");
  expect(saves.map((run) => [run.firstSeq, run.by, run.contentVersion])).toEqual([
    [-1, `m:${ana.id}`, 1],
  ]);
  for (const tab of [anaTab, boTab]) tab.socket.close();
});

test("typing left in an epoch when a new one starts is journaled before the journal moves on", async () => {
  const org = await stack.company(`epochs-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const first = "# Notes\n\nOne";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "notes.md", bytes(first));
  await settled(doc.id, 1);
  const tab = await editor(stack, ana.jar, doc.id);
  const page = new Y.Doc();
  const epoch = await tab.append({ t: "seed", cv: 1, u: base64(rewriteLive(page, first)) }, 0);
  const saved = `${first}\n\nTwo`;
  await tab.append({
    t: "update",
    e: epoch,
    u: base64(rewriteLive(page, saved)),
  });
  await save(ana.jar, doc.id, saved, 1);
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(1);

  const left = await tab.append({
    t: "update",
    e: epoch,
    u: base64(rewriteLive(page, `${saved}\n\nThree, never saved`)),
  });
  const next = new Y.Doc();
  const newer = await tab.append({
    t: "seed",
    cv: 2,
    u: base64(rewriteLive(next, saved)),
  });
  expect(await stack.cron("* * * * *")).toBe("ok");
  await save(ana.jar, doc.id, `${saved}\n\nFour`, 2);
  await expect
    .poll(async () => (await liveChangesOf(doc.id)).map((run) => [run.epoch, run.firstSeq]))
    .toContainEqual([epoch, left]);
  const journalEpoch = async () =>
    (
      await stack.db
        .select({ epoch: schema.storageDocJournals.epoch })
        .from(schema.storageDocJournals)
        .where(eq(schema.storageDocJournals.nodeId, doc.id))
    )[0]?.epoch;
  await expect.poll(journalEpoch, { timeout: 10_000 }).toBe(newer);
  tab.socket.close();
});

test("a session's diff is rebuilt from the journal: from before its first save, per session when journaled late, and unavailable once its baseline is gone", async () => {
  const org = await stack.company(`replay-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const first = "# Plan\n\nStart";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "plan.md", bytes(first));
  await settled(doc.id, 1);
  const tab = await editor(stack, ana.jar, doc.id);
  const page = new Y.Doc();
  const epoch = await tab.append({ t: "seed", cv: 1, u: base64(rewriteLive(page, first)) }, 0);
  const one = `${first}\n\nOne`;
  const two = `${one}\n\nTwo`;
  let at = await tab.append({
    t: "update",
    e: epoch,
    u: base64(rewriteLive(page, one)),
  });
  await save(ana.jar, doc.id, one, 1);
  await tab.append({ t: "fold", e: epoch, cv: 2, s: at });
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(1);
  at = await tab.append({
    t: "update",
    e: epoch,
    u: base64(rewriteLive(page, two)),
  });
  await save(ana.jar, doc.id, two, 2);
  await tab.append({ t: "fold", e: epoch, cv: 3, s: at });
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(2);

  const sessionsOf = async () =>
    (await stack.api(ana.jar, "GET", `/files/${doc.id}/history`)).body.sessions as {
      id: string;
      versionId: string | null;
    }[];
  const diffOf = async (id: string) =>
    (await stack.api(ana.jar, "GET", `/files/${doc.id}/history/${id}`)).body;
  const [both] = await sessionsOf();
  expect(await diffOf(both!.id)).toMatchObject({
    available: true,
    counts: { added: 2, removed: 0, changed: 0 },
  });

  const [, second] = await liveChangesOf(doc.id);
  await stack.db
    .update(schema.storageDocChanges)
    .set({
      startedAt: new Date(Date.now() + 10 * 60_000),
      endedAt: new Date(Date.now() + 10 * 60_000),
    })
    .where(eq(schema.storageDocChanges.id, second!.id));
  await stack.db
    .update(schema.storageDocChanges)
    .set({ contentVersion: 3 })
    .where(eq(schema.storageDocChanges.nodeId, doc.id));
  const late = await sessionsOf();
  expect(late).toHaveLength(3);
  expect(late.map((s) => s.versionId)).toEqual([null, null, null]);
  expect((await diffOf(late[0]!.id)).blocks).toEqual([
    { kind: "same", text: "# Plan" },
    { kind: "same", text: "Start" },
    { kind: "same", text: "One" },
    { kind: "added", text: "Two" },
  ]);
  expect((await diffOf(late[1]!.id)).counts).toEqual({
    added: 1,
    removed: 0,
    changed: 0,
  });

  await stack.db
    .delete(schema.storageDocBaselines)
    .where(eq(schema.storageDocBaselines.nodeId, doc.id));
  expect(await diffOf(late[1]!.id)).toMatchObject({
    available: false,
    blocks: [],
  });
  tab.socket.close();
});

test("typing left in each of several epochs is journaled, epoch by epoch, before the journal reaches the latest", async () => {
  const org = await stack.company(`three-epochs-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const first = "# Log\n\nA";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "log.md", bytes(first));
  await settled(doc.id, 1);
  const tab = await editor(stack, ana.jar, doc.id);
  const a = new Y.Doc();
  const epochA = await tab.append({ t: "seed", cv: 1, u: base64(rewriteLive(a, first)) }, 0);
  await tab.append({
    t: "update",
    e: epochA,
    u: base64(rewriteLive(a, `${first}\n\nA1`)),
  });
  await save(ana.jar, doc.id, `${first}\n\nA1`, 1);
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(1);

  const leftA = await tab.append({
    t: "update",
    e: epochA,
    u: base64(rewriteLive(a, `${first}\n\nA2`)),
  });
  const b = new Y.Doc();
  const epochB = await tab.append({
    t: "seed",
    cv: 2,
    u: base64(rewriteLive(b, "# Log\n\nB")),
  });
  const leftB = await tab.append({
    t: "update",
    e: epochB,
    u: base64(rewriteLive(b, "# Log\n\nB1")),
  });
  const c = new Y.Doc();
  const epochC = await tab.append({
    t: "seed",
    cv: 2,
    u: base64(rewriteLive(c, "# Log\n\nC")),
  });
  await save(ana.jar, doc.id, "# Log\n\nC1", 2);

  await expect
    .poll(async () => (await liveChangesOf(doc.id)).map((run) => [run.epoch, run.firstSeq]), {
      timeout: 10_000,
    })
    .toEqual(
      expect.arrayContaining([
        [epochA, leftA],
        [epochB, leftB],
      ]),
    );
  await expect
    .poll(
      async () =>
        (
          await stack.db
            .select({ epoch: schema.storageDocJournals.epoch })
            .from(schema.storageDocJournals)
            .where(eq(schema.storageDocJournals.nodeId, doc.id))
        )[0]?.epoch,
      { timeout: 10_000 },
    )
    .toBe(epochC);
  tab.socket.close();
});

test("a page's save journaled before its fold lands is not listed twice; one that never gets a fold is, once the grace passes", async () => {
  const org = await stack.company(`fold-race-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const first = "# Agenda";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "agenda.md", bytes(first));
  await settled(doc.id, 1);
  const tab = await editor(stack, ana.jar, doc.id);
  const page = new Y.Doc();
  const epoch = await tab.append({ t: "seed", cv: 1, u: base64(rewriteLive(page, first)) }, 0);
  const one = `${first}\n\nOne`;
  const at = await tab.append({ t: "update", e: epoch, u: base64(rewriteLive(page, one)) });
  await save(ana.jar, doc.id, one, 1);
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(1);
  await tab.append({ t: "fold", e: epoch, cv: 2, s: at });
  expect(await stack.cron("* * * * *")).toBe("ok");
  await settled(doc.id, 2);
  const writes = async () =>
    (await changesOf(doc.id)).filter((run) => run.update === "").map((run) => run.firstSeq);
  expect(await writes()).toEqual([-1]);

  const two = `${one}\n\nTwo`;
  await tab.append({ t: "update", e: epoch, u: base64(rewriteLive(page, two)) });
  await save(ana.jar, doc.id, two, 2);
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(2);
  expect(await writes()).toEqual([-1]);
  await stack.db
    .update(schema.storageContents)
    .set({ writtenAt: new Date(Date.now() - 5 * 60_000) })
    .where(eq(schema.storageContents.nodeId, doc.id));
  expect(await stack.cron("* * * * *")).toBe("ok");
  await settled(doc.id, 3);
  expect(await writes()).toEqual([-3, -1]);
  tab.socket.close();
});

test("a paste split into parts is journaled whole, at its head, once its last part is in", async () => {
  const org = await stack.company(`split-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const first = "# Long\n\nStart";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "long.md", bytes(first));
  await settled(doc.id, 1);
  const tab = await editor(stack, ana.jar, doc.id);
  const page = new Y.Doc();
  const seed = base64(rewriteLive(page, first));
  const epoch = await tab.append({ t: "seed", cv: 1, u: seed }, 0);
  const pasted = `${first}\n\n${Array.from({ length: 560 }, (_, i) => `${i} ${"dolor sitam ".repeat(130)}`).join("\n\n")}`;
  const paste = splitLiveRecord({ t: "update", e: epoch, u: base64(rewriteLive(page, pasted)) });
  expect(paste.head.n).toBeGreaterThan(1);
  const head = await tab.append(paste.head);
  let last = head;
  for (const part of paste.rest(head)) last = await tab.append(part);
  await save(ana.jar, doc.id, pasted, 1);
  await tab.append({ t: "fold", e: epoch, cv: 2, s: last });

  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(1);
  const [run] = await liveChangesOf(doc.id);
  expect([run!.by, run!.firstSeq, run!.lastSeq]).toEqual([`m:${ana.id}`, head, head]);
  const replayed = new Y.Doc();
  Y.applyUpdate(replayed, Buffer.from(seed, "base64"));
  Y.applyUpdate(replayed, Buffer.from(run!.update, "base64"));
  expect(liveMarkdown(replayed)).toBe(pasted);
  tab.socket.close();
});

test("a journal more epochs behind than one run drains stays owed, and the minute job finishes it", async () => {
  const org = await stack.company(`many-epochs-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const first = "# Log\n\nA";
  const doc = await stack.upload(ana.jar, { space: "shared" }, "log.md", bytes(first));
  await settled(doc.id, 1);
  const tab = await editor(stack, ana.jar, doc.id);
  const a = new Y.Doc();
  const start = await tab.append({ t: "seed", cv: 1, u: base64(rewriteLive(a, first)) }, 0);
  await tab.append({ t: "update", e: start, u: base64(rewriteLive(a, `${first}\n\nA1`)) });
  await save(ana.jar, doc.id, `${first}\n\nA1`, 1);
  await expect.poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 }).toBe(1);

  const left: number[][] = [];
  let epoch = start;
  for (let i = 0; i < 10; i++) {
    const page = new Y.Doc();
    const at = await tab.append({ t: "update", e: epoch, u: base64(rewriteLive(a, `${i}`)) });
    left.push([epoch, at]);
    epoch = await tab.append({ t: "seed", cv: 2, u: base64(rewriteLive(page, `# Log\n\n${i}`)) });
  }
  await save(ana.jar, doc.id, "# Log\n\nLast", 2);
  await expect
    .poll(async () => (await liveChangesOf(doc.id)).length, { timeout: 10_000 })
    .toBeGreaterThan(8);
  expect(await stack.cron("* * * * *")).toBe("ok");
  const live = await liveChangesOf(doc.id);
  expect(live.map((run) => [run.epoch, run.firstSeq])).toEqual(expect.arrayContaining(left));
  expect(live.filter((run) => run.epoch !== start).map((run) => run.contentVersion)).toEqual(
    left.slice(1).map(() => 3),
  );
  const [journal] = await stack.db
    .select({ epoch: schema.storageDocJournals.epoch })
    .from(schema.storageDocJournals)
    .where(eq(schema.storageDocJournals.nodeId, doc.id));
  expect(journal?.epoch).toBe(epoch);
  tab.socket.close();
});
