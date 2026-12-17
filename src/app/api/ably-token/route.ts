import { tokenRequestFor } from "@/lib/ably";
import { asDevice, refuse } from "@/lib/route";

export const GET = (request: Request) =>
  asDevice(request, async (device) => {
    if (device.gameType !== "quiz") return refuse({ error: "Live channels are for Quiz sessions.", status: 403 });
    return Response.json(await tokenRequestFor(device), { headers: { "cache-control": "no-store" } });
  });
