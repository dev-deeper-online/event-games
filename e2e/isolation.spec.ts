import { bearer, createSession, createSessionByApi, expect, join, joinByApi, seatStatus, test } from "./station";

test("two sessions running at once keep their own state", async ({ newDevice }) => {
  const quizDisplay = await newDevice();
  const quiz = await createSession(quizDisplay, "quiz");
  const millionDisplay = await newDevice();
  const million = await createSession(millionDisplay, "million");

  // Ably protocol actions 14 and 15 carry presence and channel messages; the rest is housekeeping.
  const updates: string[] = [];
  quizDisplay.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if ([14, 15].includes(JSON.parse(String(payload)).action)) updates.push(String(payload));
    }),
  );
  await quizDisplay.reload();
  await expect(seatStatus(quizDisplay, "الشاشة")).toHaveText("متصل");
  const before = updates.length;

  await join(await newDevice(), million, "Amira");
  await expect(seatStatus(millionDisplay, "اللاعب الأول")).toHaveText("متصل");
  expect(updates.slice(before)).toEqual([]);

  // A change in the quiz session proves its display was listening, so the silence above means something.
  await join(await newDevice(), quiz, "Bilal");
  await expect(seatStatus(quizDisplay, "اللاعب الأول")).toHaveText("متصل");
  await expect(seatStatus(quizDisplay, "اللاعب الثاني")).toHaveText("بانتظار الانضمام");
  expect(updates.length).toBeGreaterThan(before);
});

test("a device's live-update credentials cover its own session only", async ({ request }) => {
  const mine = await createSessionByApi(request);
  await createSessionByApi(request);
  const player = await joinByApi(request, mine.code);

  const tokenRequest = await (await request.get("/api/ably-token", { headers: bearer(player.token) })).json();

  expect(JSON.parse(tokenRequest.capability)).toEqual({ [`session:${mine.code}`]: ["presence", "subscribe"] });
});
