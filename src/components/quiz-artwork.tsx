import Image from "next/image";
import quizLogo from "../../public/event/quiz-expert-market.png";

export function QuizArtwork({ display = false }: { display?: boolean }) {
  return (
    <div className="quiz-artwork" data-display={display ? "true" : undefined}>
      <Image
        src={quizLogo}
        sizes={`(max-width: 900px) and (max-height: 500px) min(38vw, 12rem), (max-width: 600px) calc(100vw - 2rem), ${display ? "25rem" : "34rem"}`}
        alt="خبير السوق"
        loading="eager"
      />
    </div>
  );
}
