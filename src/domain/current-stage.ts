/**
 * 「いまの段」= 始まっている試合がある段のうち、並び順がいちばん後ろ。どこも始まっていなければ最初の段。
 *
 * 進行表・試合速報の小見出し（`build-courts-view.ts`）と、対戦表が最初に開くタブが同じ段になるよう、
 * 決め方はここ 1 か所。何をもって「始まっている」とするかは、持っている行が違うので呼ぶ側が渡す。
 */
export function pickCurrentStage<Stage extends { sortOrder: number }>(
  stages: Stage[],
  hasStarted: (stage: Stage) => boolean
): Stage | null {
  const ascending = [...stages].sort((a, b) => a.sortOrder - b.sortOrder);
  return [...ascending].reverse().find(hasStarted) ?? ascending[0] ?? null;
}
