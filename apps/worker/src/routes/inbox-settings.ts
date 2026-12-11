import { forMember } from "@omni/db";
import { Hono } from "hono";
import type { AppEnv } from "../context.ts";
import { notFound } from "../errors.ts";

/**
 * What iOS builds from before the helpdesk was removed still read for a shared inbox: its members
 * and tags. Remove once no supported build calls them.
 */
export const inboxSettings = new Hono<AppEnv>()
  .get("/mailboxes/:id/assignees", async (c) => {
    const assignees = await forMember(c.var.db, c.var.member.id).mailboxAssignees(
      c.req.param("id"),
    );
    if (!assignees) notFound();
    return c.json({ assignees });
  })

  .get("/mailboxes/:id/tags", async (c) => {
    const tags = await forMember(c.var.db, c.var.member.id).listTags(c.req.param("id"));
    if (!tags) notFound();
    return c.json({ tags });
  });
