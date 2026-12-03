import { randomUUID } from "node:crypto";
import type { StorageNode, StorageUsageBreakdown } from "@omni/contracts";
import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startStorageStack, type StorageStack } from "./storage-support.ts";

let stack: StorageStack;
beforeAll(async () => {
  stack = await startStorageStack({});
});
afterAll(() => stack?.stop());

const bytes = (size: number) => new Uint8Array(size).fill(97);
const names = (nodes: StorageNode[]) => nodes.map((node) => node.name);

async function space(jar: Parameters<StorageStack["api"]>[0], name: string, more = {}) {
  const made = await stack.api(jar, "POST", "/teamspaces", { name, ...more });
  expect(made.status).toBe(201);
  return (made.body.teamspace as { id: string }).id;
}

test("favorites are each member's own, follow Trash, and stay inside their spaces", async () => {
  const org = await stack.company(`fav-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const ben = await stack.member(org.id);
  const team = await space(ana.jar, "Team", { memberIds: [ben.id] });
  const secret = await space(ben.jar, "Secret", { private: true });

  const folder = (
    await stack.api(ana.jar, "POST", "/folders", { name: "Plans", teamspaceId: team })
  ).body.node as StorageNode;
  const inside = await stack.upload(ana.jar, { parentId: folder.id }, "q3.txt", bytes(10));
  const hidden = await stack.upload(ben.jar, { teamspaceId: secret }, "salary.txt", bytes(10));

  expect((await stack.api(ana.jar, "PUT", `/favorites/${folder.id}`)).status).toBe(200);
  expect((await stack.api(ana.jar, "PUT", `/favorites/${inside.id}`)).status).toBe(200);
  expect((await stack.api(ana.jar, "PUT", `/favorites/${inside.id}`)).status).toBe(200);
  expect((await stack.api(ana.jar, "PUT", `/favorites/${hidden.id}`)).status).toBe(404);
  const favorites = async (jar = ana.jar) =>
    names((await stack.api(jar, "GET", "/favorites")).body.nodes);
  expect(await favorites()).toEqual(["Plans", "q3.txt"]);
  expect(await favorites(ben.jar)).toEqual([]);

  expect((await stack.api(ana.jar, "DELETE", `/nodes/${folder.id}`)).status).toBe(200);
  expect(await favorites()).toEqual([]);
  expect((await stack.api(ana.jar, "POST", `/nodes/${folder.id}/restore`)).status).toBe(200);
  expect(await favorites()).toEqual(["Plans", "q3.txt"]);

  expect((await stack.api(ana.jar, "DELETE", `/favorites/${folder.id}`)).status).toBe(204);
  expect((await stack.api(ana.jar, "DELETE", `/favorites/${folder.id}`)).status).toBe(204);
  expect(await favorites()).toEqual(["q3.txt"]);

  expect((await stack.api(ana.jar, "DELETE", `/nodes/${inside.id}`)).status).toBe(200);
  expect((await stack.api(ana.jar, "DELETE", `/nodes/${inside.id}?forever=1`)).status).toBe(204);
  expect(await favorites()).toEqual([]);
  const kept = await stack.db
    .select()
    .from(schema.storageFavorites)
    .where(eq(schema.storageFavorites.memberId, ana.id));
  expect(kept).toEqual([]);
});

test("the breakdown splits the member's bytes by space and kind, Trash apart, and the rest as elsewhere", async () => {
  const org = await stack.company(`use-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const ben = await stack.member(org.id);
  const team = await space(ana.jar, "Team");
  const design = await space(ana.jar, "Design");
  const secret = await space(ben.jar, "Secret", { private: true });

  await stack.upload(ana.jar, { teamspaceId: team }, "brief.pdf", bytes(300), "application/pdf");
  await stack.upload(ana.jar, { teamspaceId: design }, "hero.png", bytes(500), "image/png");
  await stack.upload(ana.jar, { teamspaceId: design }, "cut.mp4", bytes(700), "video/mp4");
  const old = (await stack.api(ana.jar, "POST", "/folders", { name: "Old", teamspaceId: team }))
    .body.node as StorageNode;
  await stack.upload(ana.jar, { parentId: old.id }, "draft.png", bytes(200), "image/png");
  expect((await stack.api(ana.jar, "DELETE", `/nodes/${old.id}`)).status).toBe(200);
  await stack.upload(ben.jar, { teamspaceId: secret }, "salary.txt", bytes(40), "text/plain");

  const answer = await stack.api(ana.jar, "GET", "/usage/breakdown");
  expect(answer.status).toBe(200);
  const usage = answer.body as StorageUsageBreakdown;
  expect(usage.usedBytes).toBe(1740);
  const spaces = Object.fromEntries(usage.spaces.map((s) => [s.teamspaceId, [s.bytes, s.files]]));
  expect(spaces).toEqual({ [team]: [300, 1], [design]: [1200, 2] });
  expect(usage.groups).toEqual([
    { group: "images", bytes: 500, files: 1 },
    { group: "videos", bytes: 700, files: 1 },
    { group: "documents", bytes: 300, files: 1 },
  ]);
  expect([usage.trashBytes, usage.versionBytes, usage.elsewhereBytes]).toEqual([200, 0, 40]);
  expect(names(usage.largest)).toEqual(["cut.mp4", "hero.png", "brief.pdf"]);
});
