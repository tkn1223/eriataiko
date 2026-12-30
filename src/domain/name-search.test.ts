import { describe, expect, test } from 'vitest';
import { normalizeName } from '@/domain/name-search';

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1） */
describe('normalizeName', () => {
  test('ひらがなとカタカナを区別しない（「はるき」で「ハルキ」）', () => {
    expect(normalizeName('ハルキ')).toBe(normalizeName('はるき'));
    expect(normalizeName('ヴァン')).toBe(normalizeName('ゔぁん'));
  });

  test('長音「ー」はそのまま残す', () => {
    expect(normalizeName('リー')).toBe('りー');
  });

  test('全角・半角と大文字・小文字を区別しない', () => {
    expect(normalizeName('ＡＢＣ１２')).toBe('abc12');
    expect(normalizeName('ﾊﾙｷ')).toBe('はるき');
  });

  test('濁点が分かれた文字と半角カナの濁点もそろう', () => {
    expect(normalizeName('か\u3099く')).toBe('がく');
    expect(normalizeName('ｶﾞｸ')).toBe('がく');
    expect(normalizeName('ガク')).toBe('がく');
  });

  test('前後の空白は落とし、空白だけは空になる', () => {
    expect(normalizeName('  けい　')).toBe('けい');
    expect(normalizeName(' 　 ')).toBe('');
  });
});
