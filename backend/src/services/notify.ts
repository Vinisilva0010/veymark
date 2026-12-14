/**
 * Telegram notice when someone fills in the access form.
 *
 * Until now a new enquiry was only visible by opening the panel, so a
 * manufacturer could wait days for an answer. This sends one short message to
 * the founders' Telegram chat right after the row is saved.
 *
 * - Optional. Without TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID nothing is sent.
 * - Never breaks the form. The enquiry is already saved; a failed or slow
 *   notice is logged and ignored, and the wait is capped.
 * - Holds as little personal data as it can. The email address is not sent;
 *   it stays in the panel, behind the login.
 * - Plain text, no parse mode, so whatever a visitor types cannot turn into
 *   formatting or links in the message.
 */
import type { InterestKind } from "./interest";

const TIMEOUT_MS = 5000;
const FIELD_MAX = 300;
const MESSAGE_MAX = 3500;

/** Fields as the visitor sent them; anything that is not text shows as "-". */
export interface InterestNotice {
  kind: InterestKind;
  company?: unknown;
  contactName?: unknown;
  partsMade?: unknown;
  problem?: unknown;
}

type Fetch = typeof fetch;

function field(value: unknown): string {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!text) return "-";
  return text.length > FIELD_MAX ? `${text.slice(0, FIELD_MAX)}...` : text;
}

/** The message text. Exported for tests. */
export function noticeText(entry: InterestNotice): string {
  const lines =
    entry.kind === "waitlist"
      ? ["Veymark: new waitlist signup.", "Open the panel (Enquiries) to see the address."]
      : [
          "Veymark: new manufacturer enquiry.",
          `Company: ${field(entry.company)}`,
          `Contact: ${field(entry.contactName)}`,
          `Parts made: ${field(entry.partsMade)}`,
          `Problem: ${field(entry.problem)}`,
          "Open the panel (Enquiries) for the email address.",
        ];
  return lines.join("\n").slice(0, MESSAGE_MAX);
}

/**
 * Sends the notice. Resolves true when Telegram accepted it, false otherwise.
 * Never throws.
 */
export async function notifyInterest(
  entry: InterestNotice,
  fetchImpl: Fetch = fetch
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: noticeText(entry),
          disable_web_page_preview: true,
        }),
        signal: controller.signal,
      }
    );
    if (!response.ok) {
      // Status only: the URL holds the bot token and must not reach the logs.
      console.warn(`interest notice not sent: Telegram status ${response.status}`);
      return false;
    }
    return true;
  } catch {
    console.warn("interest notice not sent: Telegram unreachable or too slow");
    return false;
  } finally {
    clearTimeout(timer);
  }
}
