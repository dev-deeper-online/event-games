"use client";

import { useEffect, useState } from "react";

/** Counts down to a moment the server chose. Each snapshot restarts it from the time the server says is left. */
export function Countdown({ startsInMs, compact = false }: { startsInMs: number; compact?: boolean }) {
  const [seconds, setSeconds] = useState(Math.ceil(startsInMs / 1000));

  useEffect(() => {
    const end = Date.now() + startsInMs;
    const timer = setInterval(() => setSeconds(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 100);
    return () => clearInterval(timer);
  }, [startsInMs]);

  return (
    <p className={compact ? "question-timer" : "countdown"} data-testid="countdown" aria-live={compact ? "off" : "polite"}>
      {compact && "الوقت المتبقي "}
      {seconds}
      {compact && " ثانية"}
    </p>
  );
}
