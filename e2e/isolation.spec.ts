import { bearer, createSession, createSessionByApi, expect, join, joinByApi, test } from "./station";
import { presentDeviceIds } from "../src/lib/ably";

test("two sessions running at once keep their own state", async ({ newDevice }) => {
  const quizDisplay = await newDevice();
  // Focus on session messages, since the display also gets its own presence and event leaderboard updates.
  const sessionMessages: string[] = [];
  quizDisplay.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      const { action, channel } = JSON.parse(String(payload));
      if (action === 15 && channel?.startsWith("session:")) sessionMessages.push(channel);
    }),
  );
  const quiz = await createSession(quizDisplay, "quiz");
  const million = await createSession(await newDevice(), "million");
  await expect.poll(async () => (await presentDeviceIds(quiz)).size).toBe(1);

  await join(await newDevice(), million, "Amira");
  await join(await newDevice(), quiz, "Bilal");

  await expect(quizDisplay.getByRole("list", { name: "المشاركون" })).toHaveText("Bilal");
  await expect.poll(() => sessionMessages).toContain(`session:${quiz}`);
  expect(sessionMessages).not.toContain(`session:${million}`);
});

test("a device's live-update credentials cover its own session only", async ({ request }) => {
  const mine = await createSessionByApi(request);
  await createSessionByApi(request);
  const player = await joinByApi(request, mine.code);

  const tokenRequest = await (await request.get("/api/ably-token", { headers: bearer(player.token) })).json();

  expect(JSON.parse(tokenRequest.capability)).toEqual({ [`session:${mine.code}`]: ["presence", "subscribe"] });
});
