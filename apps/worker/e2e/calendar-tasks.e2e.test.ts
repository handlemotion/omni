import { afterAll, beforeAll, expect, test } from "vitest";
import { startCalendarStack, type CalendarStack } from "./calendar-support.ts";
import type { CookieJar } from "./support.ts";

let stack: CalendarStack;
beforeAll(async () => {
  stack = await startCalendarStack();
}, 60_000);
afterAll(() => stack?.stop());

async function calendar(jar: CookieJar, method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(`/api/calendar${path}`, stack.worker.url), {
    method,
    headers: { cookie: jar.header, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  // oxlint-disable-next-line typescript/no-explicit-any -- test reads of JSON answers
  return { status: response.status, body: (text ? JSON.parse(text) : null) as any };
}

const titles = (body: { tasks: { title: string }[] }) => body.tasks.map((task) => task.title);

async function team() {
  const org = await stack.company(`tasks-${crypto.randomUUID().slice(0, 8)}`);
  const owner = await stack.member(org.id, "owner");
  const admin = await stack.member(org.id, "admin");
  const ben = await stack.member(org.id);
  return { org, owner, admin, ben };
}

test("a private task is its owner's alone: no admin or owner sees it", async () => {
  const { owner, admin, ben } = await team();
  const made = await calendar(ben.jar, "POST", "/tasks", { title: "Dentist" });
  expect(made.status).toBe(201);
  expect(made.body.task).toMatchObject({ record: null, ownerMemberId: ben.id });
  const id = made.body.task.id;
  expect(titles((await calendar(ben.jar, "GET", "/tasks")).body)).toEqual(["Dentist"]);

  for (const other of [owner, admin]) {
    expect(titles((await calendar(other.jar, "GET", "/tasks")).body)).toEqual([]);
    expect((await calendar(other.jar, "GET", `/tasks/${id}`)).status).toBe(404);
    expect((await calendar(other.jar, "PATCH", `/tasks/${id}`, { done: true })).status).toBe(404);
    expect((await calendar(other.jar, "DELETE", `/tasks/${id}`)).status).toBe(404);
  }
});
