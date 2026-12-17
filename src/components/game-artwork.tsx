import Image from "next/image";
import { gameLabels, type GameType } from "@/lib/protocol/roles";
import millionLogo from "../../public/event/million-challenge.png";
import quizLogo from "../../public/event/quiz-expert-market.png";

const logos = { quiz: quizLogo, million: millionLogo };

export function GameArtwork({ gameType, display = false }: { gameType: GameType; display?: boolean }) {
  return (
    <div className="game-artwork" data-display={display ? "true" : undefined}>
      <Image
        src={logos[gameType]}
        sizes={`(max-width: 900px) and (max-height: 500px) min(38vw, 12rem), (max-width: 600px) calc(100vw - 2rem), ${display ? "25rem" : "34rem"}`}
        alt={gameLabels[gameType]}
        loading="eager"
      />
    </div>
  );
}
