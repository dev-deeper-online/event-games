import content from "../../content/quiz.json";
import { db } from "./db";
import type { GameType } from "./protocol/roles";
import type { LeaderboardEntry } from "./protocol/snapshot";

const finishedEntries = {
  quiz: `select m.id::text || '/' || player.slot as id, player.name, player.score
         from matches m
         join sessions s on s.id = m.session_id
         cross join lateral (values
           (1, m.player1_name, m.player1_score),
           (2, m.player2_name, m.player2_score)
         ) as player(slot, name, score)
         where m.completed_at is not null and s.game_type = 'quiz'`,
  million: `select id::text as id, player_name as name, total as score
            from million_rounds where completed_at is not null`,
};

export async function eventLeaderboard(gameType: GameType) {
  const size = gameType === "quiz" ? content.leaderboardSize ?? 10 : 10;
  const { rows } = await db.query<LeaderboardEntry>(
    `with entries as (${finishedEntries[gameType]}), ranked as (
       select *, rank() over (order by score desc)::int as rank from entries
     )
     select id, name, score, rank
     from ranked where rank <= $1
     order by rank, id
     ${gameType === "million" ? "limit $1" : ""}`,
    [size],
  );
  return rows;
}
