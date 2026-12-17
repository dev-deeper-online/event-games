import { formatPrize } from "@/lib/protocol/million";
import type { GameType } from "@/lib/protocol/roles";
import type { LeaderboardEntry } from "@/lib/protocol/snapshot";

export function Leaderboard({ entries, gameType }: { entries: LeaderboardEntry[]; gameType: GameType }) {
  if (!entries.length) {
    return (
      <section className="leaderboard-empty" aria-label="ترتيب المشاركين">
        <span className="leaderboard-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 3h14M5 21h14M7 3v3a4 4 0 0 0 1.2 2.8L12 12l3.8-3.2A4 4 0 0 0 17 6V3M7 21v-3a4 4 0 0 1 1.2-2.8L12 12l3.8 3.2A4 4 0 0 1 17 18v3M8 19l4-3 4 3" />
          </svg>
        </span>
        <p>{gameType === "million" ? "مستنيين نتيجة أول جولة" : "مستنيين نتيجة أول مباراة"}</p>
      </section>
    );
  }

  return (
    <section aria-label="ترتيب المشاركين">
      <ol className="leaderboard" data-game={gameType} aria-label="ترتيب المشاركين">
        {entries.slice(0, 10).map(({ id, name, rank, score }, index) => {
          const displayRank = gameType === "quiz" ? index + 1 : rank;
          return (
            <li key={id} data-rank={displayRank}>
              <span className="leaderboard-rank">
                {displayRank <= 3 ? (
                  <svg viewBox="0 0 24 24" role="img" aria-label={`المركز ${displayRank}`}>
                    <path fill="currentColor" d="M2 6l5.5 4L12 3l4.5 7L22 6l-2.5 11h-15L2 6zm3 13h14v2H5z" />
                  </svg>
                ) : displayRank}
              </span>
              <bdi title={name}>{name}</bdi>
              {gameType === "million" && <strong className="leaderboard-score numeric">{formatPrize(score)}</strong>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
