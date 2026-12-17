import { publishChanged, publishLeaderboardChanged } from "@/lib/ably";
import { submitMillionAnswer } from "@/lib/million";
import { asDevice, refuse } from "@/lib/route";

const roundIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  // Read the clock first: this is the arrival time the answer is scored on.
  const receivedAt = Date.now();

  return asDevice(request, async (device) => {
    if (device.gameType !== "million") return refuse({ error: "This is not a Million Challenge session.", status: 403 });
    // The display watches the round; only the player answers it.
    if (device.role !== "player1") return refuse({ error: "Only the player can answer.", status: 403 });

    const body = await request.json().catch(() => null);
    if (typeof body?.roundId !== "string" || !roundIdPattern.test(body.roundId) ||
        !Number.isInteger(body.question) || !Number.isInteger(body.choice)) {
      return refuse({ error: "Send a round, a question number and a choice.", status: 400 });
    }

    const result = await submitMillionAnswer(device, body.roundId, body.question, body.choice, receivedAt);
    if ("error" in result) return refuse(result);

    await Promise.all([publishChanged(device.code), result.completed && publishLeaderboardChanged("million")]);
    return Response.json({}, { status: 201 });
  });
}
