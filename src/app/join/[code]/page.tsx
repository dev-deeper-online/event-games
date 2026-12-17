import { Suspense } from "react";
import { JoinForm } from "@/components/join-form";
import { EventBrand } from "@/components/event-brand";
import { QuizArtwork } from "@/components/quiz-artwork";
import { db } from "@/lib/db";
import { normalizeCode } from "@/lib/protocol/device";

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <Suspense>
      <main dir="rtl">
        <EventBrand />
        {params.then(async ({ code }) => {
          const { rows } = await db.query<{ gameType: string }>("select game_type as \"gameType\" from sessions where code = $1", [normalizeCode(code)]);
          const isQuiz = rows[0]?.gameType === "quiz";
          return <>{isQuiz && <QuizArtwork />}<JoinForm key={code} code={code} isQuiz={isQuiz} /></>;
        })}
      </main>
    </Suspense>
  );
}
