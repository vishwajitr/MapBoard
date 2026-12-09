import { describe, expect, it } from 'vitest';
import { safeUrl } from '../lib/safeUrl';
import { signupSchema } from '../lib/validation';

const base = {
  kind: 'shop', name: 'Test Shop', category: 'food', phone: '9820012345',
  lat: 19.28, lng: 72.86, locationSource: 'pin', plan: 'free', consent: true,
};

describe('links from shops', () => {
  it('signup rejects script and data URLs', () => {
    for (const bad of ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x']) {
      expect(signupSchema.safeParse({ ...base, reelUrl: bad }).success).toBe(false);
      expect(signupSchema.safeParse({ ...base, photoUrl: bad }).success).toBe(false);
    }
    expect(signupSchema.safeParse({ ...base, reelUrl: 'https://instagram.com/reel/abc' }).success).toBe(true);
    expect(signupSchema.safeParse({ ...base, photoUrl: '' }).success).toBe(true);
  });

  it('render-time guard drops anything but http(s)', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl(' javascript:alert(1)')).toBeNull();
    expect(safeUrl('data:image/svg+xml,<svg/>')).toBeNull();
    expect(safeUrl('/relative')).toBeNull();
    expect(safeUrl('https://x.com/a.jpg')).toBe('https://x.com/a.jpg');
  });

  it('explains when a signup pin is outside the current coverage area', () => {
    const result = signupSchema.safeParse({ ...base, lat: 19.19 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.find((issue) => issue.path[0] === 'lat')?.message)
        .toContain('MapBoard is currently available in Mira Road East only');
    }
  });
});
