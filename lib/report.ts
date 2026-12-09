export interface WeeklyStats {
  listingId: string;
  name: string;
  phone: string;
  views: number;
  taps: number;
  calls: number;
  whatsapp: number;
  directions: number;
  instagram: number;
  saves: number;
  ownerToken: string;
  activePlan: string | null;
  planEndsAt: Date | null;
}

const fmt = (n: number) => n.toLocaleString('en-IN');
const n = (count: number, one: string, many: string) => `${fmt(count)} ${count === 1 ? one : many}`;
const PLAN: Record<string, string> = { boost: 'Boost', creator: 'Creator pin', spotlight: 'Spotlight', billboard: 'Road billboard' };
const cleanName = (n: string) => n.replace(/^\[Demo\]\s*/, '');

/** Plain-text Monday report. Also the body variables for the WhatsApp template. */
export function reportText(s: WeeklyStats, publicUrl: string): string {
  const lines = [
    `sweetspots.tech weekly report for ${cleanName(s.name)}`,
    `Last 7 days:`,
    `- ${n(s.views, 'person', 'people')} saw your shop`,
    `- ${n(s.taps, 'person', 'people')} opened your card`,
    `- ${n(s.saves, 'person', 'people')} saved your deal`,
    `- ${n(s.calls, 'call', 'calls')} and ${n(s.whatsapp, 'WhatsApp chat', 'WhatsApp chats')}`,
    `- ${n(s.directions, 'person', 'people')} asked for directions`,
  ];
  if (s.instagram) lines.push(`- ${n(s.instagram, 'Instagram visit', 'Instagram visits')}`);
  if (s.activePlan && s.planEndsAt) {
    const days = Math.max(0, Math.ceil((s.planEndsAt.getTime() - Date.now()) / 86_400_000));
    lines.push(`Your ${PLAN[s.activePlan] ?? s.activePlan} ends in ${n(days, 'day', 'days')}.`);
  }
  lines.push(`See your numbers and change your offer: ${publicUrl}/my/${s.ownerToken}`);
  return lines.join('\n');
}
