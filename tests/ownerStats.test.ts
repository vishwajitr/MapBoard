import { describe, expect, it } from 'vitest';
import { changeText } from '../lib/ownerStats';
describe('owner stats wording', () => {
  it('describes change in plain words', () => {
    expect(changeText(0, 0)).toEqual({ text: 'No change', tone: 'same' });
    expect(changeText(5, 5).tone).toBe('same');
    expect(changeText(6, 0)).toEqual({ text: '6 more than before', tone: 'up' });
    expect(changeText(15, 10)).toEqual({ text: '50% more than before', tone: 'up' });
    expect(changeText(5, 10)).toEqual({ text: '50% less than before', tone: 'down' });
  });
});
