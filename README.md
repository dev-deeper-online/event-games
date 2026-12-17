# Event games

A live two-player quiz and a single-player Million Challenge with a shared display and player tablets or phones.
The SC Johnson event spec is [issue #22](https://github.com/dev-deeper-online/event-games/issues/22).

## Run it locally

You need Node.js 22 or later, Postgres, and a free [Ably](https://ably.com) app.

```sh
npm install
cp .env.example .env.local   # fill in ABLY_API_KEY, and create the database it points to
npm run db:migrate
npm run dev
```

Open `/new` on the screen that will be the display to start a session. The idle display shows a QR code
(and the short code) that opens `/join/<code>` on a guest's phone. Guests enter only their name, the server
gives them a free slot, and they press Ready. When every slot is Ready, a countdown runs on every device and
the round starts. When a round ends the slots are freed, so the next guests can scan the same display.

## Questions and game settings

`content/sc-johnson-question-banks.json` holds both question banks. Each question has a unique
`prompt`, at least two `choices`, and an `answer` index counting from zero.

`content/quiz.json` holds the quiz settings:

- `questionsPerMatch`: how many questions each match draws, at random and without repeats.
- `pauseSeconds`: the wait between a question closing and the next one opening.
- `disconnectGraceSeconds`: how long the server waits after either player misses a check-in.
- `scoring`: a correct answer earns `start` points, minus `lostPerSecond` for each second
  since the question opened, never less than `floor`.

`content/million.json` holds the number of questions per round, the prize for each question position,
and the countdown and pause timings. Changes take effect on deploy. A running round keeps the questions
it drew and the prizes it started with.

## Checks

```sh
npm run lint
npm run typecheck
npx playwright install chromium   # once
npm run test:e2e                  # migrates, builds, and serves on port 3100
```

The browser tests use the real Ably service and the database in `DATABASE_URL`.
CI runs all of these on every push and reads the key from the `ABLY_API_KEY` repository secret.

## Deploy to Vercel

1. In Vercel, import this repository. The framework preset is Next.js.
2. In the project's Storage tab, add a Neon Postgres database. It sets `DATABASE_URL`.
   Pick the region closest to the venue, and set the same region under Settings > Functions.
3. Under Settings > Environment Variables, add `ABLY_API_KEY` with the Ably app's root key.
4. Deploy. The `vercel-build` script applies pending database migrations before building.

## How pairing and live sync work

- A session has a six character join code. Each device that joins has its own secret token,
  kept in the browser, so a reload keeps its seat. The joining browser creates the token,
  so a join can safely be retried when the reply is lost.
- Postgres is the source of truth. After a change commits, the server publishes a `changed`
  message on the session's Ably channel. Devices fetch a new snapshot on changes and on every
  connect and reconnect.
- Ably presence tracks which devices are connected to each session. Displays also listen
  for event-wide leaderboard changes for their game.
  Only the server publishes.

## How Million Challenge works

A round draws five distinct questions at random. Each correct answer adds its prize to the total.
A wrong answer adds zero and the round continues. The maximum total is 1,000,000. The display and
player see the same running total and final prize. Once the round ends, the display can accept another guest.
The Million Challenge leaderboard ranks completed rounds across sessions by their final prize total.
It shows the first ten places, including any ties at the cutoff.

## How a quiz match works

- The server serializes taps by locking the match row. An answer is scored on the time it reached the server.
- A first wrong answer locks out that player and opens one retry for the opponent.
  The opponent's next snapshot enables a fresh tap, scored from the original question opening.
  If both answer wrong, the question closes with no points.
- No server timer opens the next question. Its opening time is saved when the previous one closes,
  and each device asks for a new snapshot at that moment.
- The correct choice never leaves the server.
- The display can stop a running match. Player devices check in while a match is running. Once a
  player's deadline expires, the next station request discards the match and the display briefly explains why it stopped.
- The leaderboard ranks both players from every completed quiz match across sessions. Equal scores
  share a rank, and everyone tied at the last place appears. Its size is `leaderboardSize` in `content/quiz.json` (default 10).
- `countdownSeconds` (default 3) is the countdown before a round; `abandonSeconds` (default 60) is how long a seat
  that is not Ready and not connected is kept before another guest may take it. `content/million.json` has both too.

Known limits:

- Two taps that reach the server within a few milliseconds of each other may be accepted in either order.

- Starting a session needs no sign-in: anyone who knows the address can create one.
