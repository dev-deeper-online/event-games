import type { Metadata } from "next";
import Link from "next/link";
import { NewSession } from "@/components/new-session";
import { EventBrand } from "@/components/event-brand";

export const metadata: Metadata = { title: "جلسة جديدة - ألعاب الفعالية" };

export default function New() {
  return (
    <main>
      <EventBrand />
      <h1>ابدأ جلسة</h1>
      <NewSession />
      <Link href="/">الانضمام برمز</Link>
    </main>
  );
}
