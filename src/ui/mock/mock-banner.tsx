/** 試し用の画面の全ページに出す帯。本番の結果と取り違えないように。 */
export function MockBanner() {
  return (
    <p className="bg-gold-soft text-gold-ink border-gold border-b px-3 py-2 text-center text-[12.5px] leading-[1.5] font-extrabold">
      これは試しの画面です（本番の結果ではありません）
    </p>
  );
}
