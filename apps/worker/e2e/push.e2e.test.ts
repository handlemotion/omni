import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  grant,
  signIn,
  startWorker,
  SYSTEM_MAIL_FROM,
  WEB_ORIGIN,
} from "./support.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let worker: Awaited<ReturnType<typeof startWorker>>;
let expoServer: Server;
let expoUrl: string;
let expoPayloads: unknown[] = [];
let expoTickets: Array<{ status: string; details?: { error: string } }> = [{ status: "ok" }];
let onExpoRequest: (() => void) | null = null;

beforeAll(async () => {
  database = await createTestDatabase();
  expoServer = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString();
    });
    req.on("end", () => {
      expoPayloads.push(JSON.parse(body));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: expoTickets }));
      onExpoRequest?.();
    });
  });
  await new Promise<void>((resolve) => expoServer.listen(0, "127.0.0.1", resolve));
  const { port } = expoServer.address() as AddressInfo;
  expoUrl = `http://127.0.0.1:${port}/push`;

  worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl: expoUrl,
    vars: {
      WEB_APP_URL: WEB_ORIGIN,
      EXPO_PUSH_ENABLED: "true",
      EXPO_PUSH_URL: expoUrl,
    },
  });
  const system = await createOrg(database.db, "system");
  await createMailbox(database.db, system.id, SYSTEM_MAIL_FROM);
});

afterAll(async () => {
  await worker?.server.close();
  await new Promise<void>((resolve) => expoServer?.close(() => resolve()));
  await database?.teardown();
});

describe("Expo push delivery", () => {
  test("pushes on assignment when enabled, respects per-kind push preference, and prunes DeviceNotRegistered tokens", async () => {
    const { db } = database;
    const org = await createOrg(db, "push-org");
    const sender = await createMember(db, org.id, "sender@push.test");
    const assignee = await createMember(db, org.id, "assignee@push.test");
    const mailbox = await createMailbox(db, org.id, "support@push.test", "shared");
    await grant(db, org.id, mailbox.id, sender.id);
    await grant(db, org.id, mailbox.id, assignee.id);

    const [thread] = await db
      .insert(schema.threads)
      .values({
        orgId: org.id,
        mailboxId: mailbox.id,
        subjectKey: "need help",
        lastMessageAt: new Date(),
      })
      .returning();
    if (!thread) throw new Error("expected thread");

    const deadToken = "ExponentPushToken[dead-token-123]";
    await db.insert(schema.pushTokens).values({
      orgId: org.id,
      memberId: assignee.id,
      expoToken: deadToken,
      device: "ios",
    });

    const session = await signIn(worker, db, "sender@push.test");

    expoPayloads = [];
    expoTickets = [{ status: "error", details: { error: "DeviceNotRegistered" } }];
    const firstPush = Promise.withResolvers<void>();
    onExpoRequest = () => firstPush.resolve();

    const assignRes = await fetch(new URL(`/api/threads/${thread.id}/assignee`, worker.url), {
      method: "PUT",
      headers: {
        cookie: session,
        origin: WEB_ORIGIN,
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
      },
      body: JSON.stringify({ memberId: assignee.id }),
    });
    expect(assignRes.status).toBe(200);

    await firstPush.promise;
    onExpoRequest = null;
    expect(expoPayloads[0]).toEqual([
      {
        to: deadToken,
        title: "Wok",
        body: "A conversation was assigned to you",
        data: { orgId: org.id, threadId: thread.id },
        sound: "default",
        priority: "high",
      },
    ]);

    await vi.waitFor(async () => {
      const remaining = await db
        .select()
        .from(schema.pushTokens)
        .where(eq(schema.pushTokens.expoToken, deadToken));
      expect(remaining).toHaveLength(0);
    });

    const freshToken = "ExponentPushToken[fresh-token-456]";
    await db.insert(schema.pushTokens).values({
      orgId: org.id,
      memberId: assignee.id,
      expoToken: freshToken,
      device: "ios",
    });
    await db
      .insert(schema.memberPreferences)
      .values({
        orgId: org.id,
        memberId: assignee.id,
        notifications: { assigned: { realtime: true, desktop: true, push: false } },
      })
      .onConflictDoUpdate({
        target: schema.memberPreferences.memberId,
        set: { notifications: { assigned: { realtime: true, desktop: true, push: false } } },
      });

    expoPayloads = [];
    expoTickets = [{ status: "ok" }];
    const [thread2] = await db
      .insert(schema.threads)
      .values({
        orgId: org.id,
        mailboxId: mailbox.id,
        subjectKey: "second thread",
        lastMessageAt: new Date(),
      })
      .returning();
    if (!thread2) throw new Error("expected thread2");

    const assignRes2 = await fetch(new URL(`/api/threads/${thread2.id}/assignee`, worker.url), {
      method: "PUT",
      headers: {
        cookie: session,
        origin: WEB_ORIGIN,
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
      },
      body: JSON.stringify({ memberId: assignee.id }),
    });
    expect(assignRes2.status).toBe(200);
    expect(expoPayloads).toHaveLength(0);
  });
});
