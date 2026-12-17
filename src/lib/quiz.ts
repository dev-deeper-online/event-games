/** The quiz state machine. The server owns it; `now` is always the server's clock, passed in so tests can set it. */
import { randomInt, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import settings from "../../content/quiz.json";
import questionBanks from "../../content/sc-johnson-question-banks.json";
import { contentCheck } from "./content";
import { db, lockSession, transaction } from "./db";
import { isPlayer, type Role } from "./protocol/roles";
import type { Match, Outcome, Snapshot, StopReason } from "./protocol/snapshot";
import type { Refusal } from "./refusal";
import type { Device } from "./sessions";

const content = { ...settings, questions: questionBanks.quiz };
export { content as quizContent };

/** Throws when the content file would produce a broken match. Runs on import, so a mistake fails the build. */
export function checkContent({
  questionsPerMatch, pauseSeconds, disconnectGraceSeconds, countdownSeconds = 3, abandonSeconds = 60, leaderboardSize = 10, scoring, questions,
}: typeof content) {
  const check = contentCheck("quiz.json");
  const amount = (value: unknown) => typeof value === "number" && value >= 0;
  const text = (value: unknown) => typeof value === "string" && value.trim() !== "";

  check(
    Number.isInteger(questionsPerMatch) && questionsPerMatch >= 1 && questionsPerMatch <= questions.length,
    "questionsPerMatch must be a whole number from 1 to the number of questions",
  );
  check(amount(pauseSeconds), "pauseSeconds must be zero or more");
  check(Number.isInteger(disconnectGraceSeconds) && disconnectGraceSeconds > 0, "disconnectGraceSeconds must be a positive whole number");
  check(amount(countdownSeconds), "countdownSeconds must be zero or more");
  check(amount(abandonSeconds), "abandonSeconds must be zero or more");
  check(Number.isInteger(leaderboardSize) && leaderboardSize > 0, "leaderboardSize must be a positive whole number");
  check(
    [scoring.start, scoring.lostPerSecond, scoring.floor].every(amount) &&
      Number.isInteger(scoring.start) &&
      Number.isInteger(scoring.floor) &&
      scoring.floor <= scoring.start,
    "scoring needs whole numbers for start and floor, with floor no higher than start, and lostPerSecond of zero or more",
  );
  check(new Set(questions.map((question) => question.prompt)).size === questions.length, "every prompt must be different");
  for (const { prompt, choices, answer } of questions) {
    check(text(prompt), "every question needs a prompt");
    check(choices.length >= 2 && choices.every(text), `"${prompt}" needs at least two choices, none of them blank`);
    check(
      Number.isInteger(answer) && answer >= 0 && answer < choices.length,
      `"${prompt}" needs an answer between 0 and ${choices.length - 1}`,
    );
  }
}
checkContent(content);

export const countdownMs = () => (content.countdownSeconds ?? 3) * 1000;

export const matchRefreshInMs = () => Math.min(2000, Math.floor(content.disconnectGraceSeconds * 1000 / 3));
// The grace period starts when the next check-in is due.
const connectedUntil = (now: number) => new Date(now + matchRefreshInMs() + content.disconnectGraceSeconds * 1000);
const stopNoticeMs = 5000;
const questionDurationMs = 30_000;
const finalResultDurationMs = 30_000;

const pointsAfter = (elapsedMs: number) => {
  const { start, lostPerSecond, floor } = content.scoring;
  return Math.max(floor, Math.round(start - (lostPerSecond * elapsedMs) / 1000));
};

function draw<T>(items: readonly T[], count: number) {
  const pool = [...items];
  return Array.from({ length: count }, () => pool.splice(randomInt(pool.length), 1)[0]);
}

/** Freezes the current ready roster, then opens the first question after the countdown. */
export async function startGroupMatch({ sessionId, role, gameType }: Device, now: number): Promise<Refusal | null> {
  if (gameType !== "quiz" || role !== "display") return { error: "Only the quiz display can start a match.", status: 403 };

  return transaction(async (client) => {
    await lockSession(client, sessionId);
    const active = await client.query("select 1 from matches where session_id = $1 and completed_at is null", [sessionId]);
    if (active.rowCount) return { error: "A match is already running.", status: 409 };

    const { rows: players } = await client.query<{ id: string; name: string }>(
      `select id, name from devices where session_id = $1
       and role in ('player', 'player1', 'player2') and ready_at is not null and name is not null`,
      [sessionId],
    );
    if (players.length < 2) return { error: "At least two players need to be ready.", status: 409 };

    const { rows: [match] } = await client.query<{ id: string }>(
      "insert into matches (session_id, timed_answers) values ($1, true) returning id",
      [sessionId],
    );
    await client.query(
      `insert into match_players (match_id, player_id, device_id, name)
       select $1, player.id::text, player.id, player.name
       from unnest($2::uuid[], $3::text[]) as player(id, name)`,
      [match.id, players.map(({ id }) => id), players.map(({ name }) => name)],
    );
    await client.query(
      "update sessions set quiz_stop_reason = null, quiz_stopped_at = null where id = $1 and quiz_stopped_at is not null",
      [sessionId],
    );
    for (const [index, question] of draw(content.questions, content.questionsPerMatch).entries()) {
      await client.query(
        `insert into match_questions (match_id, position, prompt, choices, correct_choice, opens_at)
         values ($1, $2, $3, $4, $5, $6)`,
        [match.id, index + 1, question.prompt, question.choices, question.answer, index ? null : new Date(now + countdownMs())],
      );
    }
    return null;
  });
}

export type Submission = { matchId: string; question: number; choice: number; retryId?: string };

const notOpen: Refusal = { error: "That question is not open.", status: 409 };

type Contestant = { player_id: string; device_id: string | null; connected_until: Date | null };

/** Release the frozen roster and leave devices waiting for the next game ready to play. */
const releaseMatchPlayers = (client: PoolClient, matchId: string) =>
  client.query(
    `update devices set role = 'guest', ready_at = null
     from match_players player where player.match_id = $1 and devices.id = player.device_id`,
    [matchId],
  );

async function discardMatch(client: PoolClient, sessionId: string, matchId: string, reason: StopReason, now: number) {
  await releaseMatchPlayers(client, matchId);
  await client.query("delete from matches where id = $1", [matchId]);
  await client.query(
    "update sessions set quiz_stop_reason = $2, quiz_stopped_at = $3 where id = $1",
    [sessionId, reason, new Date(now)],
  );
}

async function lockRunningMatch(client: PoolClient, sessionId: string) {
  // Keep the same lock order as Ready and start.
  await lockSession(client, sessionId);
  const { rows: [match] } = await client.query<{ id: string; timed_answers: boolean }>(
    "select id, timed_answers from matches where session_id = $1 and completed_at is null for update",
    [sessionId],
  );
  if (!match) return null;
  const { rows: contestants } = await client.query<Contestant>(
    "select player_id, device_id, connected_until from match_players where match_id = $1",
    [match.id],
  );
  const legacy = contestants.some(({ player_id }) => player_id === "player1");
  return { ...match, contestants, legacy };
}

const connected = ({ connected_until }: Contestant, now: number) =>
  connected_until === null || connected_until.getTime() > now;

const matchDisconnected = (match: NonNullable<Awaited<ReturnType<typeof lockRunningMatch>>>, now: number) =>
  match.legacy
    ? match.contestants.some((player) => !connected(player, now))
    : match.contestants.every((player) => !connected(player, now));

const allConnectedAnswered = (contestants: Contestant[], lockedOut: string[], now: number) => {
  const answered = new Set(lockedOut);
  return contestants.every((player) => !connected(player, now) || answered.has(player.player_id));
};

async function renewConnection(client: PoolClient, matchId: string, player: Contestant, now: number) {
  const deadline = connectedUntil(now);
  if (player.connected_until && player.connected_until.getTime() >= deadline.getTime() - matchRefreshInMs()) return;
  await client.query(
    "update match_players set connected_until = $3 where match_id = $1 and player_id = $2",
    [matchId, player.player_id, deadline],
  );
  player.connected_until = deadline;
}

export async function stopMatch({ sessionId, role, gameType }: Device, matchId: string, now: number): Promise<Refusal | null> {
  if (gameType !== "quiz" || role !== "display") return { error: "Only the quiz display can stop a match.", status: 403 };

  return transaction(async (client) => {
    const match = await lockRunningMatch(client, sessionId);
    if (match?.id !== matchId) return { error: "That match is no longer running.", status: 409 };
    await discardMatch(client, sessionId, match.id, "display", now);
    return null;
  });
}

type OpenQuestion = {
  position: number;
  choice_count: number;
  correct_choice: number;
  opens_at: Date;
  retry_id: string | null;
  locked_out: string[];
};

async function openQuestion(client: PoolClient, matchId: string) {
  const { rows: [question] } = await client.query<OpenQuestion>(
    `select position, cardinality(choices) as choice_count, correct_choice, opens_at, retry_id, locked_out
     from match_questions where match_id = $1 and opens_at is not null and closed_at is null
     order by position limit 1`,
    [matchId],
  );
  return question;
}

async function closeQuestion(
  client: PoolClient,
  matchId: string,
  position: number,
  lockedOut: string[],
  now: number,
  scorer: string | null,
  points: number,
): Promise<"advanced" | "completed"> {
  await client.query(
    `update match_questions set locked_out = $3, closed_at = $4, scorer = $5, points = $6, retry_id = null
     where match_id = $1 and position = $2`,
    [matchId, position, lockedOut, new Date(now), scorer, points],
  );
  if (scorer) {
    await client.query(
      "update match_players set score = score + $3 where match_id = $1 and player_id = $2",
      [matchId, scorer, points],
    );
  }
  return advanceMatch(client, matchId, position, now);
}

async function closeTimedQuestion(client: PoolClient, matchId: string, position: number, now: number) {
  const closed = await client.query(
    "update match_questions set closed_at = $3 where match_id = $1 and position = $2 and closed_at is null",
    [matchId, position, new Date(now)],
  );
  if (!closed.rowCount) return null;
  await client.query(
    `update match_players player set score = player.score + 1
     from match_answers answer
     where answer.match_id = $1 and answer.position = $2 and answer.correct
       and player.match_id = answer.match_id and player.player_id = answer.player_id`,
    [matchId, position],
  );
  return advanceMatch(client, matchId, position, now);
}

async function advanceMatch(
  client: PoolClient, matchId: string, position: number, now: number,
): Promise<"advanced" | "completed"> {
  const { rowCount: hasNext } = await client.query(
    "update match_questions set opens_at = $3 where match_id = $1 and position = $2",
    [matchId, position + 1, new Date(now + content.pauseSeconds * 1000)],
  );
  if (hasNext) return "advanced";
  await client.query("update matches set completed_at = $2 where id = $1", [matchId, new Date(now)]);
  await releaseMatchPlayers(client, matchId);
  return "completed";
}

export type QuizChange = "stopped" | "advanced" | "completed";

/** Renews the contestant's connection and advances a question when its rules allow. */
export async function refreshMatchConnection(sessionId: string, now: number, deviceId?: string): Promise<QuizChange | null> {
  return transaction(async (client) => {
    const match = await lockRunningMatch(client, sessionId);
    if (!match) return null;
    if (!match.timed_answers) {
      if (matchDisconnected(match, now)) {
        await discardMatch(client, sessionId, match.id, "disconnect", now);
        return "stopped";
      }

      // Old in-flight matches may have no stored deadline. Give those players an initial grace period.
      for (const player of match.contestants) {
        if (!player.connected_until || player.device_id === deviceId) await renewConnection(client, match.id, player, now);
      }
    }

    const question = await openQuestion(client, match.id);
    if (!question || question.opens_at.getTime() > now) return null;
    const timedOut = now - question.opens_at.getTime() >= questionDurationMs;
    if (match.timed_answers) {
      return timedOut ? closeTimedQuestion(client, match.id, question.position, now) : null;
    }
    if ((!match.legacy && timedOut) || allConnectedAnswered(match.contestants, question.locked_out, now)) {
      return closeQuestion(client, match.id, question.position, question.locked_out, now, null, 0);
    }
    return null;
  });
}

/** Accepts one answer per contestant. Timed questions settle at the deadline or when everyone has answered. */
export async function submitAnswer(
  { sessionId, gameType, role, deviceId }: Device,
  { matchId, question, choice, retryId }: Submission,
  receivedAt: number,
): Promise<(Refusal & { change?: QuizChange }) | { completed: boolean; notifyStation?: false }> {
  if (role === "guest") return notOpen;
  if (gameType !== "quiz" || !isPlayer(role)) return { error: "Only quiz players can answer.", status: 403 };

  return transaction(async (client) => {
    // Serialize attempts and closure so the tally includes each accepted answer exactly once.
    const match = await lockRunningMatch(client, sessionId);
    const player = match?.contestants.find((contestant) => contestant.device_id === deviceId);
    if (!match || match.id !== matchId || !player) return notOpen;
    if (!match.timed_answers && matchDisconnected(match, receivedAt)) {
      await discardMatch(client, sessionId, match.id, "disconnect", receivedAt);
      return { ...notOpen, change: "stopped" };
    }

    const open = await openQuestion(client, matchId);
    if (!open || open.position !== question || open.opens_at.getTime() > receivedAt) return notOpen;
    if (match.timed_answers) {
      if (receivedAt - open.opens_at.getTime() >= questionDurationMs) return notOpen;
      if (choice < 0 || choice >= open.choice_count) return { error: "That choice does not exist.", status: 400 };
      const { rowCount } = await client.query(
        `insert into match_answers (match_id, position, player_id, correct, submitted_at)
         values ($1, $2, $3, $4, $5) on conflict (match_id, position, player_id) do nothing`,
        [matchId, question, player.player_id, choice === open.correct_choice, new Date(receivedAt)],
      );
      if (!rowCount) return { error: "You have already answered this question.", status: 409 };
      const { rows: [{ answer_count }] } = await client.query<{ answer_count: number }>(
        "select count(*)::int as answer_count from match_answers where match_id = $1 and position = $2",
        [matchId, question],
      );
      if (answer_count === match.contestants.length) {
        const change = await closeTimedQuestion(client, matchId, question, receivedAt);
        if (change) return { completed: change === "completed" };
      }
      return { completed: false, notifyStation: false as const };
    }
    if (!match.legacy && receivedAt - open.opens_at.getTime() >= questionDurationMs) {
      const change = await closeQuestion(client, matchId, question, open.locked_out, receivedAt, null, 0);
      return { ...notOpen, change };
    }
    if (open.locked_out.includes(player.player_id)) return { error: "You have already answered this question.", status: 409 };
    // Keep the original retry rules for the two-player match that may have been running before this deployment.
    if (match.legacy && (open.retry_id ?? undefined) !== retryId) return { error: "Tap again to use your retry.", status: 409 };
    if (choice < 0 || choice >= open.choice_count) return { error: "That choice does not exist.", status: 400 };

    await renewConnection(client, matchId, player, receivedAt);
    const correct = choice === open.correct_choice;
    const lockedOut = correct ? open.locked_out : [...open.locked_out, player.player_id];
    if (correct || allConnectedAnswered(match.contestants, lockedOut, receivedAt)) {
      const score = correct ? pointsAfter(receivedAt - open.opens_at.getTime()) : 0;
      const change = await closeQuestion(client, matchId, question, lockedOut, receivedAt, correct ? player.player_id : null, score);
      return { completed: change === "completed" };
    }
    await client.query(
      "update match_questions set locked_out = $3, retry_id = $4 where match_id = $1 and position = $2",
      [matchId, question, lockedOut, match.legacy ? randomUUID() : null],
    );
    return { completed: false };
  });
}

type MatchRow = {
  id: string;
  timed_answers: boolean;
  players: Match["players"];
  my_player_id: string | null;
  my_answered: boolean;
  revealed_answers: Outcome[] | null;
  completed_at: Date | null;
  question_count: number;
  position: number;
  prompt: string;
  choices: string[];
  opens_at: Date | null;
  retry_id: string | null;
  locked_out: string[];
  scorer: string | null;
  points: number;
  closed_at: Date | null;
};

/** Reads the display's latest match or the authenticated device's own match without exposing the correct choice. */
export async function quizFor(sessionId: string, role: Role, deviceId: string, now: number): Promise<Pick<Snapshot, "match" | "stopNotice">> {
  const { rows: [latest, previous] } = await db.query<
    MatchRow | { id: null; quiz_stopped_at: Date | null; quiz_stop_reason: StopReason | null }
  >(
    `select s.quiz_stopped_at, s.quiz_stop_reason,
       m.id, m.completed_at, m.timed_answers, roster.players, roster.my_player_id,
       (select count(*)::int from match_questions where match_id = m.id) as question_count,
       q.position, q.prompt, q.choices, q.opens_at, q.closed_at, q.locked_out, q.scorer, q.points, q.retry_id,
       exists (
         select 1 from match_answers answer
         where answer.match_id = m.id and answer.position = q.position and answer.player_id = roster.my_player_id
       ) as my_answered,
       case when m.timed_answers and q.closed_at is not null then (
         select jsonb_agg(jsonb_build_object(
           'id', concat(q.position, '-', answer.player_id), 'player', answer.player_id,
           'kind', case when answer.correct then 'scored' else 'wrong' end,
           'points', answer.correct::int
         ) order by answer.submitted_at, answer.player_id)
         from match_answers answer where answer.match_id = m.id and answer.position = q.position
       ) end as revealed_answers
     from sessions s
     left join lateral (
       select id, completed_at, timed_answers from matches where session_id = s.id and (
         case when $2::uuid is null then s.quiz_stop_reason is null else ($3 or completed_at is null)
           and exists (select 1 from match_players where match_id = matches.id and device_id = $2) end
       ) order by created_at desc limit 1
     ) m on true
     left join lateral (
       select jsonb_object_agg(player_id, jsonb_build_object('name', name, 'score', score)) as players,
         max(player_id) filter (where device_id = $2) as my_player_id
       from match_players where match_id = m.id
     ) roster on true
     left join match_questions q on q.match_id = m.id and q.opens_at is not null
     where s.id = $1 order by q.position desc limit 2`,
    [sessionId, role === "display" ? null : deviceId, role === "guest"],
  );
  if (!latest) return { match: null, stopNotice: null };
  if (latest.id === null) {
    const remainingMs = latest.quiz_stopped_at ? latest.quiz_stopped_at.getTime() + stopNoticeMs - now : 0;
    const stopNotice = latest.quiz_stop_reason && remainingMs > 0 ? { reason: latest.quiz_stop_reason, remainingMs } : null;
    return { match: null, stopNotice };
  }

  if (!latest.opens_at) return { match: null, stopNotice: null };

  // Between questions the next one is scheduled but still hidden.
  const waitMs = latest.opens_at.getTime() - now;
  const shown = previous?.id && waitMs > 0 ? previous : latest;
  const match = {
    id: shown.id,
    players: shown.players,
    ...(shown.my_player_id ? { myPlayerId: shown.my_player_id } : {}),
    ...(shown.timed_answers ? { answerMode: "timed" as const } : {}),
    questionCount: shown.question_count,
  };
  if (!previous?.id && waitMs > 0) return { match: { ...match, phase: "countdown", startsInMs: waitMs }, stopNotice: null };

  const outcomes: Outcome[] = shown.timed_answers ? shown.revealed_answers ?? [] : shown.locked_out.map((player, index) => ({
    id: `${shown.position}-${index}`, player, kind: "wrong",
  }));
  if (!shown.timed_answers && shown.scorer) {
    outcomes.push({ id: `${shown.position}-${outcomes.length}`, player: shown.scorer, kind: "scored", points: shown.points });
  }
  const view = { ...match, question: { number: shown.position, prompt: shown.prompt, choices: shown.choices }, outcomes };
  const result = { scorer: shown.scorer, points: shown.points };
  if (shown.completed_at) {
    const remainingMs = shown.completed_at.getTime() + finalResultDurationMs - now;
    return {
      match: {
        ...view,
        phase: "complete",
        result,
        ...(role === "display" && remainingMs > 0 ? { finalResultRemainingMs: remainingMs } : {}),
      },
      stopNotice: null,
    };
  }
  if (shown.closed_at) return { match: { ...view, phase: "closed", result, nextInMs: waitMs }, stopNotice: null };
  const closesInMs = "player1" in shown.players ? undefined : Math.max(0, questionDurationMs + waitMs);
  const hasAnswered = shown.timed_answers && shown.my_player_id ? shown.my_answered : undefined;
  const canAnswer = isPlayer(role) && !!shown.my_player_id && !hasAnswered && !shown.locked_out.includes(shown.my_player_id) && closesInMs !== 0;
  return {
    match: {
      ...view,
      phase: "open",
      canAnswer,
      ...(hasAnswered !== undefined ? { hasAnswered } : {}),
      ...(closesInMs !== undefined ? { closesInMs } : {}),
      ...(canAnswer && shown.retry_id ? { retryId: shown.retry_id } : {}),
    },
    stopNotice: null,
  };
}
