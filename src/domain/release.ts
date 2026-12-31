/**
 * 参加者に何を見せるかの決め方（仕様: docs/specs/2026-12-30-staged-publish.md）。
 *
 * ページの確認・下のメニュー・`/` の行き先・公開の切り替えの決まりを、ここ 1 か所にまとめる。
 * 別々に書くと「メニューには出るのに開くと公開前」のような食い違いが起きる。
 */

export type ReleaseState = {
  participantsReleased: boolean;
  drawReleased: boolean;
  entryReleased: boolean;
  /** 順位（順位表と星取表の勝ち負け）。仕様: docs/specs/2026-12-30-fifth-rules.md */
  standingsReleased: boolean;
};

export type ReleaseTarget = 'participants' | 'draw' | 'entry' | 'standings';

export type Screen = 'participants' | 'bracket' | 'matches' | 'courts' | 'me';

export type MenuHref = '/participants' | '/courts' | '/matches' | '/bracket' | '/me';

const SCREEN_TARGET: Record<Screen, ReleaseTarget> = {
  participants: 'participants',
  bracket: 'draw',
  matches: 'draw',
  courts: 'entry',
  me: 'entry',
};

const STATE_KEY = {
  participants: 'participantsReleased',
  draw: 'drawReleased',
  entry: 'entryReleased',
  standings: 'standingsReleased',
} as const satisfies Record<ReleaseTarget, keyof ReleaseState>;

export function isReleased(release: ReleaseState, target: ReleaseTarget): boolean {
  return release[STATE_KEY[target]];
}

export type Access = 'open' | 'closed' | 'need-enter';

export function decideAccess(
  screen: Screen,
  release: ReleaseState,
  who: { isAdmin: boolean; hasSession: boolean }
): Access {
  if (who.isAdmin) return 'open';
  if (!isReleased(release, SCREEN_TARGET[screen])) return 'closed';
  // 当日の入場を公開するまでは入場なしで見られる。公開したあとも参加者一覧だけは入場なし
  if (screen !== 'participants' && release.entryReleased && !who.hasSession) return 'need-enter';
  return 'open';
}

/**
 * 「当日の入場」に属するもの（入場・試合速報・点の入力）を使えるか。
 * 進行表は「組み合わせ」だけで見られるので、その中の訂正と試合速報への入り口もこれで決める。
 */
export function isMatchDayOpen(release: ReleaseState, isAdmin: boolean): boolean {
  return isAdmin || release.entryReleased;
}

/** 当日のメニュー。管理者にはいつでもこれを出す。 */
export const MATCH_DAY_MENU: readonly MenuHref[] = ['/courts', '/matches', '/bracket', '/me'];

export function menuHrefs(release: ReleaseState, isAdmin: boolean): readonly MenuHref[] {
  if (isMatchDayOpen(release, isAdmin)) return MATCH_DAY_MENU;

  const hrefs: MenuHref[] = [];
  if (release.participantsReleased) hrefs.push('/participants');
  if (release.drawReleased) hrefs.push('/matches', '/bracket');
  // 行き先が 1 つしかないメニューは出さない
  return hrefs.length >= 2 ? hrefs : [];
}

/** 対戦表の上の「参加者一覧」を出すか。 */
export function showsParticipantsEntrance(release: ReleaseState, isAdmin: boolean): boolean {
  return isAdmin || release.participantsReleased;
}

/**
 * 参加者一覧の「‹ 対戦表」を出すか。メニューに「参加者」が無く「対戦表」があるときだけ。
 * 参加者一覧しか公開していない時期に出すと、押した先が公開前の画面になる。
 */
export function showsBackToBracket(release: ReleaseState, isAdmin: boolean): boolean {
  const hrefs = menuHrefs(release, isAdmin);
  return hrefs.includes('/bracket') && !hrefs.includes('/participants');
}

/** `/` を開いたときの行き先。`release` が null は、大会が無い・読めなかった（今までどおり）。 */
export function homePath(release: ReleaseState | null, hasSession: boolean) {
  if (!release || release.entryReleased) return hasSession ? '/courts' : '/enter';
  if (!release.participantsReleased && release.drawReleased) return '/matches';
  return '/participants';
}

/**
 * 順位とチームごとの合計を、見せるか。
 * - public: 参加者にも見える
 * - admin-only: 管理者だけに見える（本部で集計に使う）
 * - hidden: 出さない
 */
export type StandingsVisibility = 'public' | 'admin-only' | 'hidden';

export function standingsVisibility(
  release: ReleaseState | null,
  isAdmin: boolean
): StandingsVisibility {
  if (release?.drawReleased && release.standingsReleased) return 'public';
  return isAdmin ? 'admin-only' : 'hidden';
}

/** その切り替えができない理由（日本語）。できるなら null。 */
export function releaseChangeError(
  release: ReleaseState,
  target: ReleaseTarget,
  released: boolean
): string | null {
  if (target === 'entry' && released && !release.drawReleased) {
    return '「組み合わせ」を公開してから、「当日の入場」を公開してください。';
  }
  if (target === 'standings' && released && !release.drawReleased) {
    return '「組み合わせ」を公開してから、「順位」を公開してください。';
  }
  if (target === 'draw' && !released && release.standingsReleased) {
    return '「順位」を公開している間は、「組み合わせ」を公開前に戻せません。先に「順位」を戻してください。';
  }
  if (target === 'draw' && !released && release.entryReleased) {
    return '「当日の入場」を公開している間は、「組み合わせ」を公開前に戻せません。先に「当日の入場」を戻してください。';
  }
  return null;
}
