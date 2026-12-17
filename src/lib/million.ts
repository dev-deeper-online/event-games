/** The Million Challenge state machine. The server owns it; `now` is always the server's clock, passed in so tests can set it. */
import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import settings from "../../content/million.json";
import questionBanks from "../../content/sc-johnson-question-banks.json";
import { contentCheck } from "./content";
import { db, transaction } from "./db";
import { isPlayer, type Role } from "./protocol/roles";
import type { MillionQuestion, MillionRound } from "./protocol/million";
import type { Refusal } from "./refusal";

const content = { ...settings, questions: questionBanks.millionChallenge };
export { content as millionContent };

const roundQuestionMix = [
  { difficulty: "easy-medium", count: 3 },
  { difficulty: "hard", count: 2 },
];

/** Throws when the content file would produce a broken round. Runs on import, so a mistake fails the build. */
export function checkContent({
  questionsPerRound, prizes, pauseSeconds, countdownSeconds = 3, abandonSeconds = 60, questions,
}: typeof content) {
  const check = contentCheck("million.json");
  const amount = (value: number) => Number.isFinite(value) && value >= 0;

  check(
    questionsPerRound === roundQuestionMix.reduce((total, { count }) => total + count, 0),
    "questionsPerRound must match the difficulty counts",
  );
  check(
    Array.isArray(prizes) && prizes.length === questionsPerRound &&
      prizes.every((prize) => Number.isInteger(prize) && prize > 0),
    "prizes needs one positive whole number per question in a round",
  );
  check(amount(pauseSeconds), "pauseSeconds must be zero or more");
  check(amount(countdownSeconds), "countdownSeconds must be zero or more");
  check(amount(abandonSeconds), "abandonSeconds must be zero or more");
  check(new Set(questions.map((question) => question.prompt)).size === questions.length, "every prompt must be different");
  for (const { prompt, choices, answer, difficulty } of questions) {
    check(typeof prompt === "string" && prompt.trim() !== "", "every question needs a prompt");
    check(roundQuestionMix.some((group) => group.difficulty === difficulty), `"${prompt}" needs a valid difficulty`);
    check(Array.isArray(choices) && choices.length >= 2 && choices.every((choice) => typeof choice === "string" && choice.trim() !== ""),
      `"${prompt}" needs at least two choices, none of them blank`);
    check(
      Number.isInteger(answer) && answer >= 0 && answer < choices.length,
      `"${prompt}" needs an answer between 0 and ${choices.length - 1}`,
    );
  }
  for (const { difficulty, count } of roundQuestionMix) {
    check(questions.filter((question) => question.difficulty === difficulty).length >= count,
      `the ${difficulty} pool needs at least ${count} questions`);
  }
}
checkContent(content);

export const countdownMs = () => (content.countdownSeconds ?? 3) * 1000;

function draw<T>(items: readonly T[], count: number) {
  const pool = [...items];
  return Array.from({ length: count }, () => pool.splice(randomInt(pool.length), 1)[0]);
}

/** Runs in the caller's transaction with the player's device locked. The first question opens after the countdown. */
export async function startMillionRound(
  client: PoolClient,
  sessionId: string,
  playerId: string,
  playerName: string,
  now: number,
) {
  const {
    rows: [round],
  } = await client.query<{ id: string }>(
    `insert into million_rounds (session_id, player_name, prizes, player_device_id)
     values ($1, $2, $3, $4) returning id`,
    [sessionId, playerName, content.prizes, playerId],
  );
  const drawn = roundQuestionMix.flatMap(({ difficulty, count }) =>
    draw(content.questions.filter((question) => question.difficulty === difficulty), count),
  );
  const questions = drawn.map(({ prompt, choices, answer }, index) => ({
    position: index + 1, prompt, choices, correct_choice: answer, prize: content.prizes[index],
  }));
  await client.query(
    `insert into million_questions (round_id, position, prompt, choices, correct_choice, prize, opens_at)
     select $1::uuid, position, prompt, choices, correct_choice, prize, case when position = 1 then $3::timestamptz end
     from jsonb_to_recordset($2::jsonb) as question
       (position integer, prompt text, choices text[], correct_choice integer, prize integer)`,
    [round.id, JSON.stringify(questions), new Date(now + countdownMs())],
  );
}

type QuestionRow = {
  id: string;
  player_name: string;
  total: number;
  completed_at: Date | null;
  prizes: number[];
  position: number;
  prompt: string;
  choices: string[];
  prize: number;
  opens_at: Date;
  answered_at: Date | null;
  player_choice: number | null;
  correct_choice: number;
};

/** A player's active round or a guest's latest completed round at `now`. */
export async function millionFor(sessionId: string, role: Role, deviceId: string, now: number): Promise<MillionRound | null> {
  if (role === "display") return null;
  // One statement, so the round and its questions are read as of the same moment.
  const {
    rows: [latest, previous],
  } = await db.query<QuestionRow>(
    `with latest_round as (
       select id, player_name, total, completed_at, prizes from million_rounds
       where session_id = $1 and player_device_id = $2 and (completed_at is not null) = $3
       order by round_number desc limit 1
     )
     select m.id, m.player_name, m.total, m.completed_at, m.prizes,
       q.position, q.prompt, q.choices, q.prize, q.opens_at, q.answered_at, q.player_choice, q.correct_choice
     from latest_round m
     join million_questions q on q.round_id = m.id and q.opens_at is not null
     order by q.position desc limit 2`,
    [sessionId, deviceId, role === "guest"],
  );
  if (!latest) return null;
  const base = { id: latest.id, playerName: latest.player_name, total: latest.total, prizes: latest.prizes, questionCount: latest.prizes.length };

  // Between questions the newest one is scheduled but not open yet, so the closed one before it still shows.
  const waitMs = latest.opens_at.getTime() - now;
  const shown = previous && waitMs > 0 ? previous : latest;
  // Nothing before the first question has opened: the countdown. The questions stay hidden until then.
  if (!previous && waitMs > 0) return { ...base, phase: "countdown", startsInMs: waitMs };

  const question: MillionQuestion = { number: shown.position, prompt: shown.prompt, choices: shown.choices, prize: shown.prize };
  const correct = shown.player_choice === shown.correct_choice;
  const result = { correct, awarded: correct ? shown.prize : 0 };
  if (latest.completed_at) {
    const answeredAt = shown.answered_at ?? latest.completed_at;
    const feedbackRemainingMs = Math.max(0, answeredAt.getTime() + content.pauseSeconds * 1000 - now);
    return { ...base, phase: "complete", question, result, feedbackRemainingMs };
  }
  if (shown.answered_at) return { ...base, phase: "closed", question, result, nextInMs: Math.max(0, waitMs) };
  return { ...base, phase: "open", question, canAnswer: isPlayer(role) };
}

const notOpen: Refusal = { error: "This question is no longer open.", status: 409 };

/**
 * Accepts or refuses one tap. `receivedAt` is when it reached the server, which is what it is answered on.
 * The tap that seals an open question wins: the seal update only commits while `answered_at` is still null,
 * so a duplicate or a stale tap reads the sealed state and is refused, and a prize is never awarded twice.
 */
export async function submitMillionAnswer(
  { sessionId, role, deviceId }: { sessionId: string; role: Role; deviceId: string },
  roundId: string,
  question: number,
  choice: number,
  receivedAt: number,
): Promise<Refusal | { completed: boolean }> {
  if (!isPlayer(role)) return notOpen;

  return transaction(async (client) => {
    // Ready and answers both lock the device first, so they only wait on requests from the same device.
    const { rows: [device] } = await client.query<{ role: Role }>(
      "select role from devices where id = $1 and session_id = $2 for update",
      [deviceId, sessionId],
    );
    if (!device || !isPlayer(device.role)) return notOpen;

    const { rows: [round] } = await client.query<{ completed_at: Date | null }>(
      "select completed_at from million_rounds where session_id = $1 and id = $2 and player_device_id = $3 for update",
      [sessionId, roundId, deviceId],
    );
    if (!round) {
      return { error: "This round has ended or belongs to another player.", status: 409 };
    }
    if (round.completed_at) return { error: "This round has ended.", status: 409 };

    const {
      rows: [open],
    } = await client.query<{ position: number; choice_count: number; prize: number; correct_choice: number; opens_at: Date }>(
      `select position, cardinality(choices) as choice_count, prize, correct_choice, opens_at
       from million_questions where round_id = $1 and opens_at is not null and answered_at is null
       order by position desc limit 1`,
      [roundId],
    );
    if (!open || open.position !== question || open.opens_at.getTime() > receivedAt) return notOpen;
    if (choice < 0 || choice >= open.choice_count) return { error: "That choice does not exist.", status: 400 };

    const correct = choice === open.correct_choice;
    const sealed = await client.query(
      "update million_questions set answered_at = $3, player_choice = $2 where round_id = $1 and position = $4 and answered_at is null",
      [roundId, choice, new Date(receivedAt), question],
    );
    if (!sealed.rowCount) return notOpen;

    const { rowCount: hasNext } = await client.query(
      "update million_questions set opens_at = $3 where round_id = $1 and position = $2",
      [roundId, question + 1, new Date(receivedAt + content.pauseSeconds * 1000)],
    );
    const completed = !hasNext;
    // Only the tap that sealed the question can award the prize.
    await client.query(
      "update million_rounds set total = total + $2, completed_at = case when $3 then now() else completed_at end where id = $1",
      [roundId, correct ? open.prize : 0, completed],
    );
    if (completed) {
      await client.query("update devices set role = 'guest', ready_at = null where id = $1", [deviceId]);
    }
    return { completed };
  });
}
