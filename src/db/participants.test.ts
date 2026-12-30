import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { countListedParticipants, findParticipantsData } from '@/db/participants';
import type { Database } from '@/types/database';
import { buildParticipantsView } from '@/usecases/build-participants-view';

/**
 * 参加者一覧の読み取り。専用の大会（is_current ではない）を作って読み、終わったら消す。
 * 実行前に `npm run db:start` が必要。
 */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);
const PLAYER_NUMBERS = [899911, 899912, 899913, 899914];
let competitionId = '';

async function deleteTestData() {
  await admin.from('competitions').delete().eq('name', '参加者一覧の読み取りテスト');
  await admin.from('players').delete().in('player_number', PLAYER_NUMBERS);
}

beforeAll(async () => {
  await deleteTestData();
  const competition = await admin
    .from('competitions')
    .insert({ name: '参加者一覧の読み取りテスト', held_on: '2027-01-01', is_current: false })
    .select('id')
    .single();
  if (competition.error) throw new Error(competition.error.message);
  competitionId = competition.data.id;

  const team = await admin
    .from('teams')
    .insert({ competition_id: competitionId, team_number: 1, name: 'あお', sort_order: 10 })
    .select('id')
    .single();
  const division = await admin
    .from('divisions')
    .insert({ competition_id: competitionId, name: '1部', sort_order: 10 })
    .select('id')
    .single();
  const players = await admin
    .from('players')
    .insert(PLAYER_NUMBERS.map((n) => ({ player_number: n, name: `読み取り${n}` })))
    .select('id, player_number');
  if (team.error || division.error || players.error) throw new Error('準備に失敗しました');

  const idOf = (n: number) => players.data.find((p) => p.player_number === n)!.id;
  const rows = [
    { n: 899911, team_id: team.data.id, division_id: division.data.id },
    { n: 899912, team_id: team.data.id, division_id: null },
    { n: 899913, team_id: null, division_id: division.data.id },
    { n: 899914, team_id: null, division_id: null },
  ];
  const inserted = await admin.from('participants').insert(
    rows.map(({ n, team_id, division_id }, index) => ({
      roster_order: rows.length - index,
      level_comment: index === 0 ? '週 1 回\n経験 3 年' : null,
      enthusiasm: index === 0 ? '楽しみます' : null,
      competition_id: competitionId,
      player_id: idOf(n),
      team_id,
      division_id,
    }))
  );
  if (inserted.error) throw new Error(inserted.error.message);
});

afterAll(deleteTestData);

describe('参加者一覧の読み取り', () => {
  test('その大会のチーム・部・参加者が読める', async () => {
    const data = await findParticipantsData(competitionId);

    expect(data.teams.map((t) => t.name)).toEqual(['あお']);
    expect(data.divisions.map((d) => d.name)).toEqual(['1部']);
    expect(data.participants).toHaveLength(4);
  });

  test('名簿に書いた順・レベル感・意気込みが読める', async () => {
    const data = await findParticipantsData(competitionId);
    const byNumber = new Map(data.participants.map((p) => [p.playerNumber, p]));

    expect(byNumber.get(899911)).toMatchObject({
      rosterOrder: 4,
      levelComment: '週 1 回\n経験 3 年',
      enthusiasm: '楽しみます',
    });
    expect(byNumber.get(899914)).toMatchObject({
      rosterOrder: 1,
      levelComment: null,
      enthusiasm: null,
    });
  });

  test('対戦表に出す人数は、一覧と同じ数え方（チームも部も空の人は数えない）', async () => {
    const view = buildParticipantsView(await findParticipantsData(competitionId));

    expect(view.total).toBe(3);
    expect(await countListedParticipants(competitionId)).toBe(3);
  });
});
