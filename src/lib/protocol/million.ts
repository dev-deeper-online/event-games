/** The Million Challenge state shared by the browser and the server; the correct choice never enters it. */

export const formatPrize = new Intl.NumberFormat("en-US").format;

export type MillionQuestion = {
  number: number;
  prompt: string;
  choices: string[];
  /** The prize a correct answer to this question is worth. */
  prize: number;
};

export type MillionRound = {
  id: string;
  playerName: string;
  /** The prizes already won in this round. */
  total: number;
  /** The prize amounts saved when the round started, in question order. */
  prizes: number[];
  questionCount: number;
} & (
  /** The player is seated and Ready. `startsInMs` is how long until the first question opens. */
  | { phase: "countdown"; startsInMs: number }
  | {
      phase: "open";
      question: MillionQuestion;
      /** True until the round's player answers, so a stale tap cannot be enabled again. */
      canAnswer: boolean;
    }
  | {
      phase: "closed";
      question: MillionQuestion;
      result: { correct: boolean; awarded: number };
      /** How long until the next question opens. */
      nextInMs: number;
    }
  | {
      phase: "complete";
      question: MillionQuestion;
      result: { correct: boolean; awarded: number };
      /** How long the player's final answer remains on screen before the prize summary. */
      feedbackRemainingMs: number;
    }
);
