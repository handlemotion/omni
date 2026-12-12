import { STORAGE_DOC_TYPE } from "@omni/contracts";
import { afterAll, beforeAll, expect, test } from "vitest";
import { CookieJar } from "./support.ts";
import { startStorageStack, type StorageStack } from "./storage-support.ts";

let stack: StorageStack;
beforeAll(async () => {
  stack = await startStorageStack({});
});
afterAll(() => stack?.stop());

const bytes = (text: string) => new TextEncoder().encode(text);

test("only Wok pages occupy the page listing, Drive lists and finds pages with what is filed under them, and a listed attachment is distinct from an inline image", async () => {
  const org = await stack.company("Page attachments");
  const owner = await stack.member(org.id);
  const other = await stack.member(org.id);
  const { body } = await stack.api(owner.jar, "POST", "/teamspaces", {
    name: "Studio",
    private: true,
  });
  const teamspaceId = body.teamspace.id as string;
  const root = { teamspaceId };
  const page = await stack.upload(
    owner.jar,
    root,
    "Launch brief",
    bytes("Launch brief"),
    STORAGE_DOC_TYPE,
  );
  const markdown = await stack.upload(owner.jar, root, "Old notes.md", bytes("# Old notes"));
  const archive = await stack.api(owner.jar, "POST", "/folders", { ...root, name: "Archive" });
  const list = (query: string) => stack.api(owner.jar, "GET", `/nodes?${query}`);

  expect((await list(`teamspace=${teamspaceId}&type=page&limit=1`)).body).toMatchObject({
    nodes: [{ id: page.id }],
    nextCursor: null,
  });
  expect((await list(`teamspace=${teamspaceId}`)).body.nodes).toHaveLength(3);
  expect((await list(`teamspace=${teamspaceId}&type=drive`)).body.nodes).toMatchObject([
    { name: "Archive" },
    { id: page.id },
    { id: markdown.id },
  ]);

  const bucket = await stack.bucket();
  const { objects } = await bucket.list({ prefix: `orgs/${org.id}/pages/` });
  expect(objects.map(({ key }) => key)).toEqual([`orgs/${org.id}/pages/${page.id}`]);
  expect(await bucket.head(`orgs/${org.id}/${markdown.id}`)).toMatchObject({ size: 11 });
  expect(
    (await stack.api(owner.jar, "GET", "/search?q=launch&library=drive")).body.nodes,
  ).toMatchObject([{ id: page.id }]);
  expect(
    (await stack.api(owner.jar, "GET", "/search?q=launch&library=pages")).body.nodes,
  ).toMatchObject([{ id: page.id }]);

  const pageIndex = (jar: CookieJar) =>
    fetch(new URL(`/api/pages/spaces/${teamspaceId}`, stack.worker.url), {
      headers: { cookie: jar.header },
    });
  expect((await pageIndex(other.jar)).status).toBe(404);
  expect(
    (await stack.api(owner.jar, "PATCH", `/nodes/${page.id}`, { parentId: archive.body.node.id }))
      .status,
  ).toBe(200);
  expect(await (await pageIndex(owner.jar)).json()).toMatchObject({ nodes: [{ id: page.id }] });
  expect((await list(`parent=${archive.body.node.id}&type=drive`)).body.nodes).toMatchObject([
    { id: page.id },
  ]);
  expect((await stack.api(owner.jar, "PATCH", `/nodes/${page.id}`, root)).status).toBe(200);
  const folder = await stack.api(owner.jar, "POST", "/folders", {
    parentId: page.id,
    name: "References",
  });
  expect(folder.status).toBe(201);

  const opened = await stack.api(owner.jar, "POST", "/uploads", {
    parentId: page.id,
    name: "reference.png",
    size: 3,
    mimeType: "image/png",
    pageAttachment: true,
  });
  expect(opened.status).toBe(201);
  const id = opened.body.upload.id as string;
  const part = await stack.putPart(owner.jar, id, 1, bytes("png"));
  expect(part.status).toBe(200);
  await part.body?.cancel();
  for (let attempt = 0; attempt < 2; attempt++) {
    const complete = await stack.api(owner.jar, "POST", `/uploads/${id}/complete`);
    expect(complete.body.node).toMatchObject({ id, parentId: page.id });
  }
  const pasted = await stack.upload(
    owner.jar,
    { parentId: page.id },
    "pasted.png",
    bytes("png"),
    "image/png",
  );
  expect((await list(`parent=${page.id}`)).body.nodes).toMatchObject([
    { name: "References" },
    { name: "reference.png" },
  ]);
  expect((await stack.api(other.jar, "GET", `/nodes?parent=${page.id}`)).status).toBe(404);
  expect((await list(`parent=${page.id}&type=drive`)).body).toMatchObject({
    folder: { inPages: true },
    nodes: [{ name: "References" }, { name: "reference.png" }],
  });
  expect(
    (await stack.api(owner.jar, "GET", "/search?q=reference&library=drive")).body.nodes,
  ).toMatchObject([{ name: "References" }, { name: "reference.png" }]);
  expect((await stack.download(other.jar, id)).status).toBe(404);
  expect(
    (await stack.api(owner.jar, "POST", "/folders", { parentId: markdown.id, name: "No" })).status,
  ).toBe(404);
  expect(
    (await stack.api(owner.jar, "PATCH", `/nodes/${page.id}`, { parentId: folder.body.node.id }))
      .status,
  ).toBe(409);

  const link = await stack.api(owner.jar, "PUT", `/nodes/${page.id}/sharing/link`, {
    linkAccess: "anyone",
  });
  expect(link.status).toBe(200);
  expect(
    (await stack.api(owner.jar, "PUT", `/nodes/${page.id}/sharing/link`, { downloads: false }))
      .status,
  ).toBe(200);
  const share = `/shared/${link.body.sharing.shareId}`;
  const guest = new CookieJar();
  expect((await stack.api(guest, "GET", share)).body).toMatchObject({
    nodes: [{ name: "References" }, { id }],
    canWriteChildren: false,
  });
  expect((await stack.get(guest, `${share}/files/${id}/view`)).status).toBe(403);
  const inline = await stack.get(guest, `${share}/files/${pasted.id}/view`);
  expect(inline.status).toBe(200);
  expect(await inline.text()).toBe("png");

  expect((await stack.api(owner.jar, "DELETE", `/nodes/${page.id}`)).status).toBe(200);
  expect((await list(`parent=${page.id}`)).status).toBe(404);
  expect((await stack.api(owner.jar, "POST", `/nodes/${page.id}/restore`)).status).toBe(200);
  expect((await list(`parent=${page.id}`)).body.nodes).toHaveLength(2);
});
