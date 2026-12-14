/**
 * Telegram notice for the access form. No network: fetch is replaced.
 *
 * Run: npx ts-node backend/tests/notify.test.ts
 */
import { noticeText, notifyInterest } from "../src/services/notify";

let failures = 0;
function check(label: string, passed: boolean) {
  console.log(`${passed ? "PASS" : "FAIL"}  ${label}`);
  if (!passed) failures++;
}

type Call = { url: string; body: { chat_id: string; text: string } };

function fakeFetch(status: number, calls: Call[]): typeof fetch {
  return (async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response("{}", { status });
  }) as unknown as typeof fetch;
}

const manufacturer = {
  kind: "manufacturer" as const,
  company: "Acme Brakes",
  contactName: "Ana",
  partsMade: "brake   pads\nand discs",
  problem: "x".repeat(1000),
};

async function main() {
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
  const none: Call[] = [];
  check(
    "not configured: nothing is sent",
    (await notifyInterest(manufacturer, fakeFetch(200, none))) === false &&
      none.length === 0
  );

  process.env.TELEGRAM_BOT_TOKEN = "123:test-token";
  process.env.TELEGRAM_CHAT_ID = "42";

  const calls: Call[] = [];
  const sent = await notifyInterest(manufacturer, fakeFetch(200, calls));
  check("configured: one message is sent", sent && calls.length === 1);
  check(
    "goes to the bot's sendMessage and the configured chat",
    calls[0]?.url === "https://api.telegram.org/bot123:test-token/sendMessage" &&
      calls[0]?.body.chat_id === "42"
  );

  const text = noticeText(manufacturer);
  check("names the company", text.includes("Company: Acme Brakes"));
  check("collapses whitespace", text.includes("Parts made: brake pads and discs"));
  check("cuts long fields", text.includes("x".repeat(300) + "...") && !text.includes("x".repeat(301)));

  check(
    "the email address is never part of the notice",
    !noticeText({ ...manufacturer, email: "ana@acme.com" } as never).includes("ana@acme.com")
  );

  check(
    "waitlist notice holds no personal data",
    noticeText({ kind: "waitlist" }) ===
      "Veymark: new waitlist signup.\nOpen the panel (Enquiries) to see the address."
  );
  check(
    "fields that are not text show as -",
    noticeText({ kind: "manufacturer", company: { a: 1 }, problem: 5 }).includes("Company: -")
  );

  check(
    "Telegram error: returns false, no throw",
    (await notifyInterest(manufacturer, fakeFetch(500, []))) === false
  );
  const throwing = (async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;
  check(
    "network error: returns false, no throw",
    (await notifyInterest(manufacturer, throwing)) === false
  );

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
}

main();
