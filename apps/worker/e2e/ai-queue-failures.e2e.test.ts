import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { schema } from "@omni/db";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createOrg,
  createTestDatabase,
  seedMessage,
  startMailServiceEndpoint,
  startWorker,
  waitForEvents,
  workerEvents,
} from "./support.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let typesafe: Awaited<ReturnType<typeof startTypesafe>>;
let worker: Awaited<ReturnType<typeof startWorker>>;

async function startTypesafe() {
  const state = { status: 503, requests: 0 };
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    state.requests++;
    const asked = JSON.parse(Buffer.concat(chunks).toString()) as { questions?: object };
    const answers = Object.fromEntries(
      Object.keys(asked.questions ?? {}).map((name) => [name, { type: "noul", noul: 0.1 }]),
    );
    const answer = {
      model: "e2e",
      answers,
      usage: { input_tokens: 100, output_tokens: 10 },
    };
    res
      .writeHead(state.status, { "content-type": "application/json" })
      .end(JSON.stringify(state.status === 200 ? answer : { error: "e2e" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

beforeAll(async () => {
  database = await createTestDatabase();
  mailService = await startMailServiceEndpoint();
  typesafe = await startTypesafe();
  worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    vars: { TYPESAFE_API_URL: typesafe.url },
    secrets: { TYPESAFE_API_KEY: "e2e" },
  });
});

afterAll(async () => {
  await worker?.server.close();
  await typesafe?.close();
  await mailService?.close();
  await database?.teardown();
});

async function threadToTriage(slug: string) {
  const org = await createOrg(database.db, slug);
  const box = await createMailbox(database.db, org.id, `me@${slug}.test`, "personal");
  const { threadId } = await seedMessage(database.db, box, {
    subject: "Quote for March",
    fromAddress: "luis@client.test",
    text: "Could you send the quote for the March order by Friday?",
    uid: 1,
  });
  return { orgId: org.id, mailboxId: box.id, threadId };
}

async function enqueue(job: Record<string, unknown>) {
  const env = await worker.server
    .getWorker<{ AI_QUEUE: { send(body: unknown): Promise<void> } }>()
    .getEnv();
  await env.AI_QUEUE.send({ kind: "thread", ...job });
}

const deadLetter = async (jobId: string) =>
  (
    await database.db.select().from(schema.deadLetters).where(eq(schema.deadLetters.jobId, jobId))
  )[0];

test("a job no retry can fix is dead-lettered on its first attempt, not retried for 15 minutes", async () => {
  typesafe.state.status = 400;
  typesafe.state.requests = 0;
  const refused = { ...(await threadToTriage("refused")), jobId: randomUUID() };
  await enqueue(refused);
  const malformed = { ...(await threadToTriage("malformed")), jobId: randomUUID() };
  await enqueue({ ...malformed, threadId: undefined });

  for (const job of [refused, malformed]) {
    const [dead] = await waitForEvents(
      worker,
      (e) => e.event === "ai.job_dead" && e.jobId === job.jobId,
    );
    expect(dead).toMatchObject({ attempts: 1, permanent: true, orgId: job.orgId });
    await expect
      .poll(() => deadLetter(job.jobId))
      .toMatchObject({
        orgId: job.orgId,
        queue: "omni-ai",
        attempts: 1,
      });
  }
  expect((await deadLetter(refused.jobId))?.error).toContain("TypeSafe returned 400");
  expect(typesafe.state.requests).toBe(1);
  expect(
    workerEvents(worker).filter(
      (e) =>
        e.event === "ai.job_failed" && (e.jobId === refused.jobId || e.jobId === malformed.jobId),
    ),
  ).toEqual([]);
});

test("a job that may pass later is retried in the invocation, then by Queues, and not dead-lettered", async () => {
  typesafe.state.status = 503;
  typesafe.state.requests = 0;
  const job = { ...(await threadToTriage("overloaded")), jobId: randomUUID() };
  await enqueue(job);

  const [failed] = await waitForEvents(
    worker,
    (e) => e.event === "ai.job_failed" && e.jobId === job.jobId,
  );
  expect(failed).toMatchObject({ attempts: 1, permanent: false, step: "triage" });
  expect(typesafe.state.requests).toBe(3);
  expect(await deadLetter(job.jobId)).toBeUndefined();
  expect(
    workerEvents(worker).filter((e) => e.event === "ai.job_dead" && e.jobId === job.jobId),
  ).toEqual([]);
  const [thread] = await database.db
    .select({ triage: schema.threads.triage })
    .from(schema.threads)
    .where(eq(schema.threads.id, job.threadId));
  expect(thread?.triage).toBeNull();
});

test("a triage that could not be saved adds no AI usage, and its retry adds it once", async () => {
  typesafe.state.status = 200;
  const job = { ...(await threadToTriage("unsaved")), jobId: randomUUID() };
  const usage = () =>
    database.db
      .select({ tokensIn: schema.aiUsage.tokensIn, tokensOut: schema.aiUsage.tokensOut })
      .from(schema.aiUsage)
      .where(eq(schema.aiUsage.orgId, job.orgId));

  await database.db.execute(sql`
    create function refuse_triage() returns trigger language plpgsql
    as $$ begin raise exception 'e2e: not now'; end $$`);
  await database.db.execute(
    sql`create trigger refuse_triage before update on threads
      for each row execute function refuse_triage()`,
  );
  try {
    await enqueue(job);
    await waitForEvents(worker, (e) => e.event === "ai.job_failed" && e.jobId === job.jobId);
    expect(await usage()).toEqual([]);
  } finally {
    await database.db.execute(sql`drop trigger refuse_triage on threads`);
  }

  const again = { ...job, jobId: randomUUID() };
  await enqueue(again);
  await waitForEvents(worker, (e) => e.event === "ai.job" && e.threadId === job.threadId);
  expect(await usage()).toEqual([{ tokensIn: 100, tokensOut: 10 }]);
});
