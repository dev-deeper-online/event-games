import { createSession, expect, join, readyButton, test } from "./station";

test("creating a session opens its display with a QR code to the join page and the short code", async ({ newDevice, baseURL }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");

  await expect(display.getByRole("img", { name: "خبير السوق" })).toBeVisible();
  const qr = display.getByRole("img", { name: "رمز QR للانضمام" });
  await expect(qr).toBeVisible();
  await expect(qr.locator("svg path")).not.toHaveCount(0);
  await expect(qr).toHaveAttribute("data-url", `${baseURL}/join/${code}`);
  await expect(display.getByTestId("join-code")).toHaveText(code);

  // Scanning the code opens this address on a guest's phone.
  const guest = await newDevice();
  await guest.goto(await qr.getAttribute("data-url") as string);
  await expect(guest.getByLabel("اسمك")).toBeVisible();
});

test("the display shows the joined player and their phone can mark ready", async ({ newDevice }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");

  const player = await newDevice();
  await join(player, code, "Amira");
  await expect(display.getByRole("list", { name: "المشاركون" }).getByText("Amira")).toBeVisible();

  await readyButton(player).click();
  await expect(player.getByText("بانتظار اللاعب الآخر.")).toBeVisible();
});

test("the Million Challenge display offers a join QR code without a quiz leaderboard", async ({ newDevice }) => {
  const display = await newDevice();
  await createSession(display, "million");

  await expect(display.getByRole("img", { name: "رمز QR للانضمام" })).toBeVisible();
  await expect(display.getByRole("region", { name: "ترتيب المشاركين" })).toHaveCount(0);
});

test("a join code can be typed in lower case with spaces", async ({ newDevice }) => {
  const code = await createSession(await newDevice(), "quiz");

  const player = await newDevice();
  await player.goto("/");
  await player.getByLabel("رمز الانضمام").fill(` ${code.slice(0, 3).toLowerCase()} ${code.slice(3).toLowerCase()} `);
  await player.getByRole("button", { name: "متابعة" }).click();
  await player.getByLabel("اسمك").fill("Amira");
  await player.getByRole("button", { name: "انضمام" }).click();

  await expect(player.getByText("أنت مسجل باسم Amira.")).toBeVisible();
  await expect(player.getByRole("img", { name: "خبير السوق" })).toBeVisible();
});
