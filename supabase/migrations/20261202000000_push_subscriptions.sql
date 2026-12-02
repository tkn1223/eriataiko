-- お知らせ（Web Push）の宛先をしまう表。
--
-- 経緯と「なぜそう決めたか」: docs/specs/2026-12-02-pwa.md
--
-- 将来「次はあなたの試合です、◯番コートへ」をスマホに出すために、受け取りたい人の
-- 宛先を大会前から集めておく。この PR では集めるだけで、送る仕組みは作らない。
--
--   endpoint        端末ごとに 1 つの宛先 URL。同じ端末は 1 行（unique）。
--                   別の人として入り直して押したら、入口が participant_id を付け替える。
--   p256dh / auth   お知らせを暗号化して送るための、端末側の鍵 2 つ。
--   participant_id  受け取る人。参加者の行が消えたら宛先も消す（誰宛てか分からない宛先は使えない）。
--                   1 人が複数の端末で受け取れるので unique にはしない。
--
-- **権限は誰にも渡さない（select も）。** ほかの表と違い、宛先は秘密に近い。知られると
-- その人にお知らせを送りつけられるため。write_logs と同じ作りにして、service_role
-- （Route Handler）だけが触れる。ポリシーは 1 つも書かない。
-- 画面が読む表ではないので Realtime の配信対象にも入れない。

create table if not exists public.push_subscriptions (
  id             uuid primary key default gen_random_uuid(),
  endpoint       text not null unique,
  p256dh         text not null,
  auth           text not null,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

comment on table public.push_subscriptions is
  'お知らせの宛先。anon / authenticated には何も許可しない（読めない）。入口（service_role）だけが触る。';

-- 参加者ごとに宛先を引く（将来「この人にだけ送る」）ときと、参加者削除の連鎖で使う
create index if not exists push_subscriptions_participant_id_idx
  on public.push_subscriptions (participant_id);

alter table public.push_subscriptions enable row level security;

-- anon / authenticated には何も渡さない。入口の Route Handler だけが触れる。
grant all on public.push_subscriptions to service_role;

-- ポリシーを 1 つも作らない = anon / authenticated からは読めも書けもしない。
