import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const state = {
    recipients: [] as { id: string; kind: string; blocked: boolean }[],
    rows: [] as { recipientId: string; kind: string; key: string; ref: string; status: string }[],
  };
  const audience = (where: { kind?: string; blocked?: boolean }) =>
    state.recipients.filter((r) => (where.kind === undefined || r.kind === where.kind) && (where.blocked === undefined || r.blocked === where.blocked));
  return { state, audience };
});

vi.mock("@/lib/db", () => ({
  db: {
    telegramRecipient: {
      count: async ({ where }: { where: { kind?: string; blocked?: boolean } }) => h.audience(where).length,
      findMany: async ({ where, take }: { where: { kind?: string; blocked?: boolean; id?: { gt: string } }; take: number }) =>
        h
          .audience(where)
          .filter((r) => !where.id || r.id > where.id.gt)
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, take)
          .map((r) => ({ id: r.id })),
    },
    notificationDelivery: {
      createMany: async ({ data }: { data: typeof h.state.rows }) => {
        h.state.rows.push(...data);
        return { count: data.length };
      },
    },
  },
}));

import { announce } from "@/lib/bot/announce";

const NOW = new Date("2027-01-01T12:00:00Z");

beforeEach(() => {
  h.state.rows = [];
  h.state.recipients = [];
});

describe("announce", () => {
  it("preview counts only unblocked private chats and queues nothing", async () => {
    h.state.recipients = [
      { id: "r1", kind: "private", blocked: false },
      { id: "r2", kind: "private", blocked: true },
      { id: "r3", kind: "group", blocked: false },
    ];
    const result = await announce({ text: "Hello", send: false }, NOW);
    expect(result).toEqual({ recipients: 1, queued: 0 });
    expect(h.state.rows).toHaveLength(0);
  });

  it("send queues one announcement per private chat, skipping groups and blocked chats", async () => {
    h.state.recipients = [
      { id: "r1", kind: "private", blocked: false },
      { id: "r2", kind: "private", blocked: true },
      { id: "r3", kind: "group", blocked: false },
      { id: "r4", kind: "private", blocked: false },
    ];
    const result = await announce({ text: "Back to normal", send: true }, NOW);
    expect(result).toEqual({ recipients: 2, queued: 2 });
    expect(h.state.rows.map((r) => r.recipientId).sort()).toEqual(["r1", "r4"]);
    for (const row of h.state.rows) {
      expect(row.kind).toBe("announcement");
      expect(row.ref).toBe("Back to normal");
      expect(row.status).toBe("pending");
      expect(row.key).toBe(`announce-${NOW.getTime()}`);
    }
  });

  it("walks past the first batch so every recipient gets exactly one message", async () => {
    h.state.recipients = Array.from({ length: 1200 }, (_, i) => ({ id: `r${String(i).padStart(5, "0")}`, kind: "private", blocked: false }));
    const result = await announce({ text: "Hi", send: true }, NOW);
    expect(result).toEqual({ recipients: 1200, queued: 1200 });
    expect(new Set(h.state.rows.map((r) => r.recipientId)).size).toBe(1200);
  });
});
