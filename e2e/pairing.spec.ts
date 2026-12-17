import { createSession, expect, join, readyButton, seatStatus, test } from "./station";

test("creating a session opens its display with a QR code to the join page and the short code", async ({ newDevice, baseURL }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");

  await expect(display.getByRole("heading", { name: "الشاشة" })).toBeVisible();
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

test("the display shows players, their names and Ready as they join and leave", async ({ newDevice }) => {
  const display = await newDevice();
  const code = await createSession(display, "quiz");
  await expect(seatStatus(display, "الشاشة")).toHaveText("متصل");
  await expect(seatStatus(display, "اللاعب الأول")).toHaveText("بانتظار الانضمام");
  await expect(seatStatus(display, "اللاعب الثاني")).toHaveText("بانتظار الانضمام");

  const player = await newDevice();
  await join(player, code, "Amira");
  await expect(seatStatus(display, "اللاعب الأول")).toHaveText("متصل");
  await expect(display.getByRole("list", { name: "الأجهزة" }).getByText("Amira")).toBeVisible();

  await readyButton(player).click();
  await expect(player.getByText("بانتظار اللاعب الآخر.")).toBeVisible();
  await expect(display.getByTestId("seat-ready")).toHaveCount(1);

  await player.goto("about:blank");
  await expect(seatStatus(display, "اللاعب الأول")).toHaveText("غير متصل");
});

test("the Million Challenge station has a single player slot", async ({ newDevice }) => {
  const display = await newDevice();
  await createSession(display, "million");

  await expect(seatStatus(display, "اللاعب الأول")).toHaveText("بانتظار الانضمام");
  await expect(seatStatus(display, "اللاعب الثاني")).toHaveCount(0);
  await expect(display.getByRole("img", { name: "رمز QR للانضمام" })).toBeVisible();
  await expect(display.getByRole("table", { name: "ترتيب المشاركين" })).toHaveCount(0);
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
  await expect(player.getByRole("heading", { name: "اللاعب الأول" })).toBeVisible();
});
