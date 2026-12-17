import { publishChanged } from "@/lib/ably";
import { startGroupMatch } from "@/lib/quiz";
import { asDevice, refuse } from "@/lib/route";

export const POST = (request: Request) => asDevice(request, async (device) => {
  const refusal = await startGroupMatch(device, Date.now());
  if (refusal) return refuse(refusal);

  await publishChanged(device.code);
  return Response.json({}, { status: 201 });
});
