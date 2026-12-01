import {
  NextResponse,
} from "next/server";

import {
  IntentError,
  validatePredictionIntent,
} from "../../../../../lib/memedictions-intent-v3";

import {
  assertMonetaryOperationsEnabled,
} from "../../../../../lib/memedictions-monetary-v3";

export const runtime = "nodejs";

export const dynamic = "force-dynamic";

const MAX_BODY = 4096;

function response(
  status: number,
  code: string
) {

  return NextResponse.json(
    {
      ok: false,
      network: "devnet",
      code,
      monetaryOperationsEnabled: false,
      transactionPrepared: false,
      broadcastAllowed: false,
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(req: Request) {

  const type =
    req.headers.get("content-type") ?? "";

  if (
    type.split(";")[0].trim().toLowerCase()
    !== "application/json"
  ) {
    return response(
      415, "UNSUPPORTED_CONTENT_TYPE"
    );
  }

  const length =
    req.headers.get("content-length");

  if (
    length !== null &&
    (
      !/^\d+$/.test(length) ||
      Number(length) > MAX_BODY
    )
  ) {
    return response(
      413, "PAYLOAD_TOO_LARGE"
    );
  }

  if (!req.body) {
    return response(400, "EMPTY_BODY");
  }

  const reader = req.body.getReader();

  const chunks: Uint8Array[] = [];

  let size = 0;

  try {

    while (true) {

      const result = await reader.read();

      if (result.done) break;

      size += result.value.byteLength;

      if (size > MAX_BODY) {

        await reader.cancel();

        return response(
          413, "PAYLOAD_TOO_LARGE"
        );
      }

      chunks.push(result.value);
    }

  } catch {

    return response(400, "INVALID_BODY");

  } finally {

    reader.releaseLock();

  }

  let input: unknown;

  try {

    const raw = Buffer.concat(chunks);

    input = JSON.parse(
      new TextDecoder(
        "utf-8", { fatal: true }
      ).decode(raw)
    );

  } catch {

    return response(400, "INVALID_JSON");

  }

  try {

    validatePredictionIntent(input);

  } catch (error) {

    if (error instanceof IntentError) {

      return response(
        400, error.message
      );
    }

    return response(
      500, "INTENT_VALIDATION_FAILED"
    );
  }

  try {

    assertMonetaryOperationsEnabled();

  } catch {

    return response(
      503, "MONETARY_OPERATIONS_DISABLED"
    );
  }

  // Mandatory unconditional gate.
  // No transaction construction, signing,
  // RPC mutation or broadcasting.

  return response(
    503, "LIVE_PREPARATION_NOT_IMPLEMENTED"
  );
}
