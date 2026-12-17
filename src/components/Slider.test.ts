import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' }, View: () => null }));

import { snap } from './Slider';

describe('snap', () => {
  it('arredonda para o passo e fica dentro dos limites', () => {
    expect(snap(32, 10, 90, 5)).toBe(30);
    expect(snap(33, 10, 90, 5)).toBe(35);
    expect(snap(-50, 10, 90, 5)).toBe(10);
    expect(snap(500, 10, 90, 5)).toBe(90);
  });

  it('para qualquer entrada, o resultado é um valor válido da grade', () => {
    fc.assert(
      fc.property(fc.double({ min: -1000, max: 1000, noNaN: true }), (raw) => {
        const v = snap(raw, 10, 90, 5);
        expect(v).toBeGreaterThanOrEqual(10);
        expect(v).toBeLessThanOrEqual(90);
        expect((v - 10) % 5).toBe(0);
      }),
    );
  });
});
