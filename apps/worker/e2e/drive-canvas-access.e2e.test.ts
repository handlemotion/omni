import { randomUUID } from "node:crypto";
import { applyCanvasOps, CANVAS_TYPE, sceneToJson, type CanvasOp } from "@omni/canvas";
import { afterAll, beforeAll, expect, test } from "vitest";
import { startStorageStack, type Person, type StorageStack } from "./storage-support.ts";
import { CookieJar, WEB_ORIGIN } from "./support.ts";

let stack: StorageStack;
beforeAll(async () => {
  stack = await startStorageStack({
    vars: { WEB_APP_URL: WEB_ORIGIN, RATE_LIMIT_ACTIONS: "off", RATE_LIMIT_STORAGE_LINK: "off" },
  });
}, 120_000);
afterAll(() => stack?.stop());

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const bytes = (text: string) => new TextEncoder().encode(text);

function board(ops: CanvasOp[]) {
  const made = applyCanvasOps({ elements: [] }, ops);
  if (!made.ok) throw new Error(made.error);
  return sceneToJson(made.scene);
}

type Place = { space: "personal" | "shared" } | { teamspaceId: string };

const canvas = (person: Person, place: Place, json: string) =>
  stack.upload(person.jar, place, "Roof repair", bytes(json), CANVAS_TYPE);

test("an image put on a canvas belongs to it: it opens for whoever opens the canvas, and for no one else", async () => {
  const org = await stack.company(`canvas-images-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id);
  const bea = await stack.member(org.id);
  const mine = await canvas(ana, { space: "personal" }, board([]));
  const shared = await canvas(ana, { space: "shared" }, board([]));

  const pasted = await stack.upload(
    ana.jar,
    { parentId: shared.id },
    "pasted.png",
    PNG,
    "image/png",
  );
  expect(pasted.parentId).toBe(shared.id);
  const seen = await stack.download(bea.jar, pasted.id);
  expect(Buffer.from(await seen.arrayBuffer())).toEqual(Buffer.from(PNG));

  const hidden = await stack.upload(
    ana.jar,
    { parentId: mine.id },
    "private.png",
    PNG,
    "image/png",
  );
  expect(hidden.parentId).toBe(mine.id);
  const refused = await stack.download(bea.jar, hidden.id);
  await refused.body?.cancel();
  expect(refused.status).toBe(404);
  const listed = await stack.api(ana.jar, "GET", "/nodes?space=shared");
  expect(listed.body.nodes.map((node: { name: string }) => node.name)).toEqual(["Roof repair"]);
});

test("a view-only link opens a canvas and its images as a page, and still refuses downloads", async () => {
  const org = await stack.company(`canvas-link-${randomUUID().slice(0, 8)}`);
  const ana = await stack.member(org.id, "owner");
  const json = board([{ op: "add", kind: "sticky", text: "Visit Tuesday" }]);
  const made = await canvas(ana, { space: "personal" }, json);
  const image = await stack.upload(ana.jar, { parentId: made.id }, "site.png", PNG, "image/png");
  const set = await stack.api(ana.jar, "PUT", `/nodes/${made.id}/sharing/link`, {
    linkAccess: "anyone",
  });
  const shareId = set.body.sharing.shareId as string;
  await stack.api(ana.jar, "PUT", `/nodes/${made.id}/sharing/link`, { downloads: false });

  const visitor = new CookieJar();
  const page = await stack.get(visitor, `/shared/${shareId}/files/${made.id}/view`);
  expect(page.status).toBe(200);
  expect(await page.text()).toBe(json);
  const picture = await stack.get(visitor, `/shared/${shareId}/files/${image.id}/view`);
  expect(Buffer.from(await picture.arrayBuffer())).toEqual(Buffer.from(PNG));
  const download = await stack.get(visitor, `/shared/${shareId}/files/${made.id}/content`);
  await download.body?.cancel();
  expect(download.status).toBe(403);
});
