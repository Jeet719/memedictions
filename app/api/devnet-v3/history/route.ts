import {
  createHistoryHandler,
} from "../../../../lib/memedictions-history-api-v3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const handler =
  createHistoryHandler();

export async function GET(
  request: Request
) {

  return handler(request);

}
