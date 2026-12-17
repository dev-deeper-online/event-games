import Link from "next/link";
import { EventBrand } from "@/components/event-brand";
import { CodeForm } from "@/components/join-form";

export default function Home() {
  return (
    <main className="home-page">
      <EventBrand />
      <h1>انضم إلى إحدى المحطات</h1>
      <p>امسح رمز QR على الشاشة أو أدخل رمز الانضمام.</p>
      <CodeForm />
      <Link className="staff-link" href="/new">للمشرفين: ابدأ جلسة</Link>
    </main>
  );
}
