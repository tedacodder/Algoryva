// Guess the Tag, the mini-game for private chats. The website holds the answers, and the round state travels inside the buttons
// (callback data is limited to 64 bytes), so play needs no database. Stats and leaderboards are a later step.
import { SiteError } from "./site.js";
import * as T from "./texts.js";

const LIVES = 3;
const COLUMNS = 2;
const EXPIRED = "⌛ That game has expired. Send /guess to start a new one.";

const esc = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const bar = (found, total) => "▰".repeat(found) + "▱".repeat(Math.max(0, total - found));
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
const modeName = (mode) => (mode === "c" ? "Classic" : "Time Attack");

export const MENU = {
  text: [
    "🎮 <b>GUESS THE TAG</b>",
    "",
    "You get a real Codeforces problem with its tags hidden. Pick the tags that belong to it.",
    "",
    "🧠 <b>Classic</b>: 3 lives. Find every tag.",
    "⏱ <b>Time Attack</b>: 60 seconds. Clear as many problems as you can.",
  ].join("\n"),
  markup: {
    inline_keyboard: [[
      { text: "🧠 Classic", callback_data: "gs:c" },
      { text: "⏱ Time Attack", callback_data: "gs:t" },
    ]],
  },
};

function banner(view) {
  switch (view.feedback) {
    case "start":
      return "Good luck. Find every hidden tag.";
    case "correct":
      return [
        `✅ <b>CORRECT!</b> You found: <b>${esc(view.tapped)}</b>`,
        `${view.combo > 1 ? `🔥 Combo: ${view.combo}x   ` : ""}⭐ ${signed(view.delta)} pts`,
        view.remaining === 1 ? "One more tag remains!" : "",
      ].filter(Boolean).join("\n");
    case "wrong":
      return view.mode === "c"
        ? `❌ <b>Not quite!</b>\n❤️ Lives remaining: ${view.lives}/${LIVES}\nKeep thinking!`
        : `❌ <b>Not quite!</b> ${signed(view.delta)} pts\nKeep thinking!`;
    case "repeat":
      return "↩️ You already tried that one.";
    case "round_clear":
      return `🎉 <b>ROUND CLEAR!</b> ${signed(view.delta)} pts. New problem:`;
    default:
      return "";
  }
}

function buttonFor(option, index, payload, active) {
  if (active && option.status === "open") return { text: option.label, callback_data: `g:${index}:${payload}` };
  const mark = { found: "✅ ", wrong: "❌ ", missed: "👀 " }[option.status] ?? "";
  return { text: `${mark}${option.label}`, callback_data: "gx" };
}

function gridOf(view, payload, active) {
  const rows = [];
  view.options.forEach((option, index) => {
    const cell = buttonFor(option, index, payload, active);
    if (index % COLUMNS === 0) rows.push([cell]);
    else rows[rows.length - 1].push(cell);
  });
  return rows;
}

function renderPlaying(view, payload) {
  const vitals = view.mode === "c"
    ? `❤️ Lives ${view.lives}/${LIVES}   🔥 Combo ${view.combo}x   ⭐ ${view.score} pts`
    : `⏱ ${view.timeLeft}s left   🔥 Combo ${view.combo}x   ⭐ ${view.score} pts`;
  const text = [
    `🎮 <b>GUESS THE TAG</b> · ${modeName(view.mode)}`,
    "",
    banner(view),
    "",
    `🏷 Rating <b>${view.rating}</b> · the problem name stays hidden until the round ends`,
    ...(view.hint ? [`💡 Hint: ${esc(view.hint)}`] : []),
    "",
    "Which tags belong to this problem?",
    `Tags found ${view.found}/${view.total} ${bar(view.found, view.total)}`,
    vitals,
  ].join("\n");
  const rows = gridOf(view, payload, true);
  rows.push([{ text: "🚪 Quit", callback_data: "gq" }]);
  return { text, markup: { inline_keyboard: rows } };
}

function renderFinished(view) {
  const headline = view.state === "won"
    ? (view.perfect ? "🏆 <b>PERFECT ROUND!</b> Every tag, no mistakes." : "🏆 <b>ALL TAGS FOUND!</b>")
    : view.state === "lost"
      ? "💔 <b>Out of lives.</b> The tags you missed are marked 👀."
      : "⏱ <b>Time's up!</b>";
  const text = [
    `🎮 <b>GUESS THE TAG</b> · ${modeName(view.mode)}`,
    "",
    headline,
    "",
    `<b>${esc(view.title)}</b> · rating ${view.rating}`,
    `<a href="${esc(view.url)}">Read problem</a>`,
    "",
    `⭐ Score: ${view.score} pts`,
    `🎯 Accuracy: ${view.accuracy}% (${view.correct}/${view.attempts})`,
  ].join("\n");
  const rows = gridOf(view, "", false);
  rows.push([
    { text: "🔁 Play again", callback_data: `gs:${view.mode}` },
    { text: "🏠 Menu", callback_data: "gq" },
  ]);
  return { text, markup: { inline_keyboard: rows } };
}

/** The message and buttons for one game state. Unfound tags stay hidden until the game is over. */
export function renderGame(view, payload) {
  return view.state === "playing" ? renderPlaying(view, payload) : renderFinished(view);
}

function toast(view) {
  switch (view.feedback) {
    case "correct":
      return `✅ Correct! ${signed(view.delta)}`;
    case "wrong":
      return view.mode === "c" ? `❌ Not quite! Lives ${view.lives}/${LIVES}` : `❌ Not quite! ${signed(view.delta)} pts`;
    case "repeat":
      return "You already tried that one.";
    case "round_clear":
      return "🎉 Round clear!";
    case "finished":
      return view.state === "won" ? "🏆 All tags found!" : view.state === "lost" ? "💔 Out of lives." : "⏱ Time's up!";
    default:
      return "";
  }
}

function gameError(error) {
  if (error instanceof SiteError && error.code === "game_expired") return EXPIRED;
  if (error instanceof SiteError) return T.errorText(error.code);
  console.error("game error:", error?.name ?? "unknown");
  return T.GENERIC;
}

/** Registers /guess and its buttons. Every tap edits the same message, so an old keyboard is never shown again. */
export function registerGame(bot, site, { isPrivate }) {
  const show = async (ctx, { text, markup }) => {
    const options = { parse_mode: "HTML", link_preview_options: { is_disabled: true }, reply_markup: markup };
    if (!ctx.callbackQuery) return ctx.reply(text, options);
    try {
      return await ctx.editMessageText(text, options);
    } catch (error) {
      if (String(error?.description ?? error?.message ?? "").includes("message is not modified")) return undefined;
      return ctx.reply(text, options);
    }
  };
  const answer = (ctx, text = "", extra = {}) => ctx.answerCallbackQuery({ text, ...extra }).catch(() => undefined);

  bot.command("guess", (ctx) => {
    if (!isPrivate(ctx)) return ctx.reply("🎮 Guess the Tag is played in a private chat with me. Message me and send /guess.");
    return show(ctx, MENU);
  });

  bot.callbackQuery("gq", async (ctx) => {
    await answer(ctx);
    return show(ctx, MENU);
  });

  bot.callbackQuery(/^gs:([ct])$/, async (ctx) => {
    try {
      const { payload, view } = await site.gameRound({ mode: ctx.match[1] });
      await answer(ctx);
      return show(ctx, renderGame(view, payload));
    } catch (error) {
      return answer(ctx, gameError(error), { show_alert: true });
    }
  });

  bot.callbackQuery(/^g:(\d):(.+)$/, async (ctx) => {
    try {
      const { payload, view } = await site.gameTap({ payload: ctx.match[2], index: Number(ctx.match[1]) });
      await answer(ctx, toast(view));
      return show(ctx, renderGame(view, payload));
    } catch (error) {
      if (error instanceof SiteError && error.code === "game_expired") {
        await answer(ctx, "This game has expired.", { show_alert: true });
        return show(ctx, { text: EXPIRED, markup: MENU.markup });
      }
      return answer(ctx, gameError(error), { show_alert: true });
    }
  });

  bot.callbackQuery("gx", (ctx) => answer(ctx));
}

export { gameError };
