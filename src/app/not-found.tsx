import Link from "next/link";
import { EventBrand } from "@/components/event-brand";

export default function NotFound() {
  return (
    <main>
      <EventBrand />
      <h1>الصفحة غير موجودة</h1>
      <Link className="button" href="/">العودة إلى صفحة الانضمام</Link>
    </main>
  );
}
