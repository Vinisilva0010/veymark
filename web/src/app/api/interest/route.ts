import { NextRequest } from "next/server";
import { requireUser } from "@/lib/session";
import { recordInterest, listInterest } from "@backend/services/interest";
import { verifyTurnstile } from "@backend/services/turnstile";
import { notifyInterest } from "@backend/services/notify";

/**
 * Manufacturers asking for access.
 *
 * POST is public — that is the point of the form. GET is not: the rows hold
 * other people's names and email addresses, so reading them requires a
 * signed-in panel user.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  // Behind a CDN the client address arrives in a header; the first entry is
  // the original caller.
  const sourceIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;

  try {
    // Checked before anything is written, so a failed challenge never leaves
    // a row behind.
    await verifyTurnstile(body.turnstileToken, sourceIp);

    await recordInterest({
      kind: body.kind === "waitlist" ? "waitlist" : "manufacturer",
      company: body.company as string,
      contactName: body.contactName as string,
      email: body.email as string,
      partsMade: body.partsMade as string,
      problem: body.problem as string | undefined,
      sourceIp,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not record that";
    return Response.json({ error: message }, { status: 400 });
  }

  // Only after the row is saved. Awaited because a serverless function may
  // stop as soon as it answers; notifyInterest never throws and waits at most
  // a few seconds.
  await notifyInterest({
    kind: body.kind === "waitlist" ? "waitlist" : "manufacturer",
    company: body.company,
    contactName: body.contactName,
    partsMade: body.partsMade,
    problem: body.problem,
  });

  return Response.json({ ok: true }, { status: 201 });
}

export async function GET() {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const entries = await listInterest();
  return Response.json({ entries });
}
