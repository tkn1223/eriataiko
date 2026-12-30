import type { Metadata } from 'next';

/**
 * 画面ごとのタブの名前と、LINE などで共有したときに出る説明文。
 * タブには「参加者一覧｜エリア対抗」のように、後ろにアプリ名が付く（src/app/layout.tsx）。
 *
 * **ここには公開前でも見せてよいことだけを書く。** 公開前の画面でも、名前と説明文は出る。
 * 試合や人によって変わる中身（対戦カードの名前など）は入れない。
 */
export const PAGE_META = {
  courts: { title: '試合速報', description: '各コートでいま行われている試合と得点' },
  matches: { title: '進行表', description: '全コートの試合の進み具合と、これからの試合' },
  match: { title: '試合の詳細', description: '試合の得点と結果' },
  correct: { title: '得点の訂正', description: '終わった試合の得点を直す' },
  bracket: { title: '対戦表', description: '予選リーグと勝ち上がりトーナメントの表' },
  me: { title: 'myページ', description: '自分の試合の予定と結果' },
  participants: { title: '参加者一覧', description: '大会に参加する選手の一覧' },
  adminReleases: { title: '公開の設定', description: '管理者が画面の公開を切り替える' },
  enter: { title: '入場', description: '得点を入れる人が、自分が誰かを選ぶ' },
  notFound: {
    title: 'ページがありません',
    description: '開こうとしたページは見つかりませんでした',
  },
} as const satisfies Record<string, { title: string; description: string }>;

export function pageMetadata(page: keyof typeof PAGE_META): Metadata {
  const { title, description } = PAGE_META[page];
  return { title, description };
}
