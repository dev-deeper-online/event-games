import { Suspense } from "react";
import { JoinForm } from "@/components/join-form";
import { EventBrand } from "@/components/event-brand";
import { GameArtwork } from "@/components/game-artwork";
import { db } from "@/lib/db";
import { joiningOpen } from "@/lib/event";
import { normalizeCode } from "@/lib/protocol/device";
import type { GameType } from "@/lib/protocol/roles";

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  if (!joiningOpen) return (
    <main dir="rtl">
      <EventBrand />
      <h1>شكراً لمشاركتكم!</h1>
      <p>انتهت المسابقة وتم توزيع الجوائز على الفائزين.</p>
    </main>
  );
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
