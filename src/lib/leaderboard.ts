import content from "../../content/quiz.json";
import { db } from "./db";
import type { GameType } from "./protocol/roles";
import type { LeaderboardEntry } from "./protocol/snapshot";

const finishedEntries = {
  quiz: `select m.id::text || '/' || case player.player_id
           when 'player1' then '1' when 'player2' then '2' else player.player_id end as id,
           player.name,
           case when m.timed_answers then player.score else (
             select count(*)::int from match_questions question
             where question.match_id = m.id and question.scorer = player.player_id
           ) end as score
         from matches m
         join sessions s on s.id = m.session_id
         join match_players player on player.match_id = m.id
         where m.completed_at is not null and s.game_type = 'quiz'`,
  // Keep the latest completed round per device, and keep each older round without a device ID.
  million: `select distinct on (r.player_device_id, case when r.player_device_id is null then r.id end)
              r.id::text as id, r.player_name as name, r.total as score
            from million_rounds r where r.completed_at is not null
            order by r.player_device_id, case when r.player_device_id is null then r.id end, r.round_number desc`,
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
