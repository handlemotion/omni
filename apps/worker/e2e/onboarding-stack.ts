import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { getRequestListener } from "@hono/node-server";
import { parseKeyring } from "@omni/crypto";
import { createOrgWithOwner, schema } from "@omni/db";
import {
  createLogger,
  loadConfig,
  type MailService,
  sealCredentials,
  startService,
} from "@omni/mail";
import { expect } from "vitest";
import { startDnsServer, type DnsServer } from "./dns-server.ts";
import {
  authPost,
  CookieJar,
  createOrg,
  createTestDatabase,
  HMAC_SECRET,
  signIn,
  startWorker,
  SYSTEM_MAIL_FROM,
  WEB_ORIGIN,
} from "./support.ts";

export { waitFor } from "./support.ts";

export const greenmail = {
  host: process.env.GREENMAIL_HOST ?? "localhost",
  imapPort: Number(process.env.GREENMAIL_IMAP_PORT ?? 3143),
  smtpPort: Number(process.env.GREENMAIL_SMTP_PORT ?? 3025),
};

export function login(user: string, pass: string) {
  return {
    user,
    pass,
    imap: { host: greenmail.host, port: greenmail.imapPort, secure: false },
    smtp: { host: greenmail.host, port: greenmail.smtpPort, secure: false },
  };
}

export type OnboardingStack = Awaited<ReturnType<typeof startOnboardingStack>>;

export async function startOnboardingStack(
  options: {
    outboxIntervalMs?: number;
    /** Extra Worker vars and secrets, such as billing's. */
    workerVars?: Record<string, string>;
    workerSecrets?: Record<string, string>;
  } = {},
) {
  const keyringText = `k1:${randomBytes(32).toString("base64")}`;
  const keyring = parseKeyring(keyringText);
  const database = await createTestDatabase();
  const dns: DnsServer = await startDnsServer();
  const system = await createOrg(database.db, "system");
  const systemId = randomUUID();
  await database.db.insert(schema.mailboxes).values({
    id: systemId,
    orgId: system.id,
    address: SYSTEM_MAIL_FROM,
    kind: "shared",
    provider: "imap",
    credentialsEnc: await sealCredentials(keyring, systemId, login(SYSTEM_MAIL_FROM, "unused")),
  });

  let handle: ((req: IncomingMessage, res: ServerResponse) => void) | null = null;
  const mailHttp = createServer((req, res) =>
    handle ? handle(req, res) : res.writeHead(503).end(),
  );
  await new Promise<void>((resolve) => mailHttp.listen(0, "127.0.0.1", resolve));
  const mailServiceUrl = `http://127.0.0.1:${(mailHttp.address() as AddressInfo).port}`;
  const worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl,
    vars: options.workerVars,
    secrets: options.workerSecrets,
  });
  const service: MailService = await startService(
    loadConfig({
      DATABASE_URL: database.url,
      MAIL_CREDENTIALS_KEY: keyringText,
      MAIL_SERVICE_HMAC_SECRET: HMAC_SECRET,
      WORKER_URL: String(worker.url),
      S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://localhost:7070",
      S3_BUCKET: process.env.S3_BUCKET ?? "omni-mail-dev",
      S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID ?? "omni-local",
      S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY ?? "omni-local-secret",
      S3_REGION: process.env.S3_REGION ?? "auto",
      SYNC_INTERVAL_MS: String(60 * 60_000),
      OUTBOX_INTERVAL_MS: String(options.outboxIntervalMs ?? 60 * 60_000),
      MAILBOX_CONCURRENCY: "4",
      DNS_RESOLVERS: dns.address,
      DNS_NAMESERVER_PORT: String(dns.port),
      DNS_TIMEOUT_MS: "1000",
      MAIL_ALLOW_PRIVATE_HOSTS: greenmail.host,
    }),
    createLogger(process.env.E2E_LOG_LEVEL === "debug" ? "debug" : "error"),
  );
  handle = getRequestListener(service.app.fetch);

  async function api(
    jar: CookieJar,
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: unknown,
  ) {
    const headers = { cookie: jar.header, origin: WEB_ORIGIN, "content-type": "application/json" };
    const response = await fetch(
      new URL(`/api${path}`, worker.url),
      method === "GET" ? { headers } : { method, headers, body: JSON.stringify(body ?? {}) },
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  async function signedInOwner() {
    const slug = `home-${randomUUID().slice(0, 8)}`;
    const owner = await createOrgWithOwner(database.db, {
      name: slug,
      slug,
      ownerEmail: `owner@${slug}.test`,
    });
    const jar = new CookieJar();
    await signIn(worker, database.db, `owner@${slug}.test`, jar);
    return { ...owner, email: `owner@${slug}.test`, jar };
  }

  function publishChallenge(body: Record<string, unknown>) {
    const challenge = body.challenge as { name: string; value: string };
    dns.set(challenge.name, "TXT", [challenge.value]);
  }

  async function workspaceWithClaim(claimOptions: { plan?: "team" | "business" } = {}) {
    const owner = await signedInOwner();
    const suffix = randomUUID().slice(0, 8);
    const created = await authPost(worker, owner.jar, "/organization/create", {
      name: "Acme",
      slug: `acme-${suffix}`,
    });
    expect(created.status).toBe(200);
    const orgId = ((await created.json()) as { id: string }).id;
    if (claimOptions.plan) {
      const now = Date.now();
      await database.db.insert(schema.subscriptions).values({
        id: randomUUID(),
        plan: claimOptions.plan,
        orgId,
        status: "active",
        periodStart: new Date(now - 86_400_000),
        periodEnd: new Date(now + 29 * 86_400_000),
        billingInterval: "month",
      });
    }
    const domain = `acme-${suffix}.test`;
    dns.addZone(domain);
    const added = await api(owner.jar, "POST", "/onboarding/domains", {
      domain: `https://ACME-${suffix}.test/`,
    });
    expect(added).toMatchObject({
      status: 200,
      body: {
        domain,
        provider: "imap",
        status: "pending",
        added: false,
        verified: false,
        challenge: {
          type: "TXT",
          name: `_omni-challenge.${domain}`,
          value: expect.stringMatching(/^omni-challenge=/),
          verified: false,
        },
      },
    });
    return {
      ...owner,
      homeOrgId: owner.orgId,
      orgId,
      domain,
      domainId: added.body.id as string,
      claim: added.body,
    };
  }

  async function workspaceWithDomain(domainOptions: { plan?: "team" | "business" } = {}) {
    const workspace = await workspaceWithClaim(domainOptions);
    publishChallenge(workspace.claim);
    const checked = await api(
      workspace.jar,
      "POST",
      `/onboarding/domains/${workspace.domainId}/check`,
    );
    expect(checked).toMatchObject({
      status: 200,
      body: {
        id: workspace.domainId,
        status: "verified",
        added: true,
        verified: true,
        records: [],
      },
    });
    return workspace;
  }

  return {
    database,
    worker,
    service,
    dns,
    keyring,
    mailServiceUrl,
    api,
    signedInOwner,
    publishChallenge,
    workspaceWithClaim,
    workspaceWithDomain,
    async stop() {
      await new Promise((resolve) => mailHttp.close(resolve));
      await service.stop();
      await worker.server.close();
      await dns.close();
      await database.teardown();
    },
  };
}
