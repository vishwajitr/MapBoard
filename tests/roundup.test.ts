import { describe, expect, it } from 'vitest';
import { roundupText } from '../lib/roundup';

describe('deals round-up', () => {
  it('numbers deals with links and strips demo labels', () => {
    const t = roundupText(
      [{ id: 'a1', name: '[Demo] Station Road Sweets', offer: '₹50 off per kg', paid: true }],
      'https://mapboard.example', new Date('2026-12-07T06:30:00Z'),
    );
    expect(t).toContain("Today's sweetspots.tech deals in India · Monday, 7 Dec");
    expect(t).toContain('1. Station Road Sweets: ₹50 off per kg\n   https://mapboard.example/?shop=a1');
  });
  it('handles a day with no deals', () => {
    expect(roundupText([], 'https://m.x', new Date())).toMatch(/No new sweetspots\.tech deals/);
  });
});
