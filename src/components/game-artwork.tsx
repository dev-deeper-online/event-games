import Image from "next/image";
import { gameLabels, type GameType } from "@/lib/protocol/roles";
import millionLogo from "../../public/event/million-challenge.png";
import quizLogo from "../../public/event/quiz-expert-market.png";

const logos = { quiz: quizLogo, million: millionLogo };

export function GameArtwork({ gameType, display = false, inBrandHeader = false }: { gameType: GameType; display?: boolean; inBrandHeader?: boolean }) {
  const width = gameType === "million" ? "min(70vw, 19rem)" : `min(calc(100vw - 2rem), ${display ? "25rem" : "34rem"})`;
  const compactWidth = gameType === "million" ? "8rem" : "12rem";
  const headerWidth = gameType === "million" ? "17rem" : "21rem";
  const compactHeaderWidth = gameType === "million" ? "7rem" : "10rem";
  const sizes = inBrandHeader
    ? `(max-width: 900px) and (max-height: 500px) min(50vw, ${compactHeaderWidth}), min(50vw, ${headerWidth})`
    : `(max-width: 900px) and (max-height: 500px) min(38vw, ${compactWidth}), ${width}`;

  return (
    <div className="game-artwork" data-game={gameType} data-display={display ? "true" : undefined}>
      <Image
        src={logos[gameType]}
        sizes={sizes}
        alt={gameLabels[gameType]}
        loading="eager"
      />
    </div>
  );
}
