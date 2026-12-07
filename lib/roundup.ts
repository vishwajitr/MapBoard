export interface DealRow { id: string; name: string; offer: string; paid: boolean }

/** Plain-text "today's deals" post for Telegram channels and WhatsApp groups. */
export function roundupText(deals: DealRow[], publicUrl: string, date: Date, area = 'Mira Road'): string {
  const day = date.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  if (!deals.length) return `No new deals near ${area} today. See the map: ${publicUrl}`;
  const lines = deals.map((d, i) => `${i + 1}. ${d.name.replace(/^\[Demo\]\s*/, '')}: ${d.offer}\n   ${publicUrl}/?shop=${d.id}`);
  return [`Today's deals near ${area} · ${day}`, '', ...lines, '', `All deals on one map: ${publicUrl}`].join('\n');
}
