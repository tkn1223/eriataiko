-- 参加者一覧に出す、名簿に書いた順と自己紹介。
-- 仕様: docs/specs/2026-12-30-staged-publish.md（PR 3）
--
-- 人（players）ではなく参加（participants）に持つのは、大会ごとに書き直せるようにするため。
-- 3 列とも空でよい。前に取り込んだ大会は roster_order が空で、一覧は選手番号順のままになる。
-- 長さの上限は設けない。権限と「読める設定」は表ごとに付いているので、足すものは無い。
alter table public.participants
  add column if not exists roster_order  integer,
  add column if not exists level_comment text,
  add column if not exists enthusiasm    text;

comment on column public.participants.roster_order is
  '選手.csv に書いた順（1 始まり）。参加者一覧の並び。名前の読みが機械では分からないので、名簿の順を使う';
comment on column public.participants.level_comment is '自己紹介の「レベル感」';
comment on column public.participants.enthusiasm is '自己紹介の「意気込み」';
