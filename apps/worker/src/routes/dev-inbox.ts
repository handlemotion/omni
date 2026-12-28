import {
  addLocation,
  createThread,
  findMailboxByAddress,
  forMember,
  saveMailbox,
  saveTriage,
  setMailboxStatus,
  upsertFolder,
  upsertMessage,
} from "@omni/db";
import type { AppEnv } from "../context.ts";

type Db = AppEnv["Variables"]["db"];

export const DEV_EMAIL = "dev@example.com";
export const DEV_NAME = "Dev";

const THREADS = 140;
const AT_ONCE = 10;

const REPORT_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#111}
a{color:#2563eb;text-decoration:none}
</style></head><body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;border-collapse:collapse">
  <tr><td style="padding:16px 0 12px"><span style="font-size:16px;color:#111">acme</span> <span style="color:#aaa">/</span> <span style="font-size:16px;font-weight:600">app</span></td></tr>
  <tr><td style="padding:8px 0 16px">
    <h1 style="margin:0;font-size:24px;font-weight:600">Weekly report</h1>
    <p style="margin:4px 0 12px;font-size:14px;color:#333">21 December 2026 &ndash; 28 December 2026</p>
    <p style="margin:0;font-size:14px;color:#555">Here&rsquo;s a look at the performance and activity on your <a href="https://example.com/db">app database</a>.</p>
  </td></tr>
  <tr><td style="padding:0 0 10px">
    <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:6px;border-collapse:separate">
      <tr>
        <td style="padding:16px;font-size:14px;font-weight:600">Drop unused index crm_deal_people_person_id_idx <span style="color:#888;font-weight:400">#11</span></td>
        <td style="padding:16px;text-align:right;white-space:nowrap;font-size:13px"><a href="https://example.com/11">View</a></td>
      </tr>
    </table>
  </td></tr>
  <tr><td style="padding:0 0 12px">
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;border-radius:6px">
      <tr><td style="padding:14px 16px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px">select bytes from storage_usage where storage_usage.org_id = $1 for update</td></tr>
      <tr><td style="padding:0 16px 12px;font-size:12px;color:#555">Count: <strong>276</strong> &middot; p99: <strong style="color:#b91c1c">1,455 ms</strong> &middot; Cache hit: <strong>100.0%</strong></td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;

const RECEIPT_HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;background:#fff}
</style></head><body>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%">
    <tr><td style="background:#000;color:#fff;padding:32px 24px">
      <div style="font-size:14px">Uber</div>
      <div style="font-size:28px;font-weight:700;padding-top:16px">Thanks for riding, Dev</div>
    </td></tr>
    <tr><td style="padding:24px;color:#111">
      <div style="font-size:22px;font-weight:700">Total &mdash; &euro;8.15</div>
      <p style="font-size:14px;color:#555;margin:12px 0 0">Trip fare: &euro;7.40 &middot; Wait time: &euro;0.75</p>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;

interface Mail {
  from: string;
  address: string;
  subject: string;
  text: string;
  html?: string;
  lane?: "needs_reply" | "waiting_on_them";
  reply?: string;
}

const mail = (from: string, address: string, subject: string, text: string, more?: Partial<Mail>) =>
  ({
    from,
    address: address.includes(".") ? address : `${address}.example.com`,
    subject,
    text,
    ...more,
  }) satisfies Mail;

const LATEST: Mail[] = [
  mail(
    "PlanetScale",
    "reports@planetscale.com",
    "[acme/app/main] Weekly database report",
    "Weekly report: 21 December 2026 - 28 December 2026",
    { html: REPORT_HTML },
  ),
  mail(
    "Priya Nair",
    "priya@northwind",
    "Can you look at the launch copy?",
    "Hi Dev,\n\nThe launch page copy is ready for a last look. Could you send notes by tomorrow noon?\n\nPriya",
    { lane: "needs_reply" },
  ),
  mail(
    "Uber",
    "noreply@uber.com",
    "Your Friday morning trip with Uber",
    "Thanks for riding, Dev. Total: €8.15",
    { html: RECEIPT_HTML },
  ),
  mail(
    "Tomás Herrera",
    "tomas@lumen",
    "Contract, second draft",
    "Hi Dev,\n\nSecond draft attached, with the payment terms we discussed.\n\nTomás",
    {
      lane: "waiting_on_them",
      reply: "Thanks Tomás. Could you confirm the start date in section 4?\n\nDev",
    },
  ),
  mail(
    "GitHub",
    "notifications@github.com",
    "[acme/app] Fix flaky upload retry (#482)",
    "Lena Fischer requested your review on this pull request.",
  ),
  mail(
    "Airbnb",
    "automated@airbnb.com",
    "Booking confirmed: Lisbon, 14 to 18 January",
    "Your room is booked. Check-in from 15:00, check-out by 11:00.",
  ),
  mail(
    "Lena Fischer",
    "lena@acme",
    "Upload retries: one question",
    "Do we want to cap retries at five, or keep going until the tab closes?\n\nLena",
    { lane: "needs_reply" },
  ),
  mail(
    "Linear",
    "receipts@linear.app",
    "Your receipt from Linear, €24.00",
    "Paid with the card ending 4242. Plan: Team, monthly.",
  ),
  mail(
    "Marco Bellini",
    "marco@home",
    "Dinner on Saturday?",
    "Hi Dev,\n\nWe're doing dinner at ours on Saturday around 8. Want to join?\n\nMarco",
    { lane: "needs_reply" },
  ),
  mail(
    "KLM",
    "noreply@klm.com",
    "Check-in is open for KL 1482",
    "Your flight to Lisbon leaves at 09:35 from gate B12. Choose a seat.",
  ),
  mail(
    "Hana Sato",
    "hana@studio-ito",
    "Logo options, round two",
    "Three directions this time. I lean towards the second one, the spacing holds up at small sizes.\n\nHana",
  ),
  mail(
    "UPS",
    "noreply@ups.com",
    "Out for delivery today",
    "Your parcel arrives between 13:00 and 16:00.",
  ),
  mail(
    "Owen Clarke",
    "owen@brightfield",
    "Intro: Dev and Amara",
    "You two should talk, Amara is building something close to what you described last week.\n\nOwen",
  ),
  mail(
    "Amara Okafor",
    "amara@fieldnotes",
    "Re: Intro: Dev and Amara",
    "Thanks Owen, moving you to bcc. Dev, are you around on Thursday?\n\nAmara",
    { lane: "waiting_on_them", reply: "Thursday at 15:00 works. I'll send an invite.\n\nDev" },
  ),
  mail(
    "Sentry",
    "noreply@sentry.io",
    "Resolved: API latency above 800 ms",
    "The alert cleared after 6 minutes. Peak: 1,120 ms.",
  ),
  mail(
    "City Library",
    "hello@library",
    "Two loans are due on Friday",
    "Renew them online if you need more time.",
  ),
  mail(
    "Sofia Marques",
    "sofia@acme",
    "Offsite: rooms and dates",
    "I have two houses on hold, one near Sintra and one in Ericeira. I need to pick by the end of the week.\n\nSofia",
    { lane: "needs_reply" },
  ),
  mail(
    "Wise",
    "noreply@wise.com",
    "Your December statement is ready",
    "Sign in to read it. We never ask for your password by email.",
  ),
  mail(
    "Smashing Magazine",
    "newsletter@smashingmagazine.com",
    "Quiet interfaces, loud ideas",
    "This week: why density is back, a typeface for timetables, and five readers' home screens.",
  ),
  mail(
    "Jonas Weber",
    "jonas@acme",
    "Handover notes for the billing work",
    "Everything is in the doc. The one open question is proration on yearly plans.\n\nJonas",
  ),
  mail(
    "Eventbrite",
    "orders@eventbrite.com",
    "Your tickets: Night Trains, live",
    "2 tickets, row F, seats 11 and 12. Doors open at 19:30.",
  ),
  mail(
    "Mei Lin",
    "mei@harbor",
    "Numbers for the board deck",
    "The retention chart needs the November cut. Can you export it again?\n\nMei",
    { lane: "needs_reply" },
  ),
  mail(
    "Dr. Alves",
    "clinic@alves",
    "Reminder: appointment on 8 January, 10:15",
    "Reply to this email if you need to move it.",
  ),
  mail(
    "Cloudflare",
    "billing@cloudflare.com",
    "Invoice CF-20417",
    "Amount due: €312.40. We will charge your card on 3 January.",
  ),
  mail(
    "Noah Bennett",
    "noah@home",
    "Photos from the hike",
    "Finally sorted them. The one on the ridge is my favourite.\n\nNoah",
  ),
  mail(
    "Ferry & Co",
    "press@ferry",
    "A question about your talk",
    "Would you be open to a short interview after the conference?",
    { lane: "waiting_on_them", reply: "Happy to. Which day suits you?\n\nDev" },
  ),
];

const REGULARS: ((week: number) => Mail)[] = [
  (week) =>
    mail(
      "Smashing Magazine",
      "newsletter@smashingmagazine.com",
      `Issue ${212 - week}: ${["Grids that bend", "The case for borders", "Small type, big rooms", "Colour after dark"][week % 4]}`,
      "Six links, one long read and a poster worth printing.",
    ),
  (week) =>
    mail(
      "GitHub",
      "notifications@github.com",
      `[acme/app] ${["Speed up the thread list", "Bump the date library", "Retry failed webhooks", "Tidy the settings form"][week % 4]} (#${470 - week * 3})`,
      "Merged into main by Lena Fischer.",
    ),
  (week) =>
    mail(
      "Lena Fischer",
      "lena@acme",
      [
        "Notes from today's sync",
        "Can we drop the old importer?",
        "Draft for the changelog",
        "Pairing tomorrow?",
      ][week % 4] ?? "Notes",
      "Short version: we ship the smaller change first and look at the rest after.\n\nLena",
    ),
  (week) =>
    mail(
      "Uber",
      "noreply@uber.com",
      `Your trip with Uber, €${(6 + week * 0.85).toFixed(2)}`,
      "Thanks for riding, Dev.",
      { html: RECEIPT_HTML },
    ),
  (week) =>
    mail(
      "PlanetScale",
      "reports@planetscale.com",
      "[acme/app/main] Weekly database report",
      `${276 + week * 12} slow queries, ${week % 3} new recommendations.`,
      { html: REPORT_HTML },
    ),
  (week) =>
    mail(
      "Sofia Marques",
      "sofia@acme",
      [
        "Team lunch on Thursday",
        "New starter next Monday",
        "Office closed on Friday",
        "Travel policy, updated",
      ][week % 4] ?? "Update",
      "Details are in the calendar event. Shout if anything clashes.\n\nSofia",
    ),
  (week) =>
    mail(
      "UPS",
      "noreply@ups.com",
      `Delivered: parcel 1Z-${88120 - week * 41}`,
      "Left with a neighbour.",
    ),
  (week) =>
    mail(
      "Sentry",
      "noreply@sentry.io",
      [
        "Resolved: queue backlog",
        "Certificate renews in 14 days",
        "Weekly uptime: 99.98%",
        "Resolved: error rate above 1%",
      ][week % 4] ?? "Resolved",
      "Nothing for you to do.",
    ),
  (week) =>
    mail(
      "Cloudflare",
      "billing@cloudflare.com",
      `Invoice CF-${20380 - week * 37}`,
      `Paid: €${(298 - week * 3.6).toFixed(2)}.`,
    ),
  (week) =>
    mail(
      "Marco Bellini",
      "marco@home",
      ["Football on Sunday", "That bread recipe", "Keys are under the pot", "Film night?"][
        week % 4
      ] ?? "Hello",
      "Let me know!\n\nMarco",
    ),
];

const SPAM: Mail[] = [
  mail(
    "Prize Desk",
    "win@prize-desk",
    "You have been selected!!!",
    "Claim your reward in the next 24 hours.",
  ),
  mail(
    "Account Team",
    "secure@acc0unt",
    "Your mailbox is almost full",
    "Confirm your details to keep receiving mail.",
  ),
  mail(
    "Grow Fast",
    "sales@growfast",
    "10,000 followers by Monday",
    "Limited offer, reply YES to start.",
  ),
  mail(
    "Lucky Loans",
    "offers@luckyloans",
    "Pre-approved: up to €50,000",
    "No checks. No questions.",
  ),
];

const inboxMail = Array.from({ length: THREADS }, (_, i) => {
  const week = Math.floor((i - LATEST.length) / REGULARS.length);
  return LATEST[i] ?? REGULARS[i % REGULARS.length]?.(week);
}).filter((item) => item !== undefined);

const minutesAgo = (i: number) => 5 + i * 50 + i * i * 10 + ((i * 37) % 29);

/** Fills the dev workspace's inbox, Sent and Spam with a few months of invented mail, once. */
export async function seedMockInboxIfEmpty(
  db: Db,
  bucket: R2Bucket,
  org: { orgId: string; memberId: string },
) {
  const { orgId, memberId } = org;
  const existing = await forMember(db, memberId).listThreads({ view: "inbox", limit: 1 });
  if (existing.length > 0) return;

  let mailboxId = await findMailboxByAddress(db, orgId, DEV_EMAIL);
  if (!mailboxId) {
    mailboxId = crypto.randomUUID();
    await saveMailbox(db, {
      id: mailboxId,
      orgId,
      address: DEV_EMAIL,
      kind: "personal",
      provider: "imap",
      credentialsEnc: "",
      ownerMemberId: memberId,
    });
    await setMailboxStatus(db, mailboxId, "disabled");
  }
  const box = { orgId, mailboxId };
  const folder = (path: string, role: "inbox" | "sent" | "junk") =>
    upsertFolder(db, {
      ...box,
      path,
      role,
      uidvalidity: 1_700_000_000,
      uidnext: THREADS + 1,
      highestModseq: null,
    });
  const inbox = await folder("INBOX", "inbox");
  const sent = await folder("Sent", "sent");
  const junk = await folder("Junk", "junk");
  const now = Date.now();
  const me = { name: DEV_NAME, address: DEV_EMAIL };

  const store = async (input: {
    key: string;
    uid: number;
    folderId: string;
    threadId: string;
    subject: string;
    from: { name: string; address: string };
    to: { name: string; address: string };
    text: string;
    html?: string | undefined;
    sentAt: Date;
    seen: boolean;
  }) => {
    const htmlR2Key = input.html ? `${orgId}/${mailboxId}/html/dev-mock-${input.key}.html` : null;
    if (htmlR2Key && input.html) {
      await bucket.put(htmlR2Key, input.html, {
        httpMetadata: { contentType: "text/html; charset=utf-8" },
      });
    }
    const { id } = await upsertMessage(db, {
      ...box,
      threadId: input.threadId,
      folderId: input.folderId,
      imapUid: input.uid,
      messageIdHeader: `<dev-mock-${input.key}@omni-dev.test>`,
      subject: input.subject,
      fromAddress: input.from.address,
      fromName: input.from.name,
      to: [input.to],
      sentAt: input.sentAt,
      cleanText: input.text,
      htmlR2Key,
    });
    await addLocation(db, {
      ...box,
      folderId: input.folderId,
      uid: input.uid,
      messageId: id,
      flags: input.seen ? ["\\Seen"] : [],
      modseq: null,
    });
    return id;
  };

  const seed = async (item: Mail, i: number, place: { key: string; folderId: string }) => {
    const sentAt = new Date(now - minutesAgo(i) * 60_000);
    const threadId = await createThread(db, {
      ...box,
      subjectKey: item.subject.toLowerCase(),
      lastMessageAt: sentAt,
    });
    const sender = { name: item.from, address: item.address };
    const common = { uid: i + 1, threadId, subject: item.subject };
    let messageId = await store({
      ...common,
      key: `${place.key}-${i + 1}`,
      folderId: place.folderId,
      from: sender,
      to: me,
      text: item.text,
      html: item.html,
      sentAt: item.reply ? new Date(sentAt.getTime() - 40 * 60_000) : sentAt,
      seen: !!item.reply || (i % 4 !== 1 && item.lane !== "needs_reply") || i > 40,
    });
    if (item.reply) {
      messageId = await store({
        ...common,
        key: `sent-${i + 1}`,
        folderId: sent.id,
        from: me,
        to: sender,
        text: item.reply,
        sentAt,
        seen: true,
      });
    }
    if (item.lane)
      await saveTriage(db, threadId, { bucket: item.lane, confidence: 0.98, messageId });
  };

  for (let at = 0; at < inboxMail.length; at += AT_ONCE) {
    await Promise.all(
      inboxMail
        .slice(at, at + AT_ONCE)
        .map((item, n) => seed(item, at + n, { key: "inbox", folderId: inbox.id })),
    );
  }
  await Promise.all(
    SPAM.map((item, i) => seed(item, i * 6 + 2, { key: "junk", folderId: junk.id })),
  );
}
