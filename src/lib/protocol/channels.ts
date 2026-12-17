import type { GameType, Role } from "./roles";

export const channelName = (code: string) => `session:${code}`;
export const leaderboardChannel = (gameType: GameType) => `event:${gameType}-leaderboard`;

/** The event-wide channel a device listens on besides its session's, if it has one. */
export const eventChannelFor = ({ gameType, role }: { gameType: GameType; role: Role }) =>
  gameType === "quiz" && role === "display" ? leaderboardChannel(gameType) : null;
