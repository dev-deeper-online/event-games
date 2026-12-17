"use client";

import { formatPrize, type MillionRound } from "@/lib/protocol/million";
import { isPlayer, type Role } from "@/lib/protocol/roles";
import type { Send } from "@/lib/use-station";
import { useCommand } from "@/components/quiz-view";
import { Countdown } from "@/components/countdown";

const showMoney = (value: number) => <bdi className="numeric">{formatPrize(value)}</bdi>;

export function MillionView({ round, role, send }: { round: MillionRound; role: Role; send: Send }) {
  const player = isPlayer(role);

  if (round.phase === "countdown") return (
    <section className="million-panel match">
      <h2>استعد للسؤال الأول</h2>
      <Countdown startsInMs={round.startsInMs} />
    </section>
  );

  if (round.phase === "complete") return (
    <section className="million-panel match">
      <h2>انتهى التحدي</h2>
      <RoundResult result={round.result} />
      {role !== "display" && <p className="result">إجمالي جائزتك: {showMoney(round.total)}</p>}
    </section>
  );

  const balance = player && (
    <div className="score-total"><span>رصيدك</span><strong>{showMoney(round.total)}</strong></div>
  );
  if (player && round.phase === "closed") return (
    <>
      {balance}
      <section className="million-panel match million-result-panel" data-correct={round.result.correct}>
        <RoundResult result={round.result} continuing />
      </section>
    </>
  );

  const { question } = round;
  return (
    <>
      {balance}
      <section className="million-panel match">
        <div className="prize-grid" aria-label="درجات الجائزة">
          {round.prizes.map((prize, index) => (
            <div className="prize-step" key={index} aria-current={question.number === index + 1 ? "step" : undefined}>
              <span>{index + 1}</span><br />{showMoney(prize)}
            </div>
          ))}
        </div>
        <p className="eyebrow">السؤال <bdi className="numeric">{question.number}</bdi> من <bdi className="numeric">{round.questionCount}</bdi></p>
        <h2>{question.prompt}</h2>
        {player && round.phase === "open" ? (
          <AnswerChoices key={`${round.id}-${question.number}`} round={round} send={send} />
        ) : (
          <ol className="choices" aria-label="الخيارات">
            {question.choices.map((choice, index) => <li key={index}><bdi dir="auto">{choice}</bdi></li>)}
          </ol>
        )}
        {round.phase === "open" && player && !round.canAnswer && <p className="hint" role="status">تم تسجيل إجابتك، ننتظر النتيجة…</p>}
        {round.phase === "closed" && <RoundResult result={round.result} continuing />}
      </section>
    </>
  );
}

function RoundResult({ result, continuing = false }: { result: { correct: boolean; awarded: number }; continuing?: boolean }) {
  if (result.correct) return <p className="result" role="status">إجابة صحيحة! الجائزة {showMoney(result.awarded)}</p>;

  return <div className="answer-feedback" role="status">
    <strong>إجابة غير صحيحة</strong>
    <span>{continuing ? "انتظر السؤال التالي." : "لا جائزة للسؤال الأخير."}</span>
  </div>;
}

function AnswerChoices({ round, send }: { round: Extract<MillionRound, { phase: "open" }>; send: Send }) {
  const { run, pending, error } = useCommand(send);
  return <>
    <div className="choices" role="group" aria-label="اختر إجابة">
      {round.question.choices.map((choice, index) => (
        <button key={index} type="button" disabled={!round.canAnswer || pending}
          onClick={() => run("/api/million/answer", { roundId: round.id, question: round.question.number, choice: index })}>
          <bdi dir="auto">{choice}</bdi>
        </button>
      ))}
    </div>
    {round.canAnswer && error && <p role="alert">{error}</p>}
  </>;
}
