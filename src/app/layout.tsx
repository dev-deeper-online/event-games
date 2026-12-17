import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ألعاب الفعالية",
  description: "تحدي المعلومات وتحدي المليون من SC Johnson والقمة",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl">
      <body dir="rtl">{children}</body>
    </html>
  );
}
