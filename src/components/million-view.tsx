"use client";

import type { MillionRound, Snapshot } from "@/lib/protocol/snapshot";
import { isPlayer } from "@/lib/protocol/roles";
import type { Send } from "@/lib/use-station";
import { useCommand } from "@/components/quiz-view";
import { Countdown } from "@/components/countdown";

const money = new Intl.NumberFormat("en-US");
const showMoney = (value: number) => <bdi className="numeric">{money.format(value)}</bdi>;

export function MillionView({ round, snapshot, send }: { round: MillionRound | null; snapshot: Snapshot; send: Send }) {
  if (!round) return null;
  const player = isPlayer(snapshot.role);

  if (round.phase === "countdown") return (
    <section className="million-panel match" aria-live="polite">
      <p className="eyebrow">استعد يا <bdi>{round.playerName}</bdi></p>
      <h2>تحدي المليون</h2>
      <Countdown startsInMs={round.startsInMs} />
    </section>
  );

  const { question } = round;
  const wonSoFar = round.total;
  return (
    <section className="million-panel match" aria-live="polite">
      <div className="score-total">
        <span>رصيد <bdi>{round.playerName}</bdi></span>
        <strong>{showMoney(wonSoFar)}</strong>
      </div>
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
      {round.phase === "closed" && <RoundResult round={round} />}
      {round.phase === "complete" && (
        <div className="result" role="status">
          <h2>انتهى التحدي</h2>
          <p>مبروك <bdi>{round.playerName}</bdi>!</p>
          <p>إجمالي جائزتك: {showMoney(round.total)}</p>
        </div>
      )}
    </section>
  );
}

function RoundResult({ round }: { round: Extract<MillionRound, { phase: "closed" }> }) {
  return <p className="result" role="status">
    {round.result.correct ? <>إجابة صحيحة! ربحت {showMoney(round.result.awarded)}</> : <>إجابة غير صحيحة، لا جائزة لهذا السؤال</>}
    <span className="hint">　يستمر التحدي تلقائياً</span>
  </p>;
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
