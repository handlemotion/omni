import { WORKSPACE_HEADER } from "@omni/contracts/headers";
import { placeForAddress, schema } from "@omni/db";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  grant,
  signIn,
  startMailServiceEndpoint,
  startWorker,
  SYSTEM_MAIL_FROM,
  WEB_ORIGIN,
} from "./support.ts";

const CLIENT_ID = "e2e-client.apps.googleusercontent.com";
const REDIRECT_URI = "http://localhost:8787/api/connect/google/callback";
const MICROSOFT_CLIENT_ID = "e2e-microsoft-client-id";
const MICROSOFT_REDIRECT_URI = "http://localhost:8787/api/connect/microsoft/callback";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorker>>;

beforeAll(async () => {
  database = await createTestDatabase();
  mailService = await startMailServiceEndpoint(async ({ path, body }) => {
    if (
      path === "/connect/google/disconnect" ||
      path === "/connect/microsoft/disconnect" ||
      path === "/connect/icloud/disconnect"
    ) {
      return {
        status: 200,
        json: { mailboxId: (JSON.parse(body) as { mailboxId: string }).mailboxId },
      };
    }
    const { code, email, appPassword, orgId, memberId, userId } = JSON.parse(body) as Record<
      string,
      string
    >;
    if (path === "/connect/icloud") {
      if (appPassword === "bad-pass") {
        return { status: 422, json: { error: "IMAP login to imap.mail.me.com failed: bad auth" } };
      }
      return {
        status: 200,
        json: { mailboxId: "mbx_icloud_connected", address: email!, created: true },
      };
    }
    if (path === "/connect/microsoft") {
      if (code === "taken-code") {
        return { status: 409, json: { error: "That Outlook account is connected elsewhere." } };
      }
      return {
        status: 200,
        json: { mailboxId: "mbx_ms_connected", address: "ana@outlook.com", created: true },
      };
    }
    if (code === "personal-code") {
      const place = await placeForAddress(database.db, {
        userId: userId!,
        address: "me@gmail.com",
        orgId,
      });
      if (!place.ok) return { status: 409, json: { error: place.reason } };
      const mailbox = await createMailbox(
        database.db,
        place.orgId,
        `${userId}@gmail.com`,
        "personal",
      );
      await database.db
        .update(schema.mailboxes)
        .set({ provider: "gmail" })
        .where(eq(schema.mailboxes.id, mailbox.id));
      await grant(database.db, place.orgId, mailbox.id, place.memberId);
      return {
        status: 200,
        json: {
          mailboxId: mailbox.id,
          address: mailbox.address,
          created: true,
          orgId: place.orgId,
        },
      };
    }
    if (code === "saving-code") {
      const mailbox = await createMailbox(database.db, orgId!, `${orgId}@gmail.com`, "personal");
      await grant(database.db, orgId!, mailbox.id, memberId!);
      return {
        status: 200,
        json: { mailboxId: mailbox.id, address: mailbox.address, created: true },
      };
    }
    if (code === "taken-code") {
      return { status: 409, json: { error: "That Google account is connected elsewhere." } };
    }
    return {
      status: 200,
      json: { mailboxId: "mbx_connected", address: "ana@gmail.com", created: true },
    };
  });
  worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    vars: {
      GOOGLE_CLIENT_ID: CLIENT_ID,
      MICROSOFT_CLIENT_ID,
      WEB_APP_URL: WEB_ORIGIN,
    },
    secrets: {
      GOOGLE_CLIENT_SECRET: "e2e-google-secret",
      MICROSOFT_CLIENT_SECRET: "e2e-microsoft-secret",
    },
  });
  const system = await createOrg(database.db, "system");
  await createMailbox(database.db, system.id, SYSTEM_MAIL_FROM);
});

afterAll(async () => {
  await worker?.server.close();
  await mailService?.close();
  await database?.teardown();
});

function api(path: string, cookie: string, init: RequestInit = {}) {
  return fetch(new URL(`/api${path}`, worker.url), {
    ...init,
    redirect: "manual",
    headers: { cookie, origin: WEB_ORIGIN, ...(init.headers as Record<string, string>) },
  });
}

async function start(session: string, from?: "onboarding") {
  const query = new URLSearchParams(from ? { return: from } : {}).toString();
  const response = await api(`/connect/google/start${query ? `?${query}` : ""}`, session);
  expect(response.status).toBe(302);
  const consent = new URL(response.headers.get("location")!);
  const flow = response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0]!)
    .find((c) => c.startsWith("omni_google_connect="));
  expect(flow).toBeDefined();
  return { consent, flow: flow! };
}

async function callback(cookie: string, query: Record<string, string>) {
  const response = await api(`/connect/google/callback?${new URLSearchParams(query)}`, cookie);
  expect(response.status).toBe(302);
  return new URL(response.headers.get("location")!);
}

async function signedInMember(email: string) {
  const org = await createOrg(database.db, email.split("@")[0]!);
  const member = await createMember(database.db, org.id, email);
  return { org, member, session: await signIn(worker, database.db, email) };
}

describe("connecting a Google account", () => {
  test("only the browser and member that started it reach the mail service, with the PKCE verifier", async () => {
    const ana = await signedInMember("ana@connect.test");
    const { consent, flow } = await start(ana.session);
    expect(consent.origin + consent.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const params = consent.searchParams;
    expect(params.get("client_id")).toBe(CLIENT_ID);
    expect(params.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(params.get("scope")).toBe("https://mail.google.com/ openid email profile");
    expect(params.get("access_type")).toBe("offline");
    expect(params.get("code_challenge_method")).toBe("S256");
    const state = params.get("state")!;
    expect(state.length).toBeGreaterThanOrEqual(32);

    const before = mailService.requests.length;
    expect((await callback(ana.session, { code: "c-1", state })).searchParams.get("reason")).toBe(
      "expired",
    );
    const withFlow = `${ana.session}; ${flow}`;
    expect(
      (await callback(withFlow, { code: "c-1", state: `${state}x` })).searchParams.get("reason"),
    ).toBe("expired");
    const bob = await signedInMember("bob@connect.test");
    expect(
      (await callback(`${bob.session}; ${flow}`, { code: "c-1", state })).searchParams.get(
        "reason",
      ),
    ).toBe("expired");
    expect(mailService.requests.length).toBe(before);

    const landed = await callback(withFlow, { code: "google-code", state });
    expect(landed.origin + landed.pathname).toBe(`${WEB_ORIGIN}/settings/inboxes`);
    expect(Object.fromEntries(landed.searchParams)).toEqual({
      google: "connected",
      mailboxId: "mbx_connected",
    });
    const [sent] = (await mailService.waitFor(before + 1)).slice(before);
    expect(sent!.path).toBe("/connect/google");
    expect(sent!.verified.ok).toBe(true);
    const body = JSON.parse(sent!.body) as Record<string, string>;
    expect(body).toMatchObject({
      orgId: ana.org.id,
      memberId: ana.member.id,
      code: "google-code",
      redirectUri: REDIRECT_URI,
    });
    expect(createHash("sha256").update(body.codeVerifier!).digest("base64url")).toBe(
      params.get("code_challenge"),
    );
  });

  test("a flow the desktop app starts consents in the browser and finishes in the window", async () => {
    const ana = await signedInMember("desktop@connect.test");
    const started = await api("/connect/google/start?desktop=1", ana.session);
    expect(started.status).toBe(200);
    const consent = new URL(((await started.json()) as { url: string }).url);
    const flow = started.headers
      .getSetCookie()
      .map((c) => c.split(";")[0]!)
      .find((c) => c.startsWith("omni_google_connect="))!;
    expect(flow).toBeDefined();
    const state = consent.searchParams.get("state")!;
    expect(state.startsWith("d.")).toBe(true);

    const before = mailService.requests.length;
    const fromBrowser = await fetch(
      new URL(
        `/api/connect/google/callback?${new URLSearchParams({ code: "google-code", state })}`,
        worker.url,
      ),
      { redirect: "manual" },
    );
    expect(fromBrowser.status).toBe(302);
    const toApp = new URL(fromBrowser.headers.get("location")!);
    expect(`${toApp.protocol}//${toApp.host}`).toBe("omni://open");
    const path = toApp.searchParams.get("path")!;
    expect(mailService.requests.length).toBe(before);

    const inWindow = await api(path.replace(/^\/api/, ""), `${ana.session}; ${flow}`);
    expect(inWindow.status).toBe(302);
    const landed = new URL(inWindow.headers.get("location")!);
    expect(landed.origin + landed.pathname).toBe(`${WEB_ORIGIN}/settings/inboxes`);
    expect(landed.searchParams.get("google")).toBe("connected");
    await mailService.waitFor(before + 1);

    const web = await fetch(
      new URL(`/api/connect/google/callback?code=c&state=web-state`, worker.url),
      { redirect: "manual" },
    );
    expect(web.status).toBe(401);
  });

  test("a kept flow cookie cannot be replayed into unlimited mail service calls", async () => {
    const mallory = await signedInMember("replay@connect.test");
    const { consent, flow } = await start(mallory.session);
    const state = consent.searchParams.get("state")!;
    const before = mailService.requests.length;
    const statuses: number[] = [];
    for (let i = 0; i < 32; i++) {
      const response = await api(
        `/connect/google/callback?${new URLSearchParams({ code: `guess-${i}`, state })}`,
        `${mallory.session}; ${flow}`,
      );
      await response.body?.cancel();
      statuses.push(response.status);
    }
    expect(statuses.at(-1)).toBe(429);
    expect(mailService.requests.length - before).toBeLessThan(30);
  });

  test("a denied consent and an account in use come back as reasons, not errors", async () => {
    const cara = await signedInMember("cara@connect.test");
    const first = await start(cara.session);
    const denied = await callback(`${cara.session}; ${first.flow}`, {
      error: "access_denied",
      state: first.consent.searchParams.get("state")!,
    });
    expect(denied.searchParams.get("reason")).toBe("denied");

    const second = await start(cara.session);
    const taken = await callback(`${cara.session}; ${second.flow}`, {
      code: "taken-code",
      state: second.consent.searchParams.get("state")!,
    });
    expect(Object.fromEntries(taken.searchParams)).toEqual({ google: "error", reason: "in_use" });
  });

  test("started in setup, it returns to setup, and only a connected account lets setup finish", async () => {
    const dee = await signedInMember("dee@connect.test");
    await database.db
      .update(schema.members)
      .set({ role: "owner" })
      .where(eq(schema.members.id, dee.member.id));
    const setup = async () =>
      (
        (await (await api("/onboarding", dee.session)).json()) as {
          organization: { setup: string };
        }
      ).organization.setup;

    const first = await start(dee.session, "onboarding");
    const taken = await callback(`${dee.session}; ${first.flow}`, {
      code: "taken-code",
      state: first.consent.searchParams.get("state")!,
    });
    expect(taken.origin + taken.pathname).toBe(`${WEB_ORIGIN}/onboarding`);
    expect(taken.searchParams.get("reason")).toBe("in_use");
    expect(await setup()).toBe("created");
    expect((await api("/onboarding/complete", dee.session, { method: "POST" })).status).toBe(409);

    const second = await start(dee.session, "onboarding");
    const landed = await callback(`${dee.session}; ${second.flow}`, {
      code: "saving-code",
      state: second.consent.searchParams.get("state")!,
    });
    expect(landed.origin + landed.pathname).toBe(`${WEB_ORIGIN}/onboarding`);
    expect(landed.searchParams.get("google")).toBe("connected");
    expect(await setup()).toBe("mailboxes_created");
    expect((await api("/onboarding/complete", dee.session, { method: "POST" })).status).toBe(200);
  });
});

describe("disconnecting a Google account", () => {
  test("only the member's own Gmail inbox, through the mail service", async () => {
    const dan = await signedInMember("dan@connect.test");
    const gmail = await createMailbox(database.db, dan.org.id, "dan@gmail.com", "personal");
    await database.db
      .update(schema.mailboxes)
      .set({ provider: "gmail" })
      .where(eq(schema.mailboxes.id, gmail.id));
    await grant(database.db, dan.org.id, gmail.id, dan.member.id);
    const shared = await createMailbox(database.db, dan.org.id, "help@dan.test");
    await grant(database.db, dan.org.id, shared.id, dan.member.id);

    const listed = await (await api("/connect/google", dan.session)).json();
    expect(listed).toEqual({
      available: true,
      accounts: [{ mailboxId: gmail.id, address: "dan@gmail.com", status: "active" }],
    });

    const before = mailService.requests.length;
    expect(
      (await api(`/connect/google/${shared.id}`, dan.session, { method: "DELETE" })).status,
    ).toBe(404);
    const eve = await signedInMember("eve@connect.test");
    expect(
      (await api(`/connect/google/${gmail.id}`, eve.session, { method: "DELETE" })).status,
    ).toBe(404);
    expect(mailService.requests.length).toBe(before);

    expect(
      (await api(`/connect/google/${gmail.id}`, dan.session, { method: "DELETE" })).status,
    ).toBe(204);
    const [sent] = (await mailService.waitFor(before + 1)).slice(before);
    expect(sent!.path).toBe("/connect/google/disconnect");
    expect(sent!.verified.ok).toBe(true);
    expect(JSON.parse(sent!.body)).toEqual({
      orgId: dan.org.id,
      memberId: dan.member.id,
      mailboxId: gmail.id,
      userId: dan.member.userId,
    });
  });
});

describe("where a connected account goes", () => {
  test("a gmail.com account lands in the open workspace, not a separate personal space", async () => {
    const eve = await signedInMember("eve@place.test");
    const users = await database.db
      .select({ userId: schema.members.userId })
      .from(schema.members)
      .where(eq(schema.members.id, eve.member.id));
    const userId = users[0]!.userId;

    const setupStep = async () =>
      (
        await database.db
          .select({ step: schema.orgSetup.step })
          .from(schema.orgSetup)
          .where(eq(schema.orgSetup.orgId, eve.org.id))
      )[0]?.step;
    const placed = await start(eve.session);
    const at = mailService.requests.length;
    const landed = await callback(`${eve.session}; ${placed.flow}`, {
      code: "personal-code",
      state: placed.consent.searchParams.get("state")!,
    });
    const [sent] = (await mailService.waitFor(at + 1)).slice(at);
    expect(JSON.parse(sent!.body)).toMatchObject({
      userId,
      orgId: eve.org.id,
      memberId: eve.member.id,
    });
    expect(JSON.parse(sent!.body)).not.toHaveProperty("scopeOrgId");
    expect(Object.fromEntries(landed.searchParams)).toMatchObject({
      google: "connected",
      workspaceId: eve.org.id,
    });
    expect(await setupStep()).toBe("mailboxes_created");

    const listed = await api("/connect/google", eve.session);
    const accounts = ((await listed.json()) as { accounts: { mailboxId: string }[] }).accounts;
    const mailboxId = new URL(landed).searchParams.get("mailboxId")!;
    expect(accounts.map((a) => a.mailboxId)).toContain(mailboxId);
    const disconnectAt = mailService.requests.length;
    const removed = await api(`/connect/google/${mailboxId}`, eve.session, { method: "DELETE" });
    expect(removed.status).toBe(204);
    const [disconnect] = (await mailService.waitFor(disconnectAt + 1)).slice(disconnectAt);
    expect(JSON.parse(disconnect!.body)).toEqual({
      mailboxId,
      userId,
      orgId: eve.org.id,
      memberId: eve.member.id,
    });
  });

  test("an address is placed in the company that locked its domain, if the person is its member", async () => {
    const { db } = database;
    const fay = await signedInMember("fay@place.test");
    const [row] = await db
      .select({ userId: schema.members.userId })
      .from(schema.members)
      .where(eq(schema.members.id, fay.member.id));
    const userId = row!.userId;
    const locked = `fay-${fay.org.id.slice(0, 8)}.test`;
    await db
      .insert(schema.mailDomains)
      .values({ orgId: fay.org.id, domain: locked, provider: "imap" });
    const other = await createOrg(db, "other");
    const otherDomain = `other-${other.id.slice(0, 8)}.test`;
    await db
      .insert(schema.mailDomains)
      .values({ orgId: other.id, domain: otherDomain, provider: "imap" });

    expect(await placeForAddress(db, { userId, address: `fay@${locked}` })).toEqual({
      ok: true,
      orgId: fay.org.id,
      memberId: fay.member.id,
      kind: "company",
    });
    expect(await placeForAddress(db, { userId, address: `fay@${otherDomain}` })).toMatchObject({
      ok: false,
      reason: "not_a_member",
      orgId: other.id,
    });
    const personal = await placeForAddress(db, { userId, address: "fay@gmail.com" });
    expect(personal).toMatchObject({ ok: true, kind: "personal" });
    expect(
      await placeForAddress(db, { userId, address: "fay@gmail.com", scopeOrgId: fay.org.id }),
    ).toMatchObject({ ok: false, reason: "outside_scope" });
  });

  test("connecting from a tab in a second workspace lands in that workspace, not the session's active one", async () => {
    const { db } = database;
    const gus = await signedInMember("gus@two-workspaces.test");
    const [row] = await db
      .select({ userId: schema.members.userId })
      .from(schema.members)
      .where(eq(schema.members.id, gus.member.id));
    const secondOrg = await createOrg(db, "second-ws");
    const [secondMember] = await db
      .insert(schema.members)
      .values({
        id: crypto.randomUUID(),
        organizationId: secondOrg.id,
        userId: row!.userId,
        role: "owner",
        createdAt: new Date(),
      })
      .returning();

    const startRes = await api(
      `/connect/google/start?workspace=${encodeURIComponent(secondOrg.id)}`,
      gus.session,
    );
    expect(startRes.status).toBe(302);
    const consent = new URL(startRes.headers.get("location")!);
    const flow = startRes.headers
      .getSetCookie()
      .map((c) => c.split(";")[0]!)
      .find((c) => c.startsWith("omni_google_connect="));
    expect(flow).toBeDefined();

    const before = mailService.requests.length;
    const landed = await callback(`${gus.session}; ${flow}`, {
      code: "saving-code",
      state: consent.searchParams.get("state")!,
    });
    expect(Object.fromEntries(landed.searchParams)).toMatchObject({ google: "connected" });
    const [request] = (await mailService.waitFor(before + 1)).slice(before);
    expect(JSON.parse(request!.body)).toMatchObject({
      orgId: secondOrg.id,
      memberId: secondMember!.id,
      userId: row!.userId,
    });
  });
});

describe("connecting and disconnecting a Microsoft account", () => {
  test("Microsoft start, callback with PKCE, desktop return, and disconnect match Google", async () => {
    const msUser = await signedInMember("ms@connect.test");
    const startRes = await api("/connect/microsoft/start", msUser.session);
    expect(startRes.status).toBe(302);
    const consent = new URL(startRes.headers.get("location")!);
    expect(consent.origin + consent.pathname).toBe(
      "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    );
    const params = consent.searchParams;
    expect(params.get("client_id")).toBe(MICROSOFT_CLIENT_ID);
    expect(params.get("redirect_uri")).toBe(MICROSOFT_REDIRECT_URI);
    expect(params.get("scope")).toBe(
      "https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access openid email profile",
    );
    expect(params.get("code_challenge_method")).toBe("S256");
    const flow = startRes.headers
      .getSetCookie()
      .map((c) => c.split(";")[0]!)
      .find((c) => c.startsWith("omni_microsoft_connect="))!;
    expect(flow).toBeDefined();
    const state = params.get("state")!;

    const before = mailService.requests.length;
    const cbRes = await api(
      `/connect/microsoft/callback?${new URLSearchParams({ code: "ms-code", state })}`,
      `${msUser.session}; ${flow}`,
    );
    expect(cbRes.status).toBe(302);
    const landed = new URL(cbRes.headers.get("location")!);
    expect(landed.origin + landed.pathname).toBe(`${WEB_ORIGIN}/settings/inboxes`);
    expect(Object.fromEntries(landed.searchParams)).toEqual({
      microsoft: "connected",
      mailboxId: "mbx_ms_connected",
    });
    const [sent] = (await mailService.waitFor(before + 1)).slice(before);
    expect(sent!.path).toBe("/connect/microsoft");
    expect(sent!.verified.ok).toBe(true);
    const body = JSON.parse(sent!.body) as Record<string, string>;
    expect(body).toMatchObject({
      orgId: msUser.org.id,
      memberId: msUser.member.id,
      code: "ms-code",
      redirectUri: MICROSOFT_REDIRECT_URI,
    });
    expect(createHash("sha256").update(body.codeVerifier!).digest("base64url")).toBe(
      params.get("code_challenge"),
    );

    const outlook = await createMailbox(database.db, msUser.org.id, "ms@outlook.com", "personal");
    await database.db
      .update(schema.mailboxes)
      .set({ provider: "microsoft" })
      .where(eq(schema.mailboxes.id, outlook.id));
    await grant(database.db, msUser.org.id, outlook.id, msUser.member.id);

    const listed = await (await api("/connect/microsoft", msUser.session)).json();
    expect(listed).toEqual({
      available: true,
      accounts: [{ mailboxId: outlook.id, address: "ms@outlook.com", status: "active" }],
    });

    const disconnectAt = mailService.requests.length;
    expect(
      (await api(`/connect/microsoft/${outlook.id}`, msUser.session, { method: "DELETE" })).status,
    ).toBe(204);
    const [disconnected] = (await mailService.waitFor(disconnectAt + 1)).slice(disconnectAt);
    expect(disconnected!.path).toBe("/connect/microsoft/disconnect");
    expect(JSON.parse(disconnected!.body)).toEqual({
      orgId: msUser.org.id,
      memberId: msUser.member.id,
      mailboxId: outlook.id,
      userId: msUser.member.userId,
    });
  });
});

describe("connecting and disconnecting an iCloud account", () => {
  test("iCloud connect, error forwarding, listing, and disconnect", async () => {
    const icloudUser = await signedInMember("ic@connect.test");
    const badRes = await api("/connect/icloud", icloudUser.session, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ana@icloud.com", appPassword: "bad-pass" }),
    });
    expect(badRes.status).toBe(422);

    const before = mailService.requests.length;
    const okRes = await api("/connect/icloud", icloudUser.session, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "ana@icloud.com", appPassword: "abcd-efgh-ijkl-mnop" }),
    });
    expect(okRes.status).toBe(201);
    expect(await okRes.json()).toEqual({
      mailboxId: "mbx_icloud_connected",
      address: "ana@icloud.com",
      created: true,
    });
    const [sent] = (await mailService.waitFor(before + 1)).slice(before);
    expect(sent!.path).toBe("/connect/icloud");
    expect(sent!.verified.ok).toBe(true);
    expect(JSON.parse(sent!.body)).toMatchObject({
      orgId: icloudUser.org.id,
      memberId: icloudUser.member.id,
      userId: icloudUser.member.userId,
      email: "ana@icloud.com",
      appPassword: "abcd-efgh-ijkl-mnop",
    });

    const icloudBox = await createMailbox(
      database.db,
      icloudUser.org.id,
      "ana@icloud.com",
      "personal",
    );
    await database.db
      .update(schema.mailboxes)
      .set({ provider: "icloud" })
      .where(eq(schema.mailboxes.id, icloudBox.id));
    await grant(database.db, icloudUser.org.id, icloudBox.id, icloudUser.member.id);

    const listed = await (await api("/connect/icloud", icloudUser.session)).json();
    expect(listed).toEqual({
      available: true,
      accounts: [{ mailboxId: icloudBox.id, address: "ana@icloud.com", status: "active" }],
    });

    const disconnectAt = mailService.requests.length;
    expect(
      (await api(`/connect/icloud/${icloudBox.id}`, icloudUser.session, { method: "DELETE" }))
        .status,
    ).toBe(204);
    const [disconnected] = (await mailService.waitFor(disconnectAt + 1)).slice(disconnectAt);
    expect(disconnected!.path).toBe("/connect/icloud/disconnect");
    expect(JSON.parse(disconnected!.body)).toEqual({
      orgId: icloudUser.org.id,
      memberId: icloudUser.member.id,
      mailboxId: icloudBox.id,
      userId: icloudUser.member.userId,
    });
  });

  test("connected accounts are scoped to their org and move between orgs the owner belongs to", async () => {
    const { db } = database;
    const owner = await signedInMember("mover@connected.test");
    const destOrg = await createOrg(db, "dest-connected");
    await db.insert(schema.members).values({
      id: crypto.randomUUID(),
      organizationId: destOrg.id,
      userId: owner.member.userId,
      role: "member",
      createdAt: new Date(),
    });
    const strangerOrg = await createOrg(db, "stranger-connected");

    const [gmail] = await db
      .insert(schema.mailboxes)
      .values({
        orgId: owner.org.id,
        address: "mover@gmail.com",
        kind: "personal",
        provider: "gmail",
        status: "active",
        credentialsEnc: "enc",
      })
      .returning();
    await db.insert(schema.mailboxAccess).values({
      orgId: owner.org.id,
      mailboxId: gmail!.id,
      memberId: owner.member.id,
      role: "owner",
    });

    const beforeSrc = await (await api("/connect/google", owner.session)).json();
    expect(beforeSrc).toMatchObject({
      accounts: [{ mailboxId: gmail!.id, address: "mover@gmail.com" }],
    });
    const beforeDest = await (
      await api("/connect/google", owner.session, {
        headers: { [WORKSPACE_HEADER]: destOrg.id },
      })
    ).json();
    expect(beforeDest).toMatchObject({ accounts: [] });

    const forbidden = await api(`/connect/${gmail!.id}/transfer`, owner.session, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId: strangerOrg.id }),
    });
    expect(forbidden.status).toBe(403);

    const moved = await api(`/connect/${gmail!.id}/transfer`, owner.session, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ organizationId: destOrg.id }),
    });
    expect(moved.status).toBe(200);
    expect(await moved.json()).toEqual({
      transferred: true,
      mailboxId: gmail!.id,
      organizationId: destOrg.id,
    });

    const afterSrc = await (await api("/connect/google", owner.session)).json();
    expect(afterSrc).toMatchObject({ accounts: [] });
    const afterDest = await (
      await api("/connect/google", owner.session, {
        headers: { [WORKSPACE_HEADER]: destOrg.id },
      })
    ).json();
    expect(afterDest).toMatchObject({
      accounts: [{ mailboxId: gmail!.id, address: "mover@gmail.com" }],
    });
  });
});
