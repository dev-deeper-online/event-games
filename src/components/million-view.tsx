"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AnswerFeedback, QuestionCard, QuestionChoices, QuestionCountdown } from "@/components/game-question";
import { useCommand } from "@/components/quiz-view";
import { formatPrize, type MillionRound } from "@/lib/protocol/million";
import type { Role } from "@/lib/protocol/roles";
import type { Send } from "@/lib/use-station";

const showMoney = (value: number) => <bdi className="numeric">{formatPrize(value)}</bdi>;

export function MillionView({ round, role, send, replay }: { round: MillionRound; role: Role; send: Send; replay?: ReactNode }) {
  if (role === "display") return null;
  if (round.phase === "countdown") return <QuestionCountdown startsInMs={round.startsInMs} />;

  if (round.phase === "complete") {
    return <CompletedRound key={round.id} round={round} replay={replay} />;
  }

  const balance = (
    <div className="score-total"><span>رصيدك</span><strong>{showMoney(round.total)}</strong></div>
  );
  if (round.phase === "closed") return (
    <>
      {balance}
      <AnswerResultPanel result={round.result} continuing />
    </>
  );

  const { question } = round;
  return (
    <>
      {balance}
      <QuestionCard className="million-panel" question={question} questionCount={round.questionCount}>
        <AnswerChoices key={`${round.id}-${question.number}`} round={round} send={send} />
        {!round.canAnswer && <p className="hint" role="status">تم تسجيل إجابتك، ننتظر النتيجة…</p>}
        <div className="prize-grid" aria-label="درجات الجائزة">
          {round.prizes.map((prize, index) => (
            <div className="prize-step" key={index} aria-current={question.number === index + 1 ? "step" : undefined}>
              <span>{index + 1}</span><br />{showMoney(prize)}
            </div>
          ))}
        </div>
      </QuestionCard>
    </>
  );
}

type AnswerResult = Extract<MillionRound, { phase: "complete" }>["result"];

function CompletedRound({ round, replay }: { round: Extract<MillionRound, { phase: "complete" }>; replay?: ReactNode }) {
  const [feedbackEnded, setFeedbackEnded] = useState(false);
  const showFeedback = !feedbackEnded && round.feedbackRemainingMs > 0;

  useEffect(() => {
    if (!showFeedback) return;
    const timer = setTimeout(() => setFeedbackEnded(true), round.feedbackRemainingMs);
    return () => clearTimeout(timer);
  }, [showFeedback, round.feedbackRemainingMs]);

  if (showFeedback) return <AnswerResultPanel result={round.result} />;

  return (
    <section className="million-panel match">
      <h2>انتهى التحدي</h2>
      <p className="result">إجمالي جائزتك: {showMoney(round.total)}</p>
      {replay}
    </section>
  );
}

function AnswerResultPanel({ result, continuing = false }: { result: AnswerResult; continuing?: boolean }) {
  const detail = result.correct
    ? <>الجائزة {showMoney(result.awarded)}</>
    : continuing ? "انتظر السؤال التالي." : "لا جائزة للسؤال الأخير.";

  return (
    <section className="million-panel match million-result-panel">
      <AnswerFeedback correct={result.correct}>{detail}</AnswerFeedback>
    </section>
  );
}

function AnswerChoices({ round, send }: { round: Extract<MillionRound, { phase: "open" }>; send: Send }) {
  const { run, pending, error } = useCommand(send);
  return <>
    <QuestionChoices
      choices={round.question.choices}
      disabled={!round.canAnswer || pending}
      label="اختر إجابة"
      onChoice={(choice) => run("/api/million/answer", { roundId: round.id, question: round.question.number, choice })}
    />
    {round.canAnswer && error && <p role="alert">{error}</p>}
  </>;
}
