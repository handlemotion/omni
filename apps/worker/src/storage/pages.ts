import { type StorageListResponse, storagePageQuerySchema } from "@omni/contracts";
import { Hono } from "hono";
import type { AppEnv } from "../context.ts";
import { decodeCursor, encodeCursor } from "../cursor.ts";
import { zValidator } from "../validator.ts";
import { wireNode } from "./core.ts";
import { listCursor, memberStorage, refused } from "./http.ts";

export const pages = new Hono<AppEnv>().get(
  "/spaces/:id",
  zValidator("query", storagePageQuerySchema),
  async (c) => {
    const { cursor, limit } = c.req.valid("query");
    const listed = await memberStorage(c).listPages(c.req.param("id"), {
      cursor: decodeCursor(cursor, listCursor),
      limit,
    });
    if (listed.status !== "ok") return refused(c, listed.status);
    return c.json({
      folder: null,
      nodes: listed.nodes.map(wireNode),
      nextCursor: encodeCursor(listed.nextCursor),
    } satisfies StorageListResponse);
  },
);
