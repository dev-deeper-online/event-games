/** POSTs JSON and returns the parsed reply, throwing a message fit to show the person holding the device. */
export async function postJson<T>(url: string, body: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  }).catch(() => null);
  const reply = await response?.json().catch(() => null);
  if (!response?.ok || !reply) throw new Error(localizeError(reply?.error));
  return reply;
}

function localizeError(error: unknown) {
  if (typeof error !== "string") return "حدث خطأ. تحقق من الاتصال وحاول مرة أخرى.";
  const known: [RegExp, string][] = [
    [/full|no seat|seat.*available/i, "المقاعد ممتلئة حالياً."],
    [/already|duplicate|answered/i, "تم تسجيل إجابتك مسبقاً."],
    [/question is (?:no longer |not )open|round has ended/i, "انتهى وقت الإجابة عن هذا السؤال."],
    [/not ready|ready/i, "تعذر بدء التحدي. تحقق من جاهزية اللاعبين."],
    [/session|code|not found/i, "تعذر العثور على الجلسة. تحقق من رمز الانضمام."],
    [/name/i, "يرجى إدخال اسم صحيح."],
  ];
  return known.find(([pattern]) => pattern.test(error))?.[1] ?? "تعذر تنفيذ الطلب. تحقق من الاتصال وحاول مرة أخرى.";
}
