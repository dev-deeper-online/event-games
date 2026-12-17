import { presentDeviceIds } from "../src/lib/ably";
import { tokenKey } from "../src/lib/protocol/device";
import type { Snapshot } from "../src/lib/protocol/snapshot";
import { createSession, expect, join, readyButton, snapshotByApi, test } from "./station";

test("a reloaded device shows the current state without joining again", async ({ newDevice }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");
  const player = await newDevice();
  await join(player, code, "Amira");
  await readyButton(player).click();

  await display.reload();
  await expect(display.getByRole("list", { name: "المشاركون" })).toHaveText("Amira");

  await player.reload();
  await expect(player.getByRole("img", { name: "خبير السوق" })).toBeVisible();
  await expect(player.getByText("بانتظار اللاعب الآخر.")).toBeVisible();
});

test("a device that lost its connection catches up when it returns", async ({ newDevice }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");
  const participants = display.getByRole("list", { name: "المشاركون" });

  await display.context().setOffline(true);
  await join(await newDevice(), code, "Bilal");
  await expect(participants).toHaveCount(0);

  await display.context().setOffline(false);
  await expect(participants).toHaveText("Bilal");
});

test("a player's presence returns when they reopen the session without joining again", async ({ newDevice, request }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");
  const player = await newDevice();
  await join(player, code, "Amira");
  const displayToken = await display.evaluate((key) => localStorage.getItem(key)!, tokenKey(code, "display"));
  const snapshot: Snapshot = await snapshotByApi(request, displayToken);
  const playerId = snapshot.seats.find((seat) => seat.role === "player1")?.deviceIds[0];
  expect(playerId).toBeDefined();

  const connected = () => expect.poll(async () => [...await presentDeviceIds(code)], { timeout: 45_000 });
  await connected().toContain(playerId);

  const sessionUrl = player.url();
  await player.goto("about:blank");
  await connected().not.toContain(playerId);

  await player.goto(sessionUrl);
  await expect(player.getByText("أنت مسجل باسم Amira.")).toBeVisible();
  await connected().toContain(playerId);
});
