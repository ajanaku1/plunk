import { describe, expect, it } from 'vitest';
import { countdown, liveList, type OpenBox, phaseOf } from './openboxes';

const box = (p: Partial<OpenBox>): OpenBox => ({ id: 'x', name: 'X', ticker: 'x', chain: 'solana', closesAt: 1000, test: true, ...p });

describe('phaseOf', () => {
  it('is open until close when there is no start time', () => {
    expect(phaseOf(box({}), 999)).toBe('open');
    expect(phaseOf(box({}), 1000)).toBe('closed');
  });
  it('is soon before a start time', () => {
    expect(phaseOf(box({ opensAt: 500 }), 499)).toBe('soon');
    expect(phaseOf(box({ opensAt: 500 }), 500)).toBe('open');
  });
});

describe('liveList', () => {
  it('lists open boxes by soonest close, then announced boxes, and drops closed ones', () => {
    const list = liveList([
      box({ id: 'late', closesAt: 900 }),
      box({ id: 'gone', closesAt: 100 }),
      box({ id: 'next', opensAt: 700, closesAt: 1300 }),
      box({ id: 'soonest', closesAt: 400 }),
    ], 300);
    expect(list.map((b) => b.id)).toEqual(['soonest', 'late', 'next']);
  });
});

describe('countdown', () => {
  it('formats minutes and hours and clamps at zero', () => {
    expect(countdown(65_000)).toBe('01:05');
    expect(countdown(3_725_000)).toBe('1:02:05');
    expect(countdown(-5)).toBe('00:00');
  });
});
