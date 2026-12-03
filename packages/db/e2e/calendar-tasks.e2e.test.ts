import { eq } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { forMember } from "../src/for-member.ts";
import { releaseCalendarTasks } from "../src/calendar.ts";
import { ensurePersonalSpace } from "../src/personal-space.ts";
import { calendarTasks, members } from "../src/schema/index.ts";
import { createPerson, setRole } from "./storage-support.ts";
import { createMember, createOrg, createTestDatabase, untilLockWaiters } from "./support.ts";

const { db, teardown } = await createTestDatabase();
afterAll(teardown);

const ok = <R extends { status: string }>(result: R) => {
  if (result.status !== "ok") throw new Error(`expected ok, got ${result.status}`);
  return result as Extract<R, { status: "ok" }>;
};

async function workspace(slug: string) {
  const org = await createOrg(db, slug);
  const owner = await createMember(db, org.id, "owner");
  await setRole(db, owner.id, "owner");
  const ana = await createMember(db, org.id, "ana");
  const ben = await createMember(db, org.id, "ben");
  return { org, owner, ana, ben };
}

const calendarRow = async (id: string) =>
  (await db.select().from(calendarTasks).where(eq(calendarTasks.id, id)))[0];

const titles = (listed: { tasks: { title: string }[] }) => listed.tasks.map((t) => t.title);

test("a private task is its owner's alone: no teammate, owner or admin sees or changes it", async () => {
  const { owner, ana, ben } = await workspace("tasks-private");
  await setRole(db, ben.id, "admin");
  const mine = forMember(db, ana.id).calendar;
  const task = ok(await mine.createTask({ title: "Call the dentist" })).task;
  expect(task.record).toBeNull();
  expect([task.ownerMemberId, task.assigneeMemberId]).toEqual([ana.id, ana.id]);
  expect(titles(ok(await mine.tasks()))).toEqual(["Call the dentist"]);

  for (const other of [owner.id, ben.id]) {
    const cal = forMember(db, other).calendar;
    expect(titles(ok(await cal.tasks()))).toEqual([]);
    expect((await cal.task(task.id)).status).toBe("not_found");
    expect((await cal.updateTask(task.id, { title: "Mine now" })).status).toBe("not_found");
    expect((await cal.deleteTask(task.id)).status).toBe("not_found");
  }
  expect(ok(await mine.task(task.id)).task.title).toBe("Call the dentist");
});

test("a Personal space keeps its person's tasks", async () => {
  const person = await createPerson(db, `solo-${crypto.randomUUID()}@example.test`);
  const orgId = await ensurePersonalSpace(db, person.id);
  const [member] = await db.select().from(members).where(eq(members.organizationId, orgId));
  const cal = forMember(db, member!.id).calendar;
  const made = ok(await cal.createTask({ title: "Renew passport" })).task;
  const done = ok(await cal.updateTask(made.id, { done: true })).task;
  expect(done.completedAt).not.toBeNull();
  expect(titles(ok(await cal.tasks({ status: "done" })))).toEqual(["Renew passport"]);
});

test("a workspace's only owner keeps their tasks when a leave Better Auth will refuse runs the hooks", async () => {
  const { org, owner } = await workspace("tasks-sole-owner");
  const own = ok(await forMember(db, owner.id).calendar.createTask({ title: "Payroll" })).task;
  await releaseCalendarTasks(db, { orgId: org.id, memberId: owner.id });
  expect(await calendarRow(own.id)).toMatchObject({ ownerMemberId: owner.id });
});

test("a change waiting on another to the same task builds on it, not on what it read before", async () => {
  const { ana, ben } = await workspace("tasks-race");
  const calendar = forMember(db, ana.id).calendar;
  const task = ok(await calendar.createTask({ title: "Ship" })).task;

  const locked = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  const first = db.transaction(async (tx) => {
    await tx.select().from(calendarTasks).where(eq(calendarTasks.id, task.id)).for("update");
    locked.resolve();
    await held.promise;
    await tx
      .update(calendarTasks)
      .set({ completedAt: new Date(), completedByMemberId: ben.id })
      .where(eq(calendarTasks.id, task.id));
  });
  await locked.promise;
  let finished = false;
  const second = calendar
    .updateTask(task.id, { title: "Ship it" })
    .finally(() => (finished = true));
  try {
    await untilLockWaiters(db, 1, () => finished);
  } finally {
    held.resolve();
    await first;
  }
  ok(await second);
  expect(await calendarRow(task.id)).toMatchObject({
    title: "Ship it",
    completedByMemberId: ben.id,
  });
});
