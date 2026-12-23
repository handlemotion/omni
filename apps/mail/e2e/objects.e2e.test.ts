import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createS3Store, transferTimeoutMs } from "../src/objects.ts";
import { createTestBucket } from "./support/objects.ts";

let silent: Server;
let dir: string;

beforeAll(async () => {
  silent = createServer(() => {});
  await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
  dir = await mkdtemp(join(tmpdir(), "omni-objects-"));
});

afterAll(async () => {
  silent.closeAllConnections();
  await new Promise((resolve) => silent.close(resolve));
  await rm(dir, { recursive: true });
});

it("gives up on an object store that accepts a request and never answers", async () => {
  const { options } = await createTestBucket();
  const path = join(dir, "raw.eml");
  await writeFile(path, "raw");
  const store = createS3Store({
    ...options,
    endpoint: `http://127.0.0.1:${(silent.address() as AddressInfo).port}`,
    timeoutMs: () => 200,
  });
  await expect(store.put("a", "body", "text/plain")).rejects.toThrow(/timeout/i);
  await expect(store.putFile("b", { path, size: 3 }, "message/rfc822")).rejects.toThrow(/timeout/i);
  await expect(store.get("c")).rejects.toThrow(/timeout/i);
});

it("stores and reads back an object well inside its time, which grows with its size", async () => {
  const { objects } = await createTestBucket();
  await objects.put("kept", "hello", "text/plain");
  expect(new TextDecoder().decode((await objects.get("kept")) ?? undefined)).toBe("hello");
  const mb = 1024 * 1024;
  expect(transferTimeoutMs(25 * mb)).toBeGreaterThan(transferTimeoutMs(mb));
  expect(transferTimeoutMs(25 * mb)).toBeLessThan(3 * 60_000);
});
