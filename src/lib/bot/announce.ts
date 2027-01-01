import { db } from "@/lib/db";

/** Longest announcement the owner can send. The bot checks the same limit before it calls the website. */
export const ANNOUNCE_MAX_CHARS = 1000;

const BATCH = 500;

// Only private chats get announcements. Group announcements are not built yet (see docs/REWARDS.md).
const AUDIENCE = { kind: "private", blocked: false } as const;

export type AnnounceResult = { recipients: number; queued: number };

/**
 * send=false only counts the audience. send=true queues one "announcement" message per private chat in the delivery queue,
 * which the scheduler sends with its existing rate limit, retries and blocked-user handling.
 */
export async function announce({ text, send }: { text: string; send: boolean }, now: Date): Promise<AnnounceResult> {
  if (!send) {
    const recipients = await db.telegramRecipient.count({ where: AUDIENCE });
    return { recipients, queued: 0 };
  }
  const key = `announce-${now.getTime()}`;
  let recipients = 0;
  let queued = 0;
  let after: string | undefined;
  for (;;) {
    const batch = await db.telegramRecipient.findMany({
      where: { ...AUDIENCE, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: "asc" },
      take: BATCH,
      select: { id: true },
    });
    if (batch.length === 0) break;
    recipients += batch.length;
    const { count } = await db.notificationDelivery.createMany({
      data: batch.map((r) => ({ recipientId: r.id, kind: "announcement", key, ref: text, status: "pending" })),
      skipDuplicates: true,
    });
    queued += count;
    after = batch[batch.length - 1].id;
  }
  return { recipients, queued };
}
