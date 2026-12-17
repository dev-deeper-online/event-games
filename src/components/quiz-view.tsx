"use client";

import { Fragment, useState, useTransition } from "react";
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

function PlayerAnswerFeedback({ match }: { match: ShownMatch }) {
  if (match.phase === "open" && match.answerMode === "timed") {
    return match.hasAnswered && <p className="hint" role="status">تم تسجيل إجابتك</p>;
  }

  const scored = match.outcomes.find((outcome) => outcome.player === match.myPlayerId && outcome.kind === "scored");
  const legacyPoints = match.phase !== "open" && match.result.scorer === match.myPlayerId ? match.result.points : null;
  const points = scored ? scored.points ?? 1 : legacyPoints;
  if (points !== null) {
    return (
      <AnswerFeedback correct>
        {points === 1 ? "حصلت على نقطة واحدة." : <>حصلت على <bdi className="numeric">{points}</bdi> نقطة.</>}
      </AnswerFeedback>
    );
  }

  const answeredWrong = match.outcomes.some((outcome) => outcome.player === match.myPlayerId && outcome.kind === "wrong");
  if (answeredWrong) {
    return (
      <AnswerFeedback correct={false}>
        {match.phase === "complete" ? "لم تحصل على نقاط في السؤال الأخير." : "انتظر السؤال التالي."}
      </AnswerFeedback>
    );
  }

  if (match.phase === "open") return null;
  if (match.answerMode === "timed") return <p className="hint" role="status">لم تجب عن هذا السؤال.</p>;

  const { scorer, points: otherPoints } = match.result;
  return (
    <p className="hint" role="status">
      {scorer ? <><bdi>{match.players[scorer].name}</bdi> يحصل على <bdi className="numeric">{otherPoints}</bdi> نقطة</> : "لا نقاط هذه المرة"}
    </p>
  );
}

function Outcomes({ match }: { match: ShownMatch }) {
  if (match.phase === "open" && (match.answerMode === "timed" || !match.outcomes.length)) return null;

  const correct = match.outcomes.filter(({ kind }) => kind === "scored").map(({ player }) => player);
  const incorrect = match.outcomes.filter(({ kind }) => kind === "wrong").map(({ player }) => player);
  if (!correct.length && match.phase !== "open" && match.result.scorer) correct.push(match.result.scorer);
  if (!correct.length && !incorrect.length) return <p className="hint" role="status">لم تصل أي إجابات.</p>;

  const groups = [
    { kind: "scored", label: "إجابات صحيحة", players: correct },
    { kind: "wrong", label: "إجابات غير صحيحة", players: incorrect },
  ];

  return (
    <ul className="outcomes" aria-label="الإجابات">
      {groups.map(({ kind, label, players }) => players.length > 0 && (
        <li key={kind} data-kind={kind}>
          <strong>{label}</strong>{" "}
          {players.map((id, index) => (
            <Fragment key={id}>
              {index > 0 && "، "}<bdi>{match.players[id].name}</bdi>
            </Fragment>
          ))}
        </li>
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
        {player ? (
          <>
            <PlayerAnswerFeedback match={match} />
            <Scores score={player.score} />
          </>
        ) : (
          <>
            <p className="eyebrow">نتيجة السؤال الأخير</p>
            <Outcomes match={match} />
          </>
        )}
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
