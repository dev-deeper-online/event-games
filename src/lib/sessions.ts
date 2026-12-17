import { createHash, randomBytes, randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import { millionFor, startMillionRound } from "./million";
import { db, lockSession, transaction } from "./db";
import { isPlayer, type GameType, type Role } from "./protocol/roles";
import type { Snapshot } from "./protocol/snapshot";
import { eventLeaderboard } from "./leaderboard";
import { matchRefreshInMs, quizFor, refreshMatchConnection } from "./quiz";
import type { Refusal } from "./refusal";

// No 0, O, 1 or I: guests read these codes aloud and staff type them.
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const newCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

/** The creating device becomes the session's display. */
export async function createSession(gameType: GameType) {
  const token = randomBytes(32).toString("hex");
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const { rowCount } = await db.query(
      `with session as (
         insert into sessions (code, game_type) values ($1, $2) on conflict (code) do nothing returning id
       )
       insert into devices (session_id, role, token_hash) select id, 'display', $3 from session`,
      [code, gameType, hash(token)],
    );
    if (rowCount) return { code, token };
  }
  throw new Error("Could not find a free join code");
}

type Registration = { id: string; role: Role; name: string | null; ready_at: Date | null };

/** The caller holds the device lock. An existing round keeps its countdown and progress. */
async function ensureMillionRound(
  client: PoolClient,
  sessionId: string,
  player: Registration,
  name: string,
  now: number,
) {
  const { rowCount: active } = await client.query(
    "select 1 from million_rounds where session_id = $1 and player_device_id = $2 and completed_at is null",
    [sessionId, player.id],
  );
  if (active && player.ready_at) return;
  if (!active) await startMillionRound(client, sessionId, player.id, name, now);
  await client.query("update devices set ready_at = $2 where id = $1", [player.id, new Date(now)]);
}

/** A browser can repeat a join with the same token, including after a lost response. */
export async function joinSession(code: string, name: string, token: string): Promise<Refusal | { gameType: GameType }> {
  const { rows: [session] } = await db.query<{ id: string; game_type: GameType }>(
    "select id, game_type from sessions where code = $1",
    [code],
  );
  if (!session) return { error: "No session uses that code.", status: 404 };

  const register = async (client: Pick<PoolClient, "query">) => {
    const { rows: [player] } = await client.query<Registration>(
      `insert into devices (session_id, role, token_hash, name, seated_at)
       values ($1, 'player', $2, $3, now())
       on conflict (token_hash) do update set
         name = excluded.name,
         role = case when devices.role = 'guest' then 'player' else devices.role end,
         ready_at = case when devices.role = 'guest' then null else devices.ready_at end,
         seated_at = case when devices.role = 'guest' then excluded.seated_at else devices.seated_at end
       where devices.session_id = excluded.session_id and devices.role <> 'display'
       returning id, role, name, ready_at`,
      [session.id, hash(token), name],
    );
    return player;
  };

  const player = session.game_type === "million"
    ? await transaction(async (client) => {
      const registered = await register(client);
      if (registered) await ensureMillionRound(client, session.id, registered, name, Date.now());
      return registered;
    })
    : await register(db);
  if (!player) return { error: "That device token cannot join this session.", status: 409 };
  return { gameType: session.game_type };
}

/** Quiz waits for the display to start. Ready also starts a round for previously registered Million players. */
export async function markReady({ sessionId, deviceId, gameType }: Device, now: number): Promise<Refusal | null> {
  return transaction(async (client) => {
    if (gameType === "quiz") await lockSession(client, sessionId);
    const { rows: [me] } = await client.query<Registration>(
      "select id, role, name, ready_at from devices where id = $1 and session_id = $2 for update",
      [deviceId, sessionId],
    );
    if (!me?.name || !isPlayer(me.role)) return { error: "Join the session before you press Ready.", status: 409 };
    if (gameType === "million") {
      await ensureMillionRound(client, sessionId, me, me.name, now);
    } else if (!me.ready_at) {
      await client.query("update devices set ready_at = $2 where id = $1", [deviceId, new Date(now)]);
    }
    return null;
  });
}

export type Device = { sessionId: string; deviceId: string; role: Role; code: string; gameType: GameType };

/** The device that sent this request, or null when its bearer token is missing or unknown. */
export async function authenticate(request: Request): Promise<Device | null> {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const { rows } = await db.query<Device>(
    `select s.id as "sessionId", d.id as "deviceId", d.role, s.code, s.game_type as "gameType"
     from devices d join sessions s on s.id = d.session_id
     where d.token_hash = $1`,
    [hash(token)],
  );
  return rows[0] ?? null;
}

export async function snapshotFor(device: Device, now = Date.now()): Promise<Snapshot> {
  const { sessionId, deviceId, code, gameType } = device;
  const includeLobby = device.role === "display" && gameType === "quiz";
  const { rows: devices } = await db.query<Registration>(
    `select id, role, name, ready_at from devices where session_id = $1 and
       (id = $2 or ($3 and role in ('player', 'player1', 'player2')))
     order by seated_at, id`,
    [sessionId, deviceId, includeLobby],
  );
  const me = devices.find((registration) => registration.id === deviceId);
  const role = me?.role ?? device.role;
  const { match, stopNotice } = gameType === "quiz"
    ? await quizFor(sessionId, role, deviceId, now)
    : { match: null, stopNotice: null };
  const millionRound = gameType === "million" && role !== "display"
    ? await millionFor(sessionId, role, deviceId, now)
    : null;
  const running = !!match && match.phase !== "complete";
  const showLeaderboard = match?.phase === "complete" || (role === "display" && !running);
  const leaderboard = showLeaderboard ? await eventLeaderboard(gameType) : undefined;
  const waitingForQuiz = gameType === "quiz" && (role === "display" || !!me?.ready_at);
  const refreshInMs = running ? matchRefreshInMs() : waitingForQuiz ? 6000 : role === "display" ? 3000 : null;

  return {
    code,
    gameType,
    role,
    match,
    stopNotice,
    refreshInMs,
    leaderboard,
    millionRound,
    me: { name: me?.name ?? null, ready: !!me?.ready_at },
    seats: devices.map(({ id, role, name, ready_at }) => ({ role, deviceIds: [id], name, ready: !!ready_at })),
  };
}

export async function liveSnapshotFor(device: Device, now = Date.now(), { checkIn = true } = {}) {
  const player = checkIn && isPlayer(device.role) ? device.deviceId : undefined;
  const quizChange = device.gameType === "quiz" ? await refreshMatchConnection(device.sessionId, now, player) : null;
  return { snapshot: await snapshotFor(device, now), quizChange, stopped: quizChange === "stopped" };
}
