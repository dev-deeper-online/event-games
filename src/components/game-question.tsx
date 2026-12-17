import type { ReactNode } from "react";
import { Countdown } from "@/components/countdown";

export function QuestionCountdown({ startsInMs }: { startsInMs: number }) {
  return (
    <section className="match">
      <h2>استعد للسؤال الأول</h2>
      <Countdown startsInMs={startsInMs} />
    </section>
  );
}

export function QuestionCard({ question, questionCount, closesInMs, className, children }: {
  question: { number: number; prompt: string };
  questionCount: number;
  closesInMs?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={className ? `match ${className}` : "match"}>
      <div className="question-progress">
        <p className="eyebrow">
          السؤال <bdi className="numeric">{question.number}</bdi> من <bdi className="numeric">{questionCount}</bdi>
        </p>
        {closesInMs !== undefined && <Countdown key={question.number} startsInMs={closesInMs} compact />}
      </div>
      <h2><bdi dir="auto">{question.prompt}</bdi></h2>
      {children}
    </section>
  );
}

export function QuestionChoices({ choices, onChoice, disabled, label = "الخيارات" }: {
  choices: string[];
  onChoice?: (index: number) => void;
  disabled?: boolean;
  label?: string;
}) {
  if (!onChoice) {
    return (
      <ol className="choices" aria-label={label}>
        {choices.map((choice, index) => <li key={index}><bdi dir="auto">{choice}</bdi></li>)}
      </ol>
    );
  }

  return (
    <div className="choices" role="group" aria-label={label}>
      {choices.map((choice, index) => (
        <button key={index} type="button" disabled={disabled} onClick={() => onChoice(index)}>
          <bdi dir="auto">{choice}</bdi>
        </button>
      ))}
    </div>
  );
}

export function AnswerFeedback({ correct, children }: { correct: boolean; children: ReactNode }) {
  return (
    <div className="answer-feedback" data-correct={correct} role="status">
      <span className="answer-feedback-icon" aria-hidden="true">{correct ? "✓" : "×"}</span>
      <div className="answer-feedback-message">
        <strong>{correct ? "إجابة صحيحة" : "إجابة غير صحيحة"}</strong>
        <p>{children}</p>
      </div>
    </div>
  );
}
