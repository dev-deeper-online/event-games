"use client";

import Link from "next/link";
import { EventBrand } from "@/components/event-brand";
import { GameArtwork } from "@/components/game-artwork";
import { Leaderboard } from "@/components/leaderboard";
import { MillionView } from "@/components/million-view";
import { QuizMatch, StartMatch, StopMatch, useCommand } from "@/components/quiz-view";
import { JoinPanel } from "@/components/qr-code";
import { joiningOpen } from "@/lib/event";
import { tokenKey, type StationRole } from "@/lib/protocol/device";
import { isPlayer } from "@/lib/protocol/roles";
import type { Snapshot } from "@/lib/protocol/snapshot";
import { useStation, type Send } from "@/lib/use-station";

export function NotJoined() {
  return <main><EventBrand /><h1>هذا الجهاز غير مسجل</h1><p>امسح رمز QR على الشاشة أو أدخل رمز الجلسة للانضمام.</p>
    <Link className="button" href="/">الانضمام برمز</Link></main>;
}

export function StationView({ code, role }: { code: string; role: StationRole }) {
  const { snapshot, connection, rejected, send } = useStation(code, role);
  if (rejected) return <NotJoined />;
  return <main className={role === "display" ? "wide" : undefined} dir="rtl">
    {connection === "failed" && <p role="alert">تعذر الاتصال بالجلسة. أعد تحميل الصفحة للمحاولة مرة أخرى.</p>}
    {snapshot ? <Session snapshot={snapshot} send={send} /> : <p>جارٍ تحميل الجلسة…</p>}
  </main>;
}

function Session({ snapshot, send }: { snapshot: Snapshot; send: Send }) {
  const { role, match, millionRound, leaderboard, stopNotice, gameType } = snapshot;
  const display = role === "display";
  const round = match ?? millionRound;
  const running = round !== null && round.phase !== "complete";
  const showingFinalResult = match?.phase === "complete" && match.finalResultRemainingMs !== undefined;
  const waiting = !display && round === null;
  const replay = role === "guest" && !waiting ? <PlayAgain snapshot={snapshot} send={send} /> : null;
  const artwork = <GameArtwork gameType={gameType} display={display} inBrandHeader={display} />;
  const header = display ? <EventBrand>{artwork}</EventBrand> : <><EventBrand />{artwork}</>;

  const join = joiningOpen ? <JoinPanel code={snapshot.code} /> : <ClosingThanks />;

  if (display && gameType === "million") return <>
    {header}
    <div className="idle">
      {join}
      <Leaderboard entries={leaderboard ?? []} gameType={gameType} />
    </div>
  </>;

  if (display && stopNotice) return <section className="match" role="status">{header}<h1>انتهت الجولة</h1>
    <p>{stopNotice.reason === "display" ? "أوقف المشرف الجولة." : "انقطع اتصال أحد اللاعبين."}</p></section>;

  if (display && !running && !showingFinalResult) return <>
    {header}
    <div className="idle">
      <div className="idle-aside">
        {join}
        {joiningOpen && <StartMatch readyCount={snapshot.seats.filter(({ role, ready }) => isPlayer(role) && ready).length} send={send} />}
      </div>
      <Leaderboard entries={leaderboard ?? []} gameType={gameType} />
    </div>
  </>;

  if (display && match) return <>
    {header}
    <div className="idle">
      <div className="idle-aside">
        {join}
        {match.phase !== "complete" && <StopMatch key={match.id} matchId={match.id} send={send} />}
      </div>
      <div className="quiz-live">
        <Participants match={match} />
        <QuizMatch match={match} send={send} />
      </div>
    </div>
  </>;

  return <>
    {header}
    {match && <QuizMatch match={match} send={send} />}
    {millionRound && <MillionView round={millionRound} role={role} send={send} replay={replay} />}
    {waiting && <Lobby snapshot={snapshot} send={send} />}
    {!millionRound && replay}
  </>;
}

/** Shown in place of the join QR code once the event is over and prizes are handed out. */
function ClosingThanks() {
  return <section className="join-panel thank-you" aria-label="شكراً">
    <p>شكراً لمشاركتكم!</p>
    <p>انتهت المسابقة وتم توزيع الجوائز على الفائزين.</p>
  </section>;
}

function Participants({ match }: { match: NonNullable<Snapshot["match"]> }) {
  return (
    <ul className="participants" aria-label="المشاركون">
      {Object.entries(match.players).map(([id, { name, score }]) => (
        <li key={id}>
          <bdi>{name}</bdi>
          <strong className="numeric">{score}</strong>
        </li>
      ))}
    </ul>
  );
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
    {me.ready ? <p className="hint">{gameType === "quiz" ? "بانتظار المشرف لبدء المباراة." : "سيبدأ التحدي قريباً."}</p> : <>
      {error && <p role="alert">{error}</p>}<button type="button" disabled={pending} onClick={() => run("/api/ready", {})}>أنا جاهز</button>
    </>}</section>;
}
