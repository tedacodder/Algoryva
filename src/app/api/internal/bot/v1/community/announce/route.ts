import { z } from "zod";
import { handle, json } from "@/lib/api/errors";
import { MAX_BODY_SMALL, parseWith } from "@/lib/api/http";
import { limitOrThrow } from "@/lib/api/limits";
import { readSignedJson } from "@/lib/telegram/bot-auth";
import { HOUR } from "@/lib/rate-limit";
import { ANNOUNCE_MAX_CHARS, announce } from "@/lib/bot/announce";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({ text: z.string().trim().min(1).max(ANNOUNCE_MAX_CHARS), send: z.boolean() }).strict();

/** POST /community/announce. Only the bot calls it, and only after it has checked that the sender is the owner. send=false only counts the audience. */
export const POST = handle(async (request) => {
  const { text, send } = parseWith(bodySchema, await readSignedJson(request, MAX_BODY_SMALL));
  await limitOrThrow("bot-announce", 20, HOUR);
  return json(await announce({ text, send }, new Date()));
});
