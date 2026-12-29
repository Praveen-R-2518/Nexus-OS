import "server-only";

/**
 * Generic IMAP fetch + intake-payload builder for the mailbox poller.
 *
 * Sibling of `lib/gmail/backfill.ts`, but provider-agnostic: it pulls new INBOX messages over IMAP
 * (imapflow) and parses MIME with mailparser, then shapes each into the SAME canonical payload the
 * Gmail path emits — except `__source: "email"` so the normalizer tags the conversation as a
 * generic mailbox (`source: "email"`) rather than Gmail.
 *
 * `mailboxMessageToIntakePayload` is a pure function (no network) so the payload shape is unit
 * testable; `fetchMailboxMessages` is the injectable network boundary the poller stubs in tests.
 */

import { createHash } from "node:crypto";
import { resolveMailboxDestination } from "./destination";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { MailboxEndpoint } from "@/lib/mailbox/credentials";

/** Canonical inbound payload — mirrors GmailIntakePayload with a distinct `__source`. */
export interface EmailIntakePayload {
  __source: "email";
  subject: string;
  from: { text: string };
  to: string;
  textPlain: string;
  threadId: string;
  date: string;
  headers: {
    "message-id": string;
    subject: string;
    from: string;
    to: string;
  };
}

/** Provider-neutral intermediate produced by the IMAP fetch, consumed by the pure builder. */
export interface MailboxMessage {
  uid: number;
  messageId: string | null;
  subject: string;
  from: string;
  textPlain: string;
  references: string[];
  inReplyTo: string | null;
  date: string;
  deliveredAt?: string;
  host: string;
}

function stripAngle(value: string): string {
  return value.replace(/[<>]/g, "").trim();
}

/**
 * Build the canonical intake payload from a fetched IMAP message. `threadId` prefers the References
 * root (RFC-5322 thread root), then In-Reply-To, then the message's own Message-ID — exactly the
 * generic-email keys the n8n normalizer's `threadKey` already understands. Returns null only when a
 * message is unusable (no Message-ID and no synthesizable id).
 */
export function mailboxMessageToIntakePayload(
  message: MailboxMessage,
  destinationEmail: string,
): EmailIntakePayload | null {
  const subject = (message.subject || "").trim() || "(no subject)";
  const from = (message.from || "").trim() || "unknown@unknown";
  const messageId =
    (message.messageId && message.messageId.trim()) ||
    `<mailbox-${message.uid}@${message.host}>`;

  const threadRoot =
    (message.references[0] && stripAngle(message.references[0])) ||
    (message.inReplyTo && stripAngle(message.inReplyTo)) ||
    stripAngle(messageId) ||
    String(message.uid);

  const textPlain = (message.textPlain || "").trim() || subject;

  return {
    __source: "email",
    subject,
    from: { text: from },
    to: destinationEmail,
    textPlain,
    threadId: threadRoot,
    date: message.date,
    headers: {
      "message-id": messageId,
      subject,
      from,
      to: destinationEmail,
    },
  };
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v)).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

/**
 * Connect to a mailbox over IMAP, fetch INBOX messages received since `sinceIso` (capped at `max`,
 * newest first), and return provider-neutral `MailboxMessage`s. Always logs out. Throws on
 * connection/auth failure so the poller records `last_sync_error` and moves to the next mailbox.
 */
export async function fetchMailboxMessages(
  endpoint: MailboxEndpoint,
  opts: { sinceIso: string; max: number },
): Promise<MailboxMessage[]> {
  const { client } = await secureImapClient(endpoint);
  client.on("error", () => client.close());

  const since = new Date(opts.sinceIso);
  const results: MailboxMessage[] = [];

  let lock;
  try {
    await client.connect();
    lock = await client.getMailboxLock("INBOX", { readOnly: true });
    const found = await client.search({ since }, { uid: true });
    const uids = (Array.isArray(found) ? found : [])
      .slice(-Math.max(1, opts.max)); // newest `max` uids

    if (uids.length > 0) {
      for await (const msg of client.fetch(
        uids,
        { source: true, envelope: true, internalDate: true },
        { uid: true },
      )) {
        const source = msg.source;
        if (!source) continue;
        results.push(await parseMailboxMessage(msg, source, endpoint.host));
      }
    }
  } finally {
    lock?.release();
    client.close();
  }

  return results;
}

type FetchedMail = {
  uid: number;
  envelope?: { from?: Array<{ name?: string; address?: string }>; messageId?: string; subject?: string };
  internalDate?: string | Date;
};

async function parseMailboxMessage(msg: FetchedMail, source: Buffer, host: string): Promise<MailboxMessage> {
  const parsed = await simpleParser(source);
  const date = parsed.date instanceof Date && !Number.isNaN(parsed.date.getTime())
    ? parsed.date : msg.internalDate instanceof Date ? msg.internalDate : new Date();
  const delivered = msg.internalDate ? new Date(msg.internalDate) : null;
  const sender = msg.envelope?.from?.[0];
  return {
    uid: msg.uid,
    messageId: parsed.messageId ?? msg.envelope?.messageId ?? null,
    subject: parsed.subject ?? msg.envelope?.subject ?? "",
    from: parsed.from?.text ?? (sender ? `${sender.name ?? ""} <${sender.address ?? ""}>`.trim() : ""),
    textPlain: parsed.text ?? "",
    references: asStringArray(parsed.references),
    inReplyTo: parsed.inReplyTo ?? null,
    date: date.toISOString(),
    deliveredAt: delivered && Number.isFinite(delivered.getTime()) ? delivered.toISOString() : undefined,
    host,
  };
}

async function secureImapClient(endpoint: MailboxEndpoint) {
  const { address, hostname } = await resolveMailboxDestination(endpoint.host, endpoint.port);
  return { hostname, client: new ImapFlow({
    host: address, servername: hostname, port: endpoint.port, secure: endpoint.tls,
    doSTARTTLS: endpoint.tls ? undefined : true,
    tls: { rejectUnauthorized: true },
    auth: { user: endpoint.user, pass: endpoint.pass }, logger: false, disableAutoIdle: true,
    connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 12_000,
    maxLineLength: 1024 * 1024, maxLiteralSize: 8 * 1024 * 1024,
  }) };
}

export async function verifyMailboxImap(endpoint: MailboxEndpoint) {
  const { client } = await secureImapClient(endpoint);
  const onError = () => client.close();
  client.on("error", onError);
  const timeout = setTimeout(onError, 12_000);
  try {
    await client.connect();
  } finally {
    clearTimeout(timeout);
    client.close();
  }
}

export async function fetchNativeMailboxPage(
  endpoint: MailboxEndpoint,
  opts: { validity: string | null; lastUid: number; recoverySince: string | null; now: number; signal: AbortSignal },
) {
  const { hostname, client } = await secureImapClient(endpoint);
  opts.signal.throwIfAborted();
  const abort = () => client.close();
  client.on("error", abort);
  opts.signal.addEventListener("abort", abort, { once: true });
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const mailbox = client.mailbox;
      if (!mailbox || !mailbox.uidValidity || !Number.isSafeInteger(mailbox.uidNext) || mailbox.uidNext < 1) {
        throw new Error("mailbox_checkpoint_unavailable");
      }
      const validity = String(mailbox.uidValidity);
      const sameMailbox = validity === opts.validity;
      const previousUid = sameMailbox ? opts.lastUid : 0;
      const recoverySince = sameMailbox ? opts.recoverySince : new Date(opts.now - 86_400_000).toISOString();
      const upper = mailbox.uidNext - 1;
      if (upper < previousUid) throw new Error("mailbox_checkpoint_invalid");
      const search = upper > previousUid ? await client.search({
        uid: `${previousUid + 1}:${upper}`,
        ...(recoverySince ? { since: new Date(recoverySince) } : {}),
      }, { uid: true }) : [];
      if (!Array.isArray(search)) throw new Error("mailbox_search_failed");

      const found = search.filter((uid) => uid > previousUid && uid <= upper).sort((a, b) => a - b);
      const ids = [...new Set(found)].slice(0, 10);
      const messages: MailboxMessage[] = [];
      if (ids.length) {
        for await (const msg of client.fetch(ids, { source: true, envelope: true, internalDate: true }, { uid: true })) {
          opts.signal.throwIfAborted();
          if (!msg.source || !ids.includes(msg.uid)) throw new Error("mailbox_message_unavailable");
          const message = await parseMailboxMessage(msg, msg.source, hostname);
          message.messageId ||= `<mime-${createHash("sha256").update(msg.source).digest("hex")}@nexus.local>`;
          messages.push(message);
        }
        // A UID may have been expunged between SEARCH and FETCH. Confirm before advancing.
        if (messages.length !== ids.length) {
          const refound = await client.search({ uid: ids.join(",") }, { uid: true });
          if (!Array.isArray(refound) || refound.some((uid) => !messages.some((msg) => msg.uid === uid))) {
            throw new Error("mailbox_message_unavailable");
          }
        }
      }
      const hasMore = found.length > ids.length;
      return { validity, messages, lastUid: hasMore ? ids[ids.length - 1] : upper, recoverySince: hasMore ? recoverySince : null };
    } finally {
      lock.release();
    }
  } finally {
    opts.signal.removeEventListener("abort", abort);
    client.close();
  }
}
