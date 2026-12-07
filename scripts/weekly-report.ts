/**
 * Monday job (cron: `30 3 * * 1` UTC = 9:00 IST):
 *   1. expire finished placements and release unpaid billboard holds
 *   2. produce each approved listing's weekly report
 *
 * Free by default: prints the reports, each with a wa.me click-to-send link.
 * The same list is in /admin › Reports, where you tap Send per shop.
 * Optional (paid per message by Meta): set WHATSAPP_TOKEN and
 * WHATSAPP_PHONE_NUMBER_ID to send through the WhatsApp Cloud API with an
 * approved template that takes: name, views, taps, saves, calls+chats, directions.
 */
import { pool, tx } from '../lib/db';
import { expireFinished } from '../lib/placements';
import { reportText, type WeeklyStats } from '../lib/report';
import { waLink, weeklyStats } from '../lib/reports';

const useApi = !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) && !process.argv.includes('--dry-run');
const publicUrl = process.env.PUBLIC_URL ?? 'http://localhost:3000';

async function sendWhatsApp(s: WeeklyStats) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: s.phone.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: process.env.WHATSAPP_REPORT_TEMPLATE ?? 'weekly_report',
        language: { code: process.env.WHATSAPP_TEMPLATE_LANG ?? 'en' },
        components: [{
          type: 'body',
          parameters: [s.name.replace(/^\[Demo\]\s*/, ''), s.views, s.taps, s.saves, s.calls + s.whatsapp, s.directions]
            .map((v) => ({ type: 'text', text: String(v) })),
        }],
      },
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
}

async function main() {
  const housekeeping = await tx(expireFinished);
  console.log(`Expired ${housekeeping.expired} placements, released ${housekeeping.released} unpaid holds.`);

  const all = await weeklyStats(pool());
  let sent = 0, failed = 0;
  for (const s of all) {
    const text = reportText(s, publicUrl);
    if (!useApi) {
      console.log(`\n--- ${s.name} (${s.phone}) ---\n${text}\nSend: ${waLink(s.phone, text)}`);
      continue;
    }
    try { await sendWhatsApp(s); sent++; } catch (e) { failed++; console.error(`Failed for ${s.name}:`, e); }
  }
  console.log(useApi ? `\nSent ${sent}, failed ${failed}.` : `\n${all.length} reports ready. Tap each Send link, or use /admin › Reports.`);
}

main().finally(() => pool().end());
