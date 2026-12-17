import { millionContent } from "../src/lib/million";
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

test("Million Challenge uses its own artwork, feedback, and live leaderboard", async ({ newDevice }) => {
  const display = await newDevice();
  const code = await createSession(display, "million");
  const viewer = await newDevice();
  await createSession(viewer, "million");

  await expect(display.getByRole("img", { name: "رمز QR للانضمام" })).toBeVisible();
  const leaderboard = display.getByRole("region", { name: "ترتيب المشاركين" });
  await expect(leaderboard).toBeVisible();
  await expect(leaderboard.getByRole("heading")).toHaveCount(0);

  const branding = await Promise.all(["SC Johnson - A family company", "القمة", "تحدي المليون"].map(async (name) => {
    const image = display.getByRole("img", { name, exact: true });
    await expect(image).toBeVisible();
    return (await image.boundingBox())!;
  }));
  expect(branding[2].y).toBeGreaterThanOrEqual(Math.max(branding[0].y + branding[0].height, branding[1].y + branding[1].height));
  expect(branding[2].width).toBeLessThanOrEqual(304);

  const player = await newDevice();
  await player.setViewportSize({ width: 320, height: 568 });
  await player.goto(`/join/${code}`);
  await expect(player.getByRole("img", { name: "تحدي المليون" })).toBeVisible();
  await expect(player.getByRole("heading", { name: "انضم إلى التحدي" })).toHaveCount(0);
  const name = `ضيف ${code}`;
  await player.getByLabel("اسمك").fill(name);
  await player.getByRole("button", { name: "انضمام" }).click();
  const participants = display.getByRole("list", { name: "المشاركون" });
  await expect(participants.getByText(name, { exact: true })).toBeVisible();
  const playerLogo = player.getByRole("main").getByRole("img", { name: "تحدي المليون" });
  await expect(playerLogo).toHaveCSS("width", "224px");
  await readyButton(player).click();

  const choices = player.getByRole("group", { name: "اختر إجابة" });
  const questionPanel = player.locator(".million-panel");
  const replay = player.getByRole("button", { name: "العب مرة أخرى" });
  const summary = player.getByRole("heading", { name: "انتهى التحدي" });
  for (let number = 1; number <= millionContent.questionsPerRound; number++) {
    await expect(player.getByText(`السؤال ${number} من ${millionContent.questionsPerRound}`)).toBeVisible();
    const prompt = await player.getByRole("heading", { level: 2 }).innerText();
    const question = millionContent.questions.find((candidate) => candidate.prompt === prompt)!;
    const index = number === 1 ? (question.answer + 1) % question.choices.length : question.answer;
    const answer = choices.getByRole("button", { name: question.choices[index], exact: true });
    if (number === 1) {
      await expect(player.getByText("رصيدك", { exact: true })).toBeVisible();
      await expect(questionPanel.getByText("رصيدك", { exact: true })).toHaveCount(0);
    }
    if (number === millionContent.questionsPerRound) {
      // An idle display fetches the new event standings when the round commits.
      await Promise.all([
        viewer.waitForResponse((response) => new URL(response.url()).pathname === "/api/snapshot" && response.ok()),
        (async () => {
          await answer.click();
          const finalFeedback = player.locator(".million-result-panel").getByRole("status");
          await expect(finalFeedback).toContainText("إجابة صحيحة");
          await expect(summary).toHaveCount(0);
          await expect(replay).toHaveCount(0);
        })(),
      ]);
    } else {
      await answer.click();
    }
    if (number === 1) {
      const feedback = player.getByRole("status").filter({ hasText: "إجابة غير صحيحة" });
      await expect(feedback).toHaveCount(1);
      await expect(feedback.getByText("انتظر السؤال التالي.")).toBeVisible();
      await expect(questionPanel).toBeInViewport({ ratio: 1 });
      await expect(choices).toHaveCount(0);
      await expect(questionPanel.getByRole("heading", { name: prompt, exact: true })).toHaveCount(0);
      await expect(player.getByText(name, { exact: true })).not.toBeVisible();
      await expect(participants.getByText(name, { exact: true })).toBeVisible();
    }
  }
  await expect(summary).toBeVisible();
  await expect(player.locator(".million-result-panel")).toHaveCount(0);
  await expect(player.getByText("إجمالي جائزتك: 900,000")).toBeVisible();
  await replay.click();
  await expect(readyButton(player)).toBeVisible();
  await expect(leaderboard).toBeVisible();
  await expect(display.getByRole("img", { name: "تحدي المليون" })).toBeVisible();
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
