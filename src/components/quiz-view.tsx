"use client";

import { useState, useTransition } from "react";
import { Countdown } from "@/components/countdown";
import { isPlayer, playerSlots, type Role } from "@/lib/protocol/roles";
import type { LeaderboardEntry, Match, ShownMatch } from "@/lib/protocol/snapshot";
import type { Send } from "@/lib/use-station";

/** Runs one command at a time, keeping the message from the last one that failed. */
export function useCommand(send: Send) {
  const [error, setError] = useState("");
  const [pending, startCommand] = useTransition();
  const run = (url: string, body: unknown) => {
    setError("");
    startCommand(async () => {
      try {
        await send(url, body);
      } catch (reason) {
        setError((reason as Error).message);
      }
    });
  };
  return { run, pending, error };
}

export function StopMatch({ matchId, send }: { matchId: string; send: Send }) {
  const { run, pending, error } = useCommand(send);

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={pending} onClick={() => run("/api/match/stop", { matchId })}>
        إيقاف المباراة
      </button>
    </>
  );
}

type Played = Extract<Match, { result: unknown }>;

const lastQuestion = ({ players, result }: Played) =>
  result.scorer ? `${players[result.scorer].name} يحصل على ${result.points} نقطة` : "لا نقاط هذه المرة";

/** Every answer to the question so far, wrong or scoring. The choice itself is never part of it. */
function Outcomes({ match }: { match: ShownMatch }) {
  if (!match.outcomes.length) return null;
  return (
    <ul className="outcomes" aria-label="الإجابات">
      {match.outcomes.map((outcome) => (
        <li key={outcome.id} data-kind={outcome.kind}>
          {outcome.kind === "wrong"
            ? `${match.players[outcome.player].name} أجاب إجابة خاطئة`
            : `${match.players[outcome.player].name} يحصل على ${outcome.points} نقطة`}
        </li>
      ))}
    </ul>
  );
}

function Scores({ players }: { players: Match["players"] }) {
  return (
    <ul className="rows" aria-label="النتائج">
      {playerSlots.quiz.map((player) => (
        <li key={player}>
          <span><bdi>{players[player].name}</bdi></span>
          <strong className="numeric">{players[player].score}</strong>
        </li>
      ))}
    </ul>
  );
}

/** The match as one device sees it. Players tap the choices; the display only reads them. */
export function QuizMatch({ match, role, send }: { match: Match; role: Role; send: Send }) {
  if (match.phase === "countdown") {
    return (
      <section className="match">
        <p className="eyebrow">استعدوا</p>
        <h2><bdi>{match.players.player1.name}</bdi> ضد <bdi>{match.players.player2.name}</bdi></h2>
        <Countdown startsInMs={match.startsInMs} />
      </section>
    );
  }
  if (match.phase === "complete") {
    return (
      <section className="match">
        <h2>انتهت المباراة</h2>
        <p className="result">نتيجة السؤال الأخير: {lastQuestion(match)}</p>
        <Scores players={match.players} />
      </section>
    );
  }

  const { question } = match;
  const player = isPlayer(role);
  return (
    <section className="match">
      <p className="eyebrow">
        السؤال <bdi className="numeric">{question.number}</bdi> من <bdi className="numeric">{match.questionCount}</bdi>
      </p>
      <h2><bdi dir="auto">{question.prompt}</bdi></h2>
      {player ? (
        // Keyed by question, so a message about one never carries over to the next.
        <Choices key={`${match.id}/${question.number}`} match={match} send={send} />
      ) : (
        <ol className="choices" aria-label="الخيارات">
          {question.choices.map((choice, index) => (
            <li key={index}><bdi dir="auto">{choice}</bdi></li>
          ))}
        </ol>
      )}
      <Outcomes match={match} />
      {match.phase === "closed" ? (
        !match.result.scorer && <p className="result">لا نقاط هذه المرة</p>
      ) : (
        player && !match.canAnswer && <p role="status">إجابة غير صحيحة. انتظر السؤال التالي.</p>
      )}
      <Scores players={match.players} />
    </section>
  );
}

function Choices({ match, send }: { match: ShownMatch; send: Send }) {
  const { run, pending, error } = useCommand(send);
  const open = match.phase === "open" && match.canAnswer;
  const retryId = match.phase === "open" ? match.retryId : undefined;

  return (
    <>
      <div className="choices" role="group" aria-label="الخيارات">
        {match.question.choices.map((choice, index) => (
          <button
            key={index}
            type="button"
            disabled={!open || pending}
            onClick={() => run("/api/answer", { matchId: match.id, question: match.question.number, choice: index, retryId })}
          >
            <bdi dir="auto">{choice}</bdi>
          </button>
        ))}
      </div>
      {/* Once the question is settled for this player, a refused tap no longer needs explaining. */}
      {open && error && <p role="alert">{error}</p>}
    </>
  );
}

export function QuizLeaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <section aria-labelledby="leaderboard-heading">
      <h2 id="leaderboard-heading">ترتيب المشاركين</h2>
      {entries.length ? (
        <table className="leaderboard" aria-labelledby="leaderboard-heading">
          <thead>
            <tr>
              <th scope="col">الترتيب</th>
              <th scope="col">المشارك</th>
              <th scope="col">النقاط</th>
            </tr>
          </thead>
          <tbody>
            {entries.map(({ id, name, rank, score }) => (
              <tr key={id}>
                <td className="rank numeric" data-rank={rank}>{rank}</td>
                <td><bdi>{name}</bdi></td>
                <td className="numeric">{score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>لا توجد مباريات مكتملة بعد.</p>
      )}
    </section>
  );
}
