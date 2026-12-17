import { formatPrize } from "@/lib/protocol/million";
import type { GameType } from "@/lib/protocol/roles";
import type { LeaderboardEntry } from "@/lib/protocol/snapshot";

export function Leaderboard({ entries, gameType }: { entries: LeaderboardEntry[]; gameType: GameType }) {
  return (
    <section aria-label="ترتيب المشاركين">
      {entries.length ? (
        <ol className="leaderboard" aria-label="ترتيب المشاركين">
          {entries.map(({ id, name, rank, score }) => (
            <li key={id} data-rank={rank}>
              <span className="leaderboard-rank">
                {rank <= 3 ? (
                  <svg viewBox="0 0 24 24" role="img" aria-label={`المركز ${rank}`}>
                    <path fill="currentColor" d="M2 6l5.5 4L12 3l4.5 7L22 6l-2.5 11h-15L2 6zm3 13h14v2H5z" />
                  </svg>
                ) : rank}
              </span>
              <bdi>{name}</bdi>
              <strong className="leaderboard-score numeric">{gameType === "million" ? formatPrize(score) : score}</strong>
            </li>
          ))}
        </ol>
      ) : (
        <p>{gameType === "million" ? "لا توجد جولات مكتملة بعد." : "لا توجد مباريات مكتملة بعد."}</p>
      )}
    </section>
  );
}
