import { Suspense } from "react";
import { JoinForm } from "@/components/join-form";
import { EventBrand } from "@/components/event-brand";

export default function JoinPage({ params }: PageProps<"/join/[code]">) {
  return (
    <Suspense>
      <main dir="rtl">
        <EventBrand />
        {params.then(({ code }) => (
          <JoinForm key={code} code={code} />
        ))}
      </main>
    </Suspense>
  );
}
