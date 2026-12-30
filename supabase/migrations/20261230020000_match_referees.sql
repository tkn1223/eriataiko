-- 審判（試合ごとの主審と線審）を持つ表。
--
-- 経緯: docs/specs/2026-12-30-fifth-rules.md
--
-- 第 5 回は審判を先に名前まで決めておくので、進行表・試合の詳しい画面・マイページに出す。
-- matches の列にせず別の表にしたのは、試合に出る人（match_players）と同じ持ち方にそろえるため。
--
--   role  'umpire'（主審 兼 得点）| 'line_judge'（線審）
--
-- 参加者や試合が消えたら一緒に消す（match_players と同じ。連鎖が止まると大会を消せなくなる）。

create table if not exists public.match_referees (
  id             uuid primary key default gen_random_uuid(),
  match_id       uuid not null references public.matches(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  role           text not null check (role in ('umpire', 'line_judge')),
  created_at     timestamptz not null default now(),
  -- 1 試合に主審 1 人・線審 1 人
  unique (match_id, role),
  -- 同じ人が 1 試合で 2 役はしない
  unique (match_id, participant_id)
);

comment on table public.match_referees is
  '試合の審判。主審と線審を 1 人ずつまで。書くのは取り込みだけ。';

-- マイページの「審判の担当」がここを引く
create index if not exists match_referees_participant_idx
  on public.match_referees (participant_id);

alter table public.match_referees enable row level security;
grant select on public.match_referees to anon, authenticated;
grant all    on public.match_referees to service_role;

drop policy if exists match_referees_public_read on public.match_referees;
create policy match_referees_public_read on public.match_referees
  for select to anon, authenticated using (true);
-- insert / update / delete のポリシーは書かない
