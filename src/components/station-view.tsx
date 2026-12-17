"use client";

import Link from "next/link";
import { EventBrand } from "@/components/event-brand";
import { MillionView } from "@/components/million-view";
import { QuizLeaderboard, QuizMatch, StopMatch, useCommand } from "@/components/quiz-view";
import { JoinPanel } from "@/components/qr-code";
import { tokenKey, type StationRole } from "@/lib/protocol/device";
import { gameLabels, roleLabels } from "@/lib/protocol/roles";
import type { Snapshot } from "@/lib/protocol/snapshot";
import { useStation, type Send, type Station } from "@/lib/use-station";

const connectionLabels: Record<Station["connection"], string> = {
  connecting: "جارٍ الاتصال…", connected: "متصل", reconnecting: "إعادة الاتصال…", failed: "تعذر الاتصال. أعد تحميل الصفحة.",
};

export function NotJoined() {
  return <main><EventBrand /><h1>هذا الجهاز غير مسجل</h1><p>امسح رمز QR على الشاشة أو أدخل رمز الجلسة للانضمام.</p>
    <Link className="button" href="/">الانضمام برمز</Link></main>;
}

export function StationView({ code, role }: { code: string; role: StationRole }) {
  const { snapshot, present, connection, rejected, send } = useStation(code, role);
  if (rejected) return <NotJoined />;
  return <main className={role === "display" ? "wide" : undefined} dir="rtl">
    <p className="connection" role="status" data-state={connection}>{connectionLabels[connection]}</p>
    {snapshot ? <Session snapshot={snapshot} present={connection === "connected" ? present : null} send={send} /> : <p>جارٍ تحميل الجلسة…</p>}
  </main>;
}

function Session({ snapshot, present, send }: { snapshot: Snapshot; present: Station["present"]; send: Send }) {
  const { role, match, millionRound, leaderboard, stopNotice, gameType } = snapshot;
  const display = role === "display";
  const running = gameType === "quiz" ? match !== null && match.phase !== "complete" : millionRound !== null && millionRound.phase !== "complete";
  const matchOnly = running && display;
  const waiting = !display && (gameType === "quiz" ? !match : !millionRound);

  if (display && stopNotice) return <section className="match" role="status"><EventBrand /><h1>انتهت الجولة</h1>
    <p>{stopNotice.reason === "display" ? "أوقف المشرف الجولة." : "انقطع اتصال أحد اللاعبين."}</p></section>;

  return <>
    <EventBrand />
    {!matchOnly && <header className="session-header"><p className="eyebrow">جلسة {gameLabels[gameType]}</p><h1>{roleLabels[role]}</h1></header>}
    {gameType === "quiz" && match && <QuizMatch match={match} role={role} send={send} />}
    {gameType === "quiz" && display && match && match.phase !== "complete" && <StopMatch key={match.id} matchId={match.id} send={send} />}
    {gameType === "million" && <MillionView round={millionRound} snapshot={snapshot} send={send} />}
    {waiting && <Lobby snapshot={snapshot} send={send} />}
    {role === "guest" && !waiting && <PlayAgain snapshot={snapshot} send={send} />}
    {display && !running && <div className="idle"><JoinPanel code={snapshot.code} />{gameType === "quiz" && leaderboard && <QuizLeaderboard entries={leaderboard} />}</div>}
    {!display && gameType === "quiz" && leaderboard && <QuizLeaderboard entries={leaderboard} />}
    {display && !running && <Devices seats={snapshot.seats} present={present} />}
  </>;
}

function PlayAgain({ snapshot: { code, me }, send }: { snapshot: Snapshot; send: Send }) {
  const { run, pending, error } = useCommand(send);
  const again = () => run("/api/join", { code, name: me.name, token: localStorage.getItem(tokenKey(code, "player")) });
  return <>{error && <p role="alert">{error}</p>}<button type="button" disabled={pending || !me.name} onClick={again}>العب مرة أخرى</button></>;
}

function Lobby({ snapshot, send }: { snapshot: Snapshot; send: Send }) {
  const { run, pending, error } = useCommand(send);
  const { me, role, gameType } = snapshot;
  if (role === "guest") return <PlayAgain snapshot={snapshot} send={send} />;
  return <section className="lobby"><p>أنت مسجل باسم <strong><bdi>{me.name}</bdi></strong>.</p>
    {me.ready ? <p className="hint">{gameType === "quiz" ? "بانتظار اللاعب الآخر." : "سيبدأ التحدي قريباً."}</p> : <>
      {error && <p role="alert">{error}</p>}<button type="button" disabled={pending} onClick={() => run("/api/ready", {})}>أنا جاهز</button>
    </>}</section>;
}

const seatLabels = { open: "بانتظار الانضمام", unknown: "جارٍ التحقق…", connected: "متصل", away: "غير متصل" };
function Devices({ seats, present }: { seats: Snapshot["seats"]; present: Station["present"] }) {
  const statusOf = (deviceIds: string[]): keyof typeof seatLabels => !deviceIds.length ? "open" : !present ? "unknown" : deviceIds.some((id) => present.has(id)) ? "connected" : "away";
  return <ul className="rows devices" aria-label="الأجهزة">{seats.map(({ role, deviceIds, name, ready }) => {
    const status = statusOf(deviceIds);
    return <li key={role}><span>{roleLabels[role]}{name && <strong className="seat-name"><bdi>{name}</bdi></strong>}</span>
      {ready && <span data-testid="seat-ready">جاهز</span>}<span data-testid="seat-status" data-state={status}>{seatLabels[status]}</span></li>;
  })}</ul>;
}
