import { describe, expect, test } from 'vitest';
import { courtLetter, courtName } from '@/domain/court-name';

describe('コートの名前（仕様 2026-12-30-fifth-rules.md）', () => {
  test('画面のコートが「Aコート」の形で出る（1 が A、10 が J）', () => {
    expect([1, 2, 9, 10].map(courtName)).toEqual(['Aコート', 'Bコート', 'Iコート', 'Jコート']);
    expect(courtLetter(26)).toBe('Z');
  });

  test('26 を超える番号は数字のまま出す', () => {
    expect(courtName(27)).toBe('27コート');
    expect(courtLetter(99)).toBe('99');
  });
});
