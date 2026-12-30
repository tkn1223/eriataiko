/**
 * 名前を探すときの比べ方。**ここ 1 か所だけ**（参加者一覧と進行表の検索が同じものを使う）。
 * 打つ人の端末や入力方法で字の形が変わるので、比べる前に両方をこの形にそろえる。
 */
export function normalizeName(text: string): string {
  return (
    text
      // 半角カナ・全角英数をそろえ、分かれた濁点（か + ゛）も 1 文字にまとめる
      .normalize('NFKC')
      .trim()
      .toLowerCase()
      // カタカナはひらがなへ。長音「ー」は範囲の外なのでそのまま残る
      .replace(/[ァ-ヶ]/g, (kana) => String.fromCharCode(kana.charCodeAt(0) - 0x60))
  );
}
