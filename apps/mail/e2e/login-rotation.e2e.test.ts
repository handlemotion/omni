import { randomBytes } from "node:crypto";
import { parseKeyring } from "@omni/crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { openCredentials, sealCredentials } from "../src/credentials.ts";
import type { MailHost } from "../src/hosting/mail-host.ts";
import { createLoginRotation } from "../src/hosting/rotate-login.ts";
import { createTestDatabase, mailboxesOf, seedMailbox, setCredentials } from "./support/db.ts";
import { logger } from "./support/greenmail.ts";

const keyring = parseKeyring(`k1:${randomBytes(32).toString("base64")}`);
let database: Awaited<ReturnType<typeof createTestDatabase>>;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.teardown();
});

it("revokes the old app password after a swap even when the mailbox fails to reconnect", async () => {
  const { db } = database;
  const { box, orgId } = await seedMailbox(db);
  const login = { user: box.user, imap: box.imap, smtp: box.smtp };
  const credentialsEnc = await sealCredentials(keyring, box.id, { ...login, pass: "old" });
  await setCredentials(db, box.id, credentialsEnc);
  const live = new Set(["old"]);
  const host: MailHost = {
    provider: "purelymail",
    domain: async () => ({ added: true, records: [] }),
    credit: async () => 10,
    async issueLogin() {
      live.add("new");
      return { ...login, pass: "new" };
    },
    async revokeLogin(_address, pass) {
      live.delete(pass);
    },
  };
  const rotation = createLoginRotation({
    db,
    keyring,
    host,
    logger,
    reconnect: () => Promise.reject(new Error("the database went away")),
  });

  expect(await rotation.rotate({ id: box.id, credentialsEnc })).toBe(true);
  rotation.stop();

  expect([...live]).toEqual(["new"]);
  const [row] = await mailboxesOf(db, orgId);
  expect(await openCredentials(keyring, box.id, row!.credentialsEnc)).toMatchObject({
    pass: "new",
  });
});
