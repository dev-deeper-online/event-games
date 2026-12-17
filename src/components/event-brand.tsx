import Image from "next/image";
import type { ReactNode } from "react";

export function EventBrand({ children }: { children?: ReactNode }) {
  return <div className="event-brand" data-has-artwork={children ? "true" : undefined} dir="ltr">
    <Image src="/event/sc-johnson.png" width={245} height={99} alt="SC Johnson - A family company" />
    {children}
    <Image src="/event/al-qimma.png" width={206} height={81} alt="القمة" />
  </div>;
}
