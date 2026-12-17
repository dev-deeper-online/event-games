"use client";

import { useState, useTransition } from "react";
import { AnswerFeedback, QuestionCard, QuestionChoices, QuestionCountdown } from "@/components/game-question";
import type { Match, ShownMatch } from "@/lib/protocol/snapshot";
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

export function StartMatch({ readyCount, send }: { readyCount: number; send: Send }) {
  const { run, pending, error } = useCommand(send);

  return (
    <section className="quiz-start">
      <p role="status">عدد اللاعبين الجاهزين <bdi className="numeric">{readyCount}</bdi></p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={pending || readyCount < 2} onClick={() => run("/api/match/start", {})}>
        ابدأ المباراة
      </button>
    </section>
  );
}

type Played = Extract<Match, { result: unknown }>;

function lastQuestion({ players, result }: Played) {
  if (!result.scorer) return "لا نقاط هذه المرة";
  return <><bdi>{players[result.scorer].name}</bdi> يحصل على <bdi className="numeric">{result.points}</bdi> نقطة</>;
}

function PlayerAnswerFeedback({ match }: { match: ShownMatch }) {
  if (match.phase !== "open" && match.result.scorer === match.myPlayerId) {
    return <AnswerFeedback correct>حصلت على <bdi className="numeric">{match.result.points}</bdi> نقطة.</AnswerFeedback>;
  }

  const answeredWrong = match.outcomes.some((outcome) => outcome.player === match.myPlayerId && outcome.kind === "wrong");
  if (answeredWrong) {
    return (
      <AnswerFeedback correct={false}>
        {match.phase === "complete" ? "لم تحصل على نقاط في السؤال الأخير." : "انتظر السؤال التالي."}
      </AnswerFeedback>
    );
  }

  return match.phase !== "open" && <p className="hint" role="status">{lastQuestion(match)}</p>;
}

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

function Scores({ score }: { score: number }) {
  return <ul className="rows" aria-label="النتائج"><li>
    <span>النقاط</span>
    <strong className="numeric">{score}</strong>
  </li></ul>;
}

/** The match as one device sees it. Players tap the choices; the display only reads them. */
export function QuizMatch({ match, send }: { match: Match; send: Send }) {
  const player = match.myPlayerId ? match.players[match.myPlayerId] : undefined;
  if (match.phase === "countdown") {
    return <QuestionCountdown startsInMs={match.startsInMs} />;
  }
  if (match.phase === "complete") {
    return (
      <section className="match">
        <h2>انتهت المباراة</h2>
        {player ? <PlayerAnswerFeedback match={match} /> : <p className="result">نتيجة السؤال الأخير: {lastQuestion(match)}</p>}
        {player && <Scores score={player.score} />}
      </section>
    );
  }

  const { question } = match;
  return (
    <QuestionCard question={question} questionCount={match.questionCount} closesInMs={match.phase === "open" ? match.closesInMs : undefined}>
      {player ? (
        <>
          <Choices key={`${match.id}/${question.number}`} match={match} send={send} />
          <PlayerAnswerFeedback match={match} />
          <Scores score={player.score} />
        </>
      ) : (
        <>
          <QuestionChoices choices={question.choices} />
          <Outcomes match={match} />
          {match.phase === "closed" && !match.result.scorer && <p className="hint" role="status">لا نقاط هذه المرة</p>}
        </>
      )}
    </QuestionCard>
  );
}

function Choices({ match, send }: { match: ShownMatch; send: Send }) {
  const { run, pending, error } = useCommand(send);
  const open = match.phase === "open" && match.canAnswer;
  const retryId = match.phase === "open" ? match.retryId : undefined;

  return (
    <>
      <QuestionChoices
        choices={match.question.choices}
        disabled={!open || pending}
        onChoice={(choice) => run("/api/answer", { matchId: match.id, question: match.question.number, choice, retryId })}
      />
      {/* Once the question is settled for this player, a refused tap no longer needs explaining. */}
      {open && error && <p role="alert">{error}</p>}
    </>
  );
}
