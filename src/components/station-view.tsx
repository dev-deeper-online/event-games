"use client";

import Link from "next/link";
import { EventBrand } from "@/components/event-brand";
import { GameArtwork } from "@/components/game-artwork";
import { Leaderboard } from "@/components/leaderboard";
import { MillionView } from "@/components/million-view";
import { QuizMatch, StopMatch, useCommand } from "@/components/quiz-view";
import { JoinPanel } from "@/components/qr-code";
import { tokenKey, type StationRole } from "@/lib/protocol/device";
import { formatPrize } from "@/lib/protocol/million";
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
  const waiting = !display && round === null;
  const replay = role === "guest" && !waiting ? <PlayAgain snapshot={snapshot} send={send} /> : null;
  const artworkInHeader = display && gameType === "million";
  const artwork = <GameArtwork gameType={gameType} display={display} inBrandHeader={artworkInHeader} />;
  const header = artworkInHeader ? <EventBrand>{artwork}</EventBrand> : <><EventBrand />{artwork}</>;

  if (display && stopNotice) return <section className="match" role="status">{header}<h1>انتهت الجولة</h1>
    <p>{stopNotice.reason === "display" ? "أوقف المشرف الجولة." : "انقطع اتصال أحد اللاعبين."}</p></section>;

  if (display && gameType === "million" && !running) return <>
    {header}
    <div className="idle million-idle">
      <div className="million-idle-aside">
        <Participants snapshot={snapshot} />
        {millionRound && <MillionView round={millionRound} role={role} send={send} />}
        <JoinPanel code={snapshot.code} />
      </div>
      <Leaderboard entries={leaderboard ?? []} gameType={gameType} />
    </div>
  </>;

  return <>
    {header}
    {display && <Participants snapshot={snapshot} />}
    {gameType === "quiz" && match && <QuizMatch match={match} role={role} send={send} />}
    {gameType === "quiz" && display && match && match.phase !== "complete" && <StopMatch key={match.id} matchId={match.id} send={send} />}
    {millionRound && <MillionView round={millionRound} role={role} send={send} replay={replay} />}
    {waiting && <Lobby snapshot={snapshot} send={send} />}
    {!millionRound && replay}
    {display && !running && <div className="idle"><JoinPanel code={snapshot.code} />{leaderboard && <Leaderboard entries={leaderboard} gameType={gameType} />}</div>}
  </>;
}

function Participants({ snapshot: { gameType, match, millionRound, seats } }: { snapshot: Snapshot }) {
  const seated = seats.flatMap(({ role, name }) => isPlayer(role) && name ? [{ role, name }] : []);
  const played = match ? Object.entries(match.players).map(([role, player]) => ({ role, ...player })) : [];
  if (millionRound) played.push({ role: "player1", name: millionRound.playerName, score: millionRound.total });

  const round = match ?? millionRound;
  const players = (!round || round.phase === "complete") && seated.length ? seated : played;
  if (!players.length) return null;

  return (
    <ul className="participants" aria-label="المشاركون">
      {players.map((player) => (
        <li key={player.role}>
          <bdi>{player.name}</bdi>
          {"score" in player && <strong className="numeric">{gameType === "million" ? formatPrize(player.score) : player.score}</strong>}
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
    {me.ready ? <p className="hint">{gameType === "quiz" ? "بانتظار اللاعب الآخر." : "سيبدأ التحدي قريباً."}</p> : <>
      {error && <p role="alert">{error}</p>}<button type="button" disabled={pending} onClick={() => run("/api/ready", {})}>أنا جاهز</button>
    </>}</section>;
}
