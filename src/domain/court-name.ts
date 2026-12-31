/**
 * コート番号を、会場の札と運営シートの呼び名（A〜J）にする。
 *
 * データの中と URL（`?court=1`）は数字のまま。**画面に出すときだけ**ここを通す
 * （仕様 2026-12-30-fifth-rules.md）。
 */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** コートの札の中に出す 1 文字。26 を超える番号は文字が無いので数字のまま出す。 */
export function courtLetter(courtNumber: number): string {
  return LETTERS[courtNumber - 1] ?? String(courtNumber);
}

/** 画面の文章に出す形（「Aコート」）。 */
export function courtName(courtNumber: number): string {
  return `${courtLetter(courtNumber)}コート`;
}
