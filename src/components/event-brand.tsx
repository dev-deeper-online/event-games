import Image from "next/image";

export function EventBrand() {
  return <div className="event-brand" dir="ltr">
    <Image src="/event/sc-johnson.png" width={245} height={99} alt="SC Johnson - A family company" />
    <Image src="/event/al-qimma.png" width={206} height={81} alt="القمة" />
  </div>;
}
