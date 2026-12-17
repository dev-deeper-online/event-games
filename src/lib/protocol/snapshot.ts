import type { MillionRound } from "./million";
import type { GameType, Role } from "./roles";

export type { MillionQuestion, MillionRound } from "./million";

export type LeaderboardEntry = { id: string; name: string; score: number; rank: number };

/** The full state a device receives when it joins and whenever it reconnects. */
export type Snapshot = {
  code: string;
  gameType: GameType;
  role: Role;
  millionRound: MillionRound | null;
  seats: { role: Role; deviceIds: string[]; name: string | null; ready: boolean }[];
  /** This device's own registration. A guest uses the name to play again. */
  me: { name: string | null; ready: boolean };
  /** The quiz station's running or last finished match. */
  match: Match | null;
  stopNotice: { reason: StopReason; remainingMs: number } | null;
  refreshInMs: number | null;
  /** Present on idle displays and on completed quiz matches. */
  leaderboard?: LeaderboardEntry[];
};

export type StopReason = "display" | "disconnect";

/** Award from an older first-correct question. Timed questions report awards in their outcomes. */
export type QuestionResult = { scorer: string | null; points: number };

/** What happened to one answer. Never says which choice was picked or which was right. */
export type Outcome = { id: string; player: string; kind: "wrong" | "scored"; points?: number };

export type Match = {
  id: string;
  players: Record<string, { name: string; score: number }>;
  myPlayerId?: string;
  answerMode?: "timed";
  questionCount: number;
} & (
  /** All players are Ready. `startsInMs` is how long until the first question opens. */
  | { phase: "countdown"; startsInMs: number }
  | ({
      question: { number: number; prompt: string; choices: string[] };
      /** Answers in arrival order. Timed questions reveal these only after closing. */
      outcomes: Outcome[];
    } & (
      | { phase: "open"; canAnswer: boolean; retryId?: string; closesInMs?: number; hasAnswered?: boolean }
      /** `nextInMs` is how long until the next question opens; devices fetch a snapshot then. */
      | { phase: "closed"; result: QuestionResult; nextInMs: number }
      | { phase: "complete"; result: QuestionResult; finalResultRemainingMs?: number }
    ))
);

/** A match whose first question has opened. */
export type ShownMatch = Exclude<Match, { phase: "countdown" }>;
