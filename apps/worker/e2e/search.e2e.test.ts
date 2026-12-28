import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  grant,
  seedMessage,
  signIn,
  startMailServiceEndpoint,
  startWorker,
  SYSTEM_MAIL_FROM,
} from "./support.ts";

const fixtures = new URL("../../../fixtures/search/", import.meta.url);
const fixture = JSON.parse(readFileSync(new URL("threads.json", fixtures), "utf8")) as {
  now: string;
  mailbox: string;
  threads: Array<{
    id: string;
    subject: string;
    from: { name: string | null; address: string };
    sentAt: string;
    text: string;
  }>;
};

interface Question {
  instructions: string;
}

function candidateSubject(instructions: string) {
  const line = instructions.slice(instructions.indexOf("\n") + 1);
  return (JSON.parse(line) as { subject: string }).subject;
}

function recordedJudgments() {
  const dir = new URL("recordings/", fixtures);
  const byQuery = new Map<string, Map<string, number>>();
  for (const file of readdirSync(dir)) {
    const { request, response } = JSON.parse(readFileSync(new URL(file, dir), "utf8")) as {
      request: { input: string; questions: Record<string, Question> };
      response: { answers: Record<string, { noul: number }> };
    };
    const { query } = JSON.parse(request.input) as { query: string };
    const bySubject = new Map<string, number>();
    for (const [id, question] of Object.entries(request.questions)) {
      bySubject.set(candidateSubject(question.instructions), response.answers[id]!.noul);
    }
    byQuery.set(query, bySubject);
  }
  return byQuery;
}

async function startGemini() {
  const judgments = recordedJudgments();
  const state = { mode: "replay" as "replay" | "fail" | "hang", requests: 0 };
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    state.requests++;
    if (state.mode === "hang") return;
    const body = JSON.parse(Buffer.concat(chunks).toString()) as {
      model: string;
      input: string;
      questions: Record<string, Question>;
    };
    const { query } = JSON.parse(body.input) as { query: string };
    const bySubject = judgments.get(query);
    const answers = Object.entries(body.questions).map(([id, q]) => [
      id,
      bySubject?.get(candidateSubject(q.instructions)),
    ]);
    if (
      req.url !== "/v1beta/decisions" ||
      req.headers["x-goog-api-key"] !== "recorded" ||
      state.mode === "fail" ||
      answers.some(([, noul]) => noul === undefined)
    ) {
      res.writeHead(500).end("no recording for this request");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        answers: Object.fromEntries(answers.map(([id, noul]) => [id, { type: "noul", noul }])),
        usage: { total_input_tokens: 2_500, total_output_tokens: 0 },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    state,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let gemini: Awaited<ReturnType<typeof startGemini>>;
let worker: Awaited<ReturnType<typeof startWorker>>;
let cookie: string;
const threadIds = new Map<string, string>();

beforeAll(async () => {
  database = await createTestDatabase();
  mailService = await startMailServiceEndpoint();
  gemini = await startGemini();
  worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    vars: { GEMINI_API_URL: gemini.url },
    secrets: { GEMINI_API_KEY: "recorded" },
  });

  const { db } = database;
  const org = await createOrg(db, "search");
  await createMailbox(db, org.id, SYSTEM_MAIL_FROM);
  const member = await createMember(db, org.id, fixture.mailbox);
  const box = await createMailbox(db, org.id, fixture.mailbox, "personal");
  await grant(db, org.id, box.id, member.id);
  const shift = Date.now() - new Date(fixture.now).getTime();
  let uid = 1;
  for (const thread of fixture.threads) {
    const sentAt = new Date(new Date(thread.sentAt).getTime() + shift);
    const seeded = await seedMessage(db, box, {
      subject: thread.subject,
      fromAddress: thread.from.address,
      fromName: thread.from.name ?? undefined,
      sentAt,
      text: thread.text,
      uid: uid++,
    });
    threadIds.set(thread.id, seeded.threadId);
  }
  await seedMessage(db, box, {
    subject: "Website redesign proposal",
    fromAddress: fixture.mailbox,
    threadId: threadIds.get("brightside-contract-question"),
    sentAt: new Date(Date.now() - 10 * 86_400_000),
    text: "Hi Lena, here is the proposal and the draft contract for the redesign.",
    uid: uid++,
  });
  cookie = await signIn(worker, db, fixture.mailbox);
});

afterAll(async () => {
  await worker?.server.close();
  await gemini?.close();
  await mailService?.close();
  await database?.teardown();
});

beforeEach(() => {
  gemini.state.mode = "replay";
});

interface SearchResponse {
  ranking: "relevance" | "text";
  results: Array<{
    threadId: string;
    subject: string;
    from: { name: string | null; address: string };
    mailboxAddress: string;
    messageCount: number;
    snippet: string;
  }>;
}

async function search(q: string) {
  const started = Date.now();
  const response = await fetch(new URL(`/api/search?q=${encodeURIComponent(q)}`, worker.url), {
    headers: { cookie },
  });
  expect(response.status).toBe(200);
  return { ...((await response.json()) as SearchResponse), ms: Date.now() - started };
}

describe("search", () => {
  test("a typed sentence finds the thread, one row per thread, with a snippet of the match", async () => {
    const { ranking, results } = await search("the invoice from Nightwatch last month");
    expect(ranking).toBe("relevance");
    expect(results[0]).toMatchObject({
      threadId: threadIds.get("nightwatch-invoice-oct"),
      subject: "Invoice NW-2291 for October",
      from: { name: "Nightwatch Billing", address: "billing@nightwatch.example" },
      mailboxAddress: fixture.mailbox,
    });
    expect(results[0]!.snippet).toContain("invoice NW-2291");

    const contract = await search("who asked about the contract");
    expect(contract.results[0]).toMatchObject({
      threadId: threadIds.get("brightside-contract-question"),
      from: { name: "Lena Park" },
      messageCount: 2,
    });
    const ids = contract.results.map((r) => r.threadId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("a word that appears only inside sender addresses finds their mail", async () => {
    gemini.state.mode = "fail";
    const { results } = await search("lumenhost");
    expect(results.map((r) => r.threadId).toSorted()).toEqual(
      [threadIds.get("lumen-invoice-oct"), threadIds.get("password-reset")].toSorted(),
    );
  });

  test("a query finds mail by what it means when none of its words are in the mail", async () => {
    const { ranking, results } = await search("otp");
    expect(ranking).toBe("relevance");
    expect(results.map((r) => r.threadId)).toEqual([threadIds.get("fernway-sign-in-code")]);
    expect(results[0]!.snippet).toContain("Enter 482913 to finish signing in");

    gemini.state.mode = "fail";
    expect((await search("one time passcode otp")).results).toEqual([]);
  });

  test("a repeated search reuses Decision 2's judgments", async () => {
    const first = await search("nightwatch bill from august");
    const asked = gemini.state.requests;
    const again = await search("nightwatch bill from august");
    expect(gemini.state.requests).toBe(asked);
    expect(first.results[0]?.threadId).toBe(threadIds.get("nightwatch-invoice-aug"));
    expect(again).toMatchObject({ ranking: "relevance", results: first.results });
  });

  test("when Decision 2 fails or hangs, results come back in full-text order within the budget", async () => {
    gemini.state.mode = "fail";
    const failed = await search("signed contract");
    expect(failed.ranking).toBe("text");
    expect(failed.results.map((r) => r.threadId)).toContain(
      threadIds.get("brightside-contract-signed"),
    );

    gemini.state.mode = "hang";
    const hung = await search("hosting receipt");
    expect(hung.ranking).toBe("text");
    expect(hung.results.map((r) => r.threadId)).toContain(threadIds.get("lumen-invoice-oct"));
    expect(hung.ms).toBeLessThan(4_000);
  });
});
