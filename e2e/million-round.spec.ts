// Drives the server's Million Challenge interface with a controlled clock, against the real database.
import { expect, test } from "@playwright/test";
import { db } from "../src/lib/db";
import { checkContent, countdownMs, millionContent as content, submitMillionAnswer } from "../src/lib/million";
import type { MillionRound } from "../src/lib/protocol/snapshot";
import { authenticate, createSession, joinSession, markReady, snapshotFor, type Device } from "../src/lib/sessions";
import { bearer, newToken } from "./station";

const start = Date.parse("2026-01-01T12:00:00Z");
const pause = content.pauseSeconds * 1000;
const countdown = countdownMs();
const prizes = content.prizes;
const fullTotal = prizes.reduce((total, prize) => total + prize, 0);

/** The zero-based choice of a drawn question, looked up the way a device would: by prompt. */
const choiceFor = (prompt: string, wrong = false) => {
  const question = content.questions.find((candidate) => candidate.prompt === prompt)!;
  return wrong ? (question.answer + 1) % question.choices.length : question.answer;
};

/** Asserts the round is in `phase` and narrows the type, so the phase's fields are available. */
function phase<T extends MillionRound["phase"]>(view: MillionRound, phase: T): Extract<MillionRound, { phase: T }> {
  expect(view.phase).toBe(phase);
  return view as Extract<MillionRound, { phase: T }>;
}

/** A Million Challenge station with one Ready player, so the first question opens at `start`. */
async function stationed(name = "Amira") {
  const { code, token } = await createSession("million");
  const display = await authenticate(new Request("http://test", { headers: { authorization: `Bearer ${token}` } }));
  if (!display) throw new Error("Could not authenticate the fixture display");

  const seatToken = newToken();
  if (await joinSession(code, name, seatToken)) throw new Error("Could not seat the player");
  const playerDevice = await authenticate(new Request("http://test", { headers: bearer(seatToken) }));
  if (!playerDevice) throw new Error("Could not authenticate the fixture player");
  expect(await markReady(playerDevice, start - countdown)).toBeNull();

  // A phone that reloads picks up its fresh role, which a finished round turns into guest.
  const reloadPlayer = async () => {
    const reloaded = await authenticate(new Request("http://test", { headers: bearer(seatToken) }));
    if (!reloaded) throw new Error("Could not re-authenticate the fixture player");
    return { ...reloaded, token: seatToken };
  };

  const round = (device: Device, now: number) => snapshotFor(device, now).then((view) => view.millionRound as MillionRound);
  const answer = (device: Device, roundId: string, question: number, choice: number, at: number) =>
    submitMillionAnswer(device, roundId, question, choice, at);

  return { code, display, player: { ...playerDevice, token: seatToken }, reloadPlayer, round, answer };
}
type Station = Awaited<ReturnType<typeof stationed>>;

/** Answers out every question, right or wrong per `wrongNumbers`; returns totals and the reloaded player. */
async function playThrough(s: Station, wrongNumbers: number[], at = start) {
  const { reloadPlayer, round, answer } = s;
  let player = s.player;
  const totals: number[] = [];
  let atNow = at;
  for (let number = 1; number <= content.questionsPerRound; number++) {
    const open = phase(await round(player, atNow), "open");
    expect(open.question.number).toBe(number);
    const done = number === content.questionsPerRound;
    const result = await answer(player, open.id, number, choiceFor(open.question.prompt, wrongNumbers.includes(number)), atNow);
    expect(result).toEqual({ completed: done });
    if (done) player = await reloadPlayer();
    totals.push(phase(await round(player, atNow + 1), done ? "complete" : "closed").total);
    atNow += pause;
  }
  return { at: atNow, totals, player };
}

test("five correct answers award one million and place the completed round on the event leaderboard", async () => {
  const s = await stationed();
  const { round } = s;

  expect(await round(s.player, start - 1)).toMatchObject({ phase: "countdown", playerName: "Amira", total: 0 });
  const { at, player } = await playThrough(s, []);
  const complete = phase(await round(player, at), "complete");
  const justAnswered = phase(await round(player, at - pause + 1), "complete");
  expect(fullTotal).toBe(1_000_000);
  expect(complete.total).toBe(fullTotal);
  expect(complete.question).toMatchObject({ number: content.questionsPerRound, prize: prizes[4] });
  expect(complete.result).toMatchObject({ correct: true, awarded: prizes[4] });
  expect(justAnswered.feedbackRemainingMs).toBe(Math.max(0, pause - 1));
  expect(complete.feedbackRemainingMs).toBe(0);
  const { token } = await createSession("million");
  const viewer = await authenticate(new Request("http://test", { headers: bearer(token) }));
  if (!viewer) throw new Error("Could not authenticate the leaderboard viewer");
  try {
    expect((await snapshotFor(viewer, at)).leaderboard).toContainEqual({
      id: complete.id, name: "Amira", score: fullTotal, rank: 1,
    });
    expect((await snapshotFor(player, at)).leaderboard).toBeUndefined();
  } finally {
    await db.query("delete from sessions where id = $1", [viewer.sessionId]);
  }
});

test("a round that misses some questions keeps going and pays only the correct ones", async () => {
  const s = await stationed("Bilal");
  const { round } = s;

  // Questions 2 and 5 miss, so the round pays q1 + q3 + q4 = 100k + 200k + 250k = 550k.
  const { at, player } = await playThrough(s, [2, 5]);
  expect((await round(player, at)).total).toBe(prizes[0] + prizes[2] + prizes[3]);
  expect((await round(player, at)).total).toBe(550_000);
});

test("the running total appears in the closed phase after each award", async () => {
  const s = await stationed("Cora");
  const { totals } = await playThrough(s, [2, 3, 4]);
  expect(totals).toEqual([100_000, 100_000, 100_000, 100_000, 350_000]);
});

test("a round draws five distinct questions in position order", async () => {
  const s = await stationed("Dario");
  const { round, answer, player } = s;
  const seen = new Set<string>();
  let at = start;
  for (let number = 1; number <= content.questionsPerRound; number++) {
    const open = phase(await round(player, at), "open");
    expect(open.question.number).toBe(number);
    expect(open.questionCount).toBe(prizes.length);
    seen.add(open.question.prompt);
    await answer(player, open.id, number, choiceFor(open.question.prompt), at);
    at += pause;
  }
  expect(seen.size).toBe(prizes.length);
});

test("a duplicate or stale tap cannot award a prize twice", async () => {
  const s = await stationed("Emad");
  const { round, answer, player } = s;

  const open = phase(await round(player, start), "open");
  const choice = choiceFor(open.question.prompt);
  expect(await answer(player, open.id, 1, choice, start - 1)).toMatchObject({ error: expect.any(String) });

  const raced = await Promise.all([answer(player, open.id, 1, choice, start), answer(player, open.id, 1, choice, start)]);
  expect(raced.filter((result) => "completed" in result)).toHaveLength(1);
  expect(phase(await round(player, start + 1), "closed").total).toBe(prizes[0]);

  // The same device answering the same question again, or the next question early, is refused.
  expect(await answer(player, open.id, 1, choice, start + 1)).toMatchObject({ error: expect.any(String) });
  expect(await answer(player, open.id, 2, choice, start + 1)).toMatchObject({ error: expect.any(String) });
  // A guest cannot answer the round.
  expect(await answer({ ...player, role: "guest" }, open.id, 2, choice, start + pause)).toMatchObject({
    error: expect.any(String),
  });
  expect(phase(await round(player, start + 1), "closed").total).toBe(prizes[0]);
});

test("reloading or reconnecting restores the current round and total", async () => {
  const s = await stationed("Fara");
  const { round, answer, player, display } = s;

  const open = phase(await round(player, start), "open");
  expect(await answer(player, open.id, 1, choiceFor(open.question.prompt), start)).toEqual({ completed: false });

  // A fresh snapshot, what a reload or reconnect fetches, shows the closed question and the running total.
  expect(phase(await round(player, start + 1), "closed")).toMatchObject({ id: open.id, total: prizes[0] });
  expect(phase(await round(display, start + 1), "closed")).toMatchObject({ id: open.id, total: prizes[0] });
  // The display watches the round; it cannot answer it.
  expect(await answer(display, open.id, 1, choiceFor(open.question.prompt), start + pause)).toMatchObject({
    error: expect.any(String),
  });
});

test("when a round ends the seat is free for the next guest and the old phone keeps its result", async () => {
  const s = await stationed("Ghada");
  const { code, display, round } = s;
  const { at, player } = await playThrough(s, []);

  // The finished player's seat is freed, and a new guest uses the same display.
  const nextToken = newToken();
  expect(await joinSession(code, "Hassan", nextToken)).toBeNull();
  const next = await authenticate(new Request("http://test", { headers: bearer(nextToken) }));
  if (!next) throw new Error("Could not authenticate the next guest");
  expect(await markReady(next, at)).toBeNull();
  expect(await round(next, at)).toMatchObject({ phase: "countdown", playerName: "Hassan" });
  expect(await round(display, at)).toMatchObject({ phase: "countdown", playerName: "Hassan" });
  expect(await round(display, at + countdown)).toMatchObject({ phase: "open", question: { number: 1 } });
  expect(await round(next, at + countdown)).toMatchObject({ phase: "open", playerName: "Hassan" });

  // The old guest's reload still shows its own finished round, after the new player's round started.
  expect(phase(await round(player, at + 1), "complete")).toMatchObject({ playerName: "Ghada", total: fullTotal });
});

test("two Ready presses in a row start one round", async () => {
  const { code } = await createSession("million");
  const seatToken = newToken();
  expect(await joinSession(code, "Iman", seatToken)).toBeNull();
  const device = await authenticate(new Request("http://test", { headers: { authorization: `Bearer ${seatToken}` } }));
  if (!device) throw new Error("Could not authenticate the fixture player");

  expect([await markReady(device, start - countdown), await markReady(device, start - countdown)]).toEqual([null, null]);

  const {
    rows: [{ count }],
  } = await db.query<{ count: number }>(
    "select count(*)::int from million_rounds r join sessions s on s.id = r.session_id where s.code = $1",
    [code],
  );
  expect(count).toBe(1);
});

test("content mistakes are reported", () => {
  const [question] = content.questions;
  for (const broken of [
    { ...content, questionsPerRound: content.questions.length + 1 },
    { ...content, questionsPerRound: 0 },
    { ...content, prizes: prizes.slice(0, -1) },
    { ...content, prizes: [...prizes.slice(1), 0] },
    { ...content, pauseSeconds: -1 },
    { ...content, countdownSeconds: -1 },
    { ...content, abandonSeconds: -1 },
    { ...content, questions: [...content.questions, question] },
    { ...content, questions: [{ ...question, answer: question.choices.length }] },
  ]) {
    expect(() => checkContent(broken)).toThrow(/content\/million\.json/);
  }
});
