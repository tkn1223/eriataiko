-- 参加者に見せる時期を、アプリを本番に出すのとは別に決める。
-- 仕様: docs/specs/2026-12-30-staged-publish.md
--
-- 新しい大会は何も公開していない状態から始まる。読み取りは今までどおり（表の権限のまま）で、
-- 書き換えられるのは入口（service_role）だけ。
alter table public.competitions
  add column participants_released boolean not null default false,
  add column draw_released boolean not null default false,
  add column entry_released boolean not null default false,
  -- 試合速報や myページから公開前の組み合わせが見えないように、順番を表の側でも守る
  add constraint competitions_release_order check (draw_released or not entry_released);
