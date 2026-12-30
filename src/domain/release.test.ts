import { describe, expect, test } from 'vitest';
import {
  decideAccess,
  homePath,
  isMatchDayOpen,
  menuHrefs,
  releaseChangeError,
  showsBackToBracket,
  showsParticipantsEntrance,
  type ReleaseState,
  type Screen,
} from '@/domain/release';

/** 仕様: docs/specs/2026-12-30-staged-publish.md（PR 2） */
const NONE: ReleaseState = {
  participantsReleased: false,
  drawReleased: false,
  entryReleased: false,
};
const PARTICIPANTS: ReleaseState = { ...NONE, participantsReleased: true };
const DRAW: ReleaseState = { ...PARTICIPANTS, drawReleased: true };
const ENTRY: ReleaseState = { ...DRAW, entryReleased: true };

const SCREENS: Screen[] = ['participants', 'bracket', 'matches', 'courts', 'me'];
const PUBLIC = { isAdmin: false, hasSession: false };
const decideAll = (release: ReleaseState, who: { isAdmin: boolean; hasSession: boolean }) =>
  SCREENS.map((screen) => decideAccess(screen, release, who));

describe('見せてよいかの決め方', () => {
  test('3 つとも公開前のとき、5 画面とも公開前', () => {
    expect(decideAll(NONE, PUBLIC)).toEqual(['closed', 'closed', 'closed', 'closed', 'closed']);
  });

  test('前に入場した Cookie が残っている端末でも、公開前の画面は見えない', () => {
    expect(decideAll(NONE, { isAdmin: false, hasSession: true })).toEqual([
      'closed',
      'closed',
      'closed',
      'closed',
      'closed',
    ]);
  });

  test('参加者一覧だけ公開すると、未入場で参加者一覧だけ見える', () => {
    expect(decideAll(PARTICIPANTS, PUBLIC)).toEqual([
      'open',
      'closed',
      'closed',
      'closed',
      'closed',
    ]);
  });

  test('組み合わせを公開すると、未入場のまま対戦表と進行表が見える', () => {
    expect(decideAll(DRAW, PUBLIC)).toEqual(['open', 'open', 'open', 'closed', 'closed']);
  });

  test('当日の入場を公開すると、参加者一覧のほかは入場が必要', () => {
    expect(decideAll(ENTRY, PUBLIC)).toEqual([
      'open',
      'need-enter',
      'need-enter',
      'need-enter',
      'need-enter',
    ]);
    expect(decideAll(ENTRY, { isAdmin: false, hasSession: true })).toEqual([
      'open',
      'open',
      'open',
      'open',
      'open',
    ]);
  });

  test('管理者は、未入場でも公開前でも 5 画面とも見える', () => {
    for (const release of [NONE, PARTICIPANTS, DRAW, ENTRY]) {
      expect(decideAll(release, { isAdmin: true, hasSession: false })).toEqual([
        'open',
        'open',
        'open',
        'open',
        'open',
      ]);
    }
  });
});

describe('当日のもの（入場・試合速報・点の入力）を使えるか', () => {
  test('当日の入場を公開するまでは、管理者だけ', () => {
    expect(isMatchDayOpen(DRAW, false)).toBe(false);
    expect(isMatchDayOpen(DRAW, true)).toBe(true);
    expect(isMatchDayOpen(ENTRY, false)).toBe(true);
  });
});

describe('下のメニュー（見られる画面が 2 つ以上になったら出す）', () => {
  const FOUR = ['/courts', '/matches', '/bracket', '/me'];

  test('何も公開していない・参加者一覧だけなら、出さない', () => {
    expect(menuHrefs(NONE, false)).toEqual([]);
    expect(menuHrefs(PARTICIPANTS, false)).toEqual([]);
  });

  test('組み合わせを公開すると、参加者 / 進行表 / 対戦表 の 3 つ', () => {
    expect(menuHrefs(DRAW, false)).toEqual(['/participants', '/matches', '/bracket']);
  });

  test('参加者一覧を公開前に戻すと「参加者」が消える', () => {
    expect(menuHrefs({ ...DRAW, participantsReleased: false }, false)).toEqual([
      '/matches',
      '/bracket',
    ]);
  });

  test('当日の入場を公開すると、試合速報 / 進行表 / 対戦表 / myページ の 4 つ', () => {
    expect(menuHrefs(ENTRY, false)).toEqual(FOUR);
  });

  test('管理者にはいつでも 4 つ', () => {
    for (const release of [NONE, PARTICIPANTS, DRAW, ENTRY]) {
      expect(menuHrefs(release, true)).toEqual(FOUR);
    }
  });
});

describe('参加者一覧の入口と「‹ 対戦表」', () => {
  test('対戦表の中の入口は、参加者一覧が公開前なら消える（管理者には出る）', () => {
    expect(showsParticipantsEntrance(PARTICIPANTS, false)).toBe(true);
    expect(showsParticipantsEntrance({ ...ENTRY, participantsReleased: false }, false)).toBe(false);
    expect(showsParticipantsEntrance(NONE, true)).toBe(true);
  });

  test('「‹ 対戦表」は、当日の入場を公開したあとと、管理者だけ', () => {
    expect(showsBackToBracket(PARTICIPANTS, false)).toBe(false);
    expect(showsBackToBracket(DRAW, false)).toBe(false);
    expect(showsBackToBracket(ENTRY, false)).toBe(true);
    expect(showsBackToBracket(NONE, true)).toBe(true);
  });
});

describe('/ の行き先', () => {
  test('当日の入場が公開中なら、未入場は /enter、入場済みは /courts', () => {
    expect(homePath(ENTRY, false)).toBe('/enter');
    expect(homePath(ENTRY, true)).toBe('/courts');
  });

  test('公開前なら /participants', () => {
    expect(homePath(NONE, false)).toBe('/participants');
    expect(homePath(PARTICIPANTS, true)).toBe('/participants');
    expect(homePath(DRAW, false)).toBe('/participants');
  });

  test('参加者一覧が公開前で組み合わせだけ公開中なら /matches', () => {
    expect(homePath({ ...DRAW, participantsReleased: false }, false)).toBe('/matches');
  });

  test('大会が無い・読めないときは今までどおり', () => {
    expect(homePath(null, false)).toBe('/enter');
    expect(homePath(null, true)).toBe('/courts');
  });
});

describe('切り替えの順番の決まり', () => {
  test('「組み合わせ」が公開前のまま「当日の入場」は公開できない', () => {
    expect(releaseChangeError(PARTICIPANTS, 'entry', true)).toContain('組み合わせ');
  });

  test('「当日の入場」が公開中の間は「組み合わせ」を戻せない', () => {
    expect(releaseChangeError(ENTRY, 'draw', false)).toContain('当日の入場');
  });

  test('それ以外は通る', () => {
    expect(releaseChangeError(NONE, 'participants', true)).toBeNull();
    expect(releaseChangeError(NONE, 'draw', true)).toBeNull();
    expect(releaseChangeError(DRAW, 'entry', true)).toBeNull();
    expect(releaseChangeError(ENTRY, 'entry', false)).toBeNull();
    expect(releaseChangeError(ENTRY, 'participants', false)).toBeNull();
  });
});
