-- 順位（順位表と星取表の勝ち負け）は閉会式まで伏せ、管理者がボタンで公開する。
-- 仕様: docs/specs/2026-12-30-fifth-rules.md（PR 2）
--
-- ほかの公開の列と同じで、読み取りは今までどおり、書き換えられるのは入口（service_role）だけ。
alter table public.competitions
  add column standings_released boolean not null default false,
  -- 組み合わせが公開前なら対戦表そのものが見えないので、順位だけ公開できないようにする
  add constraint competitions_standings_order check (draw_released or not standings_released);
