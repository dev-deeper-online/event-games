import { Suspense } from "react";
import { JoinForm } from "@/components/join-form";
import { EventBrand } from "@/components/event-brand";
import { GameArtwork } from "@/components/game-artwork";
import { db } from "@/lib/db";
import { normalizeCode } from "@/lib/protocol/device";
import type { GameType } from "@/lib/protocol/roles";

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <Suspense>
      <main dir="rtl">
        <EventBrand />
        {params.then(async ({ code }) => {
          const { rows: [session] } = await db.query<{ game_type: GameType }>(
            "select game_type from sessions where code = $1", [normalizeCode(code)],
          );
          return <>{session && <GameArtwork gameType={session.game_type} />}<JoinForm key={code} code={code} hasGameArtwork={!!session} /></>;
        })}
      </main>
    </Suspense>
  );
}
