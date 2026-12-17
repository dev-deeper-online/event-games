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

const lastQuestion = ({ players, result }: Played, publicView: boolean) =>
  result.scorer ? (publicView ? `${players[result.scorer].name} يحصل على ${result.points} نقطة` : `إجابة صحيحة — ${result.points} نقطة`) : "لا نقاط هذه المرة";

/** Every answer to the question so far, wrong or scoring. The choice itself is never part of it. */
function Outcomes({ match }: { match: ShownMatch }) {
  if (!match.outcomes.length) return null;
  return (
    <ul className="outcomes" aria-label="الإجابات">
      {match.outcomes.map((outcome) => (
        <li key={outcome.id} data-kind={outcome.kind}>{outcome.kind === "wrong" ? `${match.players[outcome.player].name} أجاب إجابة خاطئة` : `${match.players[outcome.player].name} يحصل على ${outcome.points} نقطة`}</li>
      ))}
    </ul>
  );
}

function Scores({ players, role }: { players: Match["players"]; role: Role }) {
  return (
    <ul className="rows" aria-label="النتائج">
      {playerSlots.quiz.filter((player) => player === role).map((player) => (
        <li key={player}>
          <span>النقاط</span>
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
        <h2>استعد للسؤال الأول</h2>
        <Countdown startsInMs={match.startsInMs} />
      </section>
    );
  }
  if (match.phase === "complete") {
    return (
      <section className="match">
        <h2>انتهت المباراة</h2>
        <p className="result">نتيجة السؤال الأخير: {lastQuestion(match, role === "display")}</p>
        {isPlayer(role) && <Scores players={match.players} role={role} />}
      </section>
    );
  }

  const { question } = match;
  const player = isPlayer(role);
  const answeredWrong = player && match.outcomes.some((outcome) => outcome.player === role && outcome.kind === "wrong");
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
      {!player && <Outcomes match={match} />}
      {match.phase === "closed" && !player && !match.result.scorer && <p className="result">لا نقاط هذه المرة</p>}
      {answeredWrong && (
        <div className="answer-feedback" role="status">
          <strong>إجابة غير صحيحة</strong>
          <span>انتظر السؤال التالي.</span>
        </div>
      )}
      {player && <Scores players={match.players} role={role} />}
    </section>
  );
}

function Choices({ match, send }: { match: ShownMatch; send: Send }) {
  const { run, pending, error } = useCommand(send);
  const open = match.phase === "open" && match.canAnswer;
  const retryId = match.phase === "open" ? match.retryId : undefined;

  return (
    <>
      <div className="choices quiz-choices" role="group" aria-label="الخيارات">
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
              <strong className="leaderboard-score numeric">{score}</strong>
            </li>
          ))}
        </ol>
      ) : (
        <p>لا توجد مباريات مكتملة بعد.</p>
      )}
    </section>
  );
}
