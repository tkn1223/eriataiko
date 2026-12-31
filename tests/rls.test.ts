import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

/**
 * このアプリで一番守りたい約束のテスト。
 *
 *   ブラウザに配っている鍵（anon）では、データを **読めるだけ**。
 *   書き換え・追加・削除は一切できない。
 *
 * この鍵は URL を知っている人なら誰でも取り出せるので、
 * ここが破れると誰でも得点を書き換えられる。
 * 新しいテーブルを足したら、必ずこのファイルに 1 件テストを足すこと。
 *
 * 実行前に `npx supabase start` が必要。
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const anon = createClient(url, anonKey, { auth: { persistSession: false } });
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

describe('書き込み記録（write_logs）', () => {
  test('write_logs は読めない（誰が何をしたかの記録なので隠す）', async () => {
    const { data, error } = await anon.from('write_logs').select('*').limit(1);
    // ポリシーが無いので、エラーになるか 0 件になる。どちらでも「見えていない」
    const leaked = !error && (data?.length ?? 0) > 0;
    expect(leaked).toBe(false);
  });
});

/**
 * 大会データの表（11 表）。
 *
 * ここが破れると、URL を知っている人なら誰でも得点や組み合わせを書き換えられる。
 *
 * 判定のしかたに 2 つ決まりがある。
 *
 * 1. **エラーの有無で判定しない。** RLS で対象行が 0 件になると、エラーを返さず
 *    何もしない場合がある。かならず admin で読み直して確かめる。
 * 2. **行数を数えない。** テストファイルは同じデータベースに対して同時に走るので、
 *    別のファイルが行を足すと数がずれて、原因の分からない失敗になる（実際になった）。
 *    「狙った 1 行があるか / 変わっていないか」だけを見る。
 */
describe('大会データの表は anon から読めるが書けない', () => {
  type Case = {
    /** anon が追加を試みる中身。**制約に通る正しい値**にする（RLS 以外の理由で落とさないため） */
    insert: Record<string, unknown>;
    /** 追加されてしまったかを探すための目印 */
    findInserted: Record<string, unknown>;
    /** 書き換えを試す行と列 */
    update: { id: string; column: string; value: unknown };
    /** 削除されていないことを確かめる行 */
    keepId: string;
  };

  const cases: Record<string, Case> = {};
  let sparePlayerId = '';
  /** チームの追加を試す先。サンプルの大会はチーム 1〜4 が埋まっていて、空き番号が無い。 */
  let spareCompetitionId = '';

  beforeAll(async () => {
    // 同時に走るテスト（取り込みなど）の一時的な行を拾うと、途中で片付けられて落ちる。
    // いちばん古い行 = 最初から入っているサンプルを選ぶ（id は、日時が同じときに毎回同じ行にするため）
    const one = async (table: string, columns = 'id') => {
      const { data, error } = await admin
        .from(table)
        .select(columns)
        .order('created_at')
        .order('id')
        .limit(1)
        .single();
      expect(error, `${table} にサンプルデータが必要: ${error?.message}`).toBeNull();
      return data as unknown as Record<string, string>;
    };

    const competition = await one('competitions');
    const hall = await one('halls');
    const division = await one('divisions');
    const team = await one('teams');
    const player = await one('players');
    const participant = await one('participants');
    const stage = await one('stages');
    const matchup = await one('matchups');
    const match = await one('matches');
    const matchPlayer = await one('match_players');
    const gameScore = await one('game_scores');
    const matchSetting = await one('match_settings');

    // まだ大会に参加していない人を 1 人作る。
    // 「参加を勝手に足せない」を、重複エラーではなく RLS で落ちることとして確かめるため。
    const spare = await admin
      .from('players')
      .insert({ player_number: 700001, name: 'rls-テスト用（未参加）' })
      .select('id')
      .single();
    sparePlayerId = spare.data!.id;

    // チームは 1 大会に 4 つまで（色が 4 色しかない）。サンプルの大会は 1〜4 が
    // 埋まっているので、空の大会を 1 つ作ってそこへの追加を試す。
    // ここを埋まっている大会にすると、RLS ではなく重複で落ちて意味が無くなる。
    const spareCompetition = await admin
      .from('competitions')
      .insert({ name: 'rls-テスト用（空の大会）', held_on: '2099-01-02' })
      .select('id')
      .single();
    spareCompetitionId = spareCompetition.data!.id;

    // 出場者がまだ 1 人もいない試合を探す（決勝の枠はこれに当たる）。
    // 埋まっている試合を狙うと、RLS ではなく重複で落ちて意味が無くなる。
    const { data: allMatches } = await admin.from('matches').select('id').order('created_at');
    const { data: taken } = await admin.from('match_players').select('match_id');
    const takenIds = new Set((taken ?? []).map((r) => r.match_id));
    const emptyMatch = (allMatches ?? []).find((m) => !takenIds.has(m.id))!;
    expect(emptyMatch, '出場者のいない試合がサンプルデータに必要').toBeDefined();

    // 出場者の書き換え用に、その試合に出ていない参加を 1 つ探す
    const { data: usedParticipants } = await admin
      .from('match_players')
      .select('participant_id')
      .eq('match_id', (await one('match_players', 'id, match_id')).match_id);
    const { data: spareParticipant } = await admin
      .from('participants')
      .select('id')
      .not('id', 'in', `(${(usedParticipants ?? []).map((r) => r.participant_id).join(',')})`)
      .order('created_at')
      .limit(1)
      .single();

    cases.competitions = {
      insert: { name: 'anon が勝手に追加', held_on: '2099-01-01' },
      findInserted: { name: 'anon が勝手に追加' },
      update: { id: competition.id, column: 'name', value: '書き換えた' },
      keepId: competition.id,
    };
    cases.divisions = {
      insert: { competition_id: competition.id, name: 'anon が勝手に追加' },
      findInserted: { name: 'anon が勝手に追加' },
      update: { id: division.id, column: 'name', value: '書き換えた' },
      keepId: division.id,
    };
    cases.halls = {
      insert: { name: 'anon が勝手に追加した会場', court_count: 8 },
      findInserted: { name: 'anon が勝手に追加した会場' },
      update: { id: hall.id, column: 'name', value: '書き換えた' },
      keepId: hall.id,
    };
    cases.teams = {
      insert: { competition_id: spareCompetitionId, team_number: 1, name: 'anon が勝手に追加' },
      findInserted: { competition_id: spareCompetitionId, team_number: 1 },
      update: { id: team.id, column: 'name', value: '書き換えた' },
      keepId: team.id,
    };
    cases.players = {
      insert: { player_number: 700099, name: 'anon が勝手に追加' },
      findInserted: { player_number: 700099 },
      update: { id: player.id, column: 'name', value: '書き換えた' },
      keepId: player.id,
    };
    cases.participants = {
      insert: { competition_id: competition.id, player_id: sparePlayerId },
      findInserted: { competition_id: competition.id, player_id: sparePlayerId },
      update: { id: participant.id, column: 'player_id', value: sparePlayerId },
      keepId: participant.id,
    };
    cases.stages = {
      insert: { competition_id: competition.id, name: 'anon が勝手に追加', format: 'league' },
      findInserted: { name: 'anon が勝手に追加' },
      update: { id: stage.id, column: 'name', value: '書き換えた' },
      keepId: stage.id,
    };
    cases.matchups = {
      insert: {
        stage_id: stage.id,
        round_name: 'anon が勝手に追加',
        side_a_slot_label: 'あ',
        side_b_slot_label: 'い',
      },
      findInserted: { round_name: 'anon が勝手に追加' },
      update: { id: matchup.id, column: 'round_name', value: '書き換えた' },
      keepId: matchup.id,
    };
    cases.matches = {
      insert: {
        matchup_id: matchup.id,
        division_id: division.id,
        order_in_matchup: 987654,
      },
      findInserted: { order_in_matchup: 987654 },
      update: { id: match.id, column: 'status', value: 'done' },
      keepId: match.id,
    };
    cases.match_players = {
      insert: {
        match_id: emptyMatch.id,
        side: 'a',
        participant_id: participant.id,
        order_in_pair: 1,
      },
      findInserted: { match_id: emptyMatch.id },
      update: { id: matchPlayer.id, column: 'participant_id', value: spareParticipant!.id },
      keepId: matchPlayer.id,
    };
    cases.game_scores = {
      insert: { match_id: emptyMatch.id, game_number: 99 },
      findInserted: { match_id: emptyMatch.id, game_number: 99 },
      update: { id: gameScore.id, column: 'side_a_score', value: 999 },
      keepId: gameScore.id,
    };
    cases.match_settings = {
      insert: { stage_id: stage.id, division_id: division.id, max_game_count: 9 },
      findInserted: { max_game_count: 9 },
      update: { id: matchSetting.id, column: 'max_game_count', value: 7 },
      keepId: matchSetting.id,
    };

    // 審判は seed に無いので、空の大会の中に 1 件作って確かめる（seed の試合に審判を足さないため）
    const made = async (table: string, row: Record<string, unknown>) => {
      const { data, error } = await admin.from(table).insert(row).select('id').single();
      expect(error, `${table} の準備に失敗: ${error?.message}`).toBeNull();
      return data!.id as string;
    };
    const inSpare = { competition_id: spareCompetitionId };
    const spareDivisionId = await made('divisions', { ...inSpare, name: '審判の部' });
    const spareStageId = await made('stages', { ...inSpare, name: '審判の段', format: 'league' });
    const spareMatchupId = await made('matchups', {
      stage_id: spareStageId,
      round_name: '審判の対戦',
      side_a_slot_label: 'あ',
      side_b_slot_label: 'い',
    });
    const spareMatchId = await made('matches', {
      matchup_id: spareMatchupId,
      division_id: spareDivisionId,
      order_in_matchup: 1,
    });
    const umpireId = await made('participants', { ...inSpare, player_id: player.id });
    const otherId = await made('participants', { ...inSpare, player_id: sparePlayerId });
    const refereeId = await made('match_referees', {
      match_id: spareMatchId,
      participant_id: umpireId,
      role: 'umpire',
    });
    cases.match_referees = {
      insert: { match_id: spareMatchId, participant_id: otherId, role: 'line_judge' },
      findInserted: { match_id: spareMatchId, role: 'line_judge' },
      update: { id: refereeId, column: 'participant_id', value: otherId },
      keepId: refereeId,
    };
  });

  afterAll(async () => {
    if (sparePlayerId) await admin.from('players').delete().eq('id', sparePlayerId);
    if (spareCompetitionId) {
      await admin.from('competitions').delete().eq('id', spareCompetitionId);
    }
  });

  const tables = [
    'competitions',
    'halls',
    'divisions',
    'teams',
    'players',
    'participants',
    'stages',
    'match_settings',
    'matchups',
    'matches',
    'match_players',
    'game_scores',
    'match_referees',
  ];

  test.each(tables)('%s は読める（画面が anon で読むため）', async (table) => {
    const { data, error } = await anon.from(table).select('id').limit(5);
    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
  });

  test.each(tables)('%s は追加できない', async (table) => {
    const { insert, findInserted } = cases[table];

    await anon.from(table).insert(insert);

    const { data } = await admin.from(table).select('id').match(findInserted);
    expect(data ?? [], 'anon が追加した行が入ってしまっている').toEqual([]);
  });

  test.each(tables)('%s は書き換えられない', async (table) => {
    const { id, column, value } = cases[table].update;
    const { data: before } = await admin.from(table).select(column).eq('id', id).single();

    await anon
      .from(table)
      .update({ [column]: value })
      .eq('id', id);

    const { data: after } = await admin.from(table).select(column).eq('id', id).single();
    expect(after).toEqual(before);
  });

  test.each(tables)('%s は削除できない', async (table) => {
    const { keepId } = cases[table];

    await anon.from(table).delete().eq('id', keepId);

    const { data } = await admin.from(table).select('id').eq('id', keepId);
    expect(data?.length, '狙った行が消えている').toBe(1);
  });
});

/**
 * 公開の状態（competitions の 4 列）。書き換えられると、誰でも公開前の画面を開けるようになる。
 * 「いまの大会」はほかのテストと共有しているので、専用の大会を作って試す。
 */
describe('公開の状態は anon から書き換えられない', () => {
  let competitionId = '';

  beforeAll(async () => {
    const { data, error } = await admin
      .from('competitions')
      .insert({ name: 'rls-テスト用（公開の状態）', held_on: '2099-01-03' })
      .select('id')
      .single();
    expect(error).toBeNull();
    competitionId = data!.id;
  });

  afterAll(async () => {
    if (competitionId) await admin.from('competitions').delete().eq('id', competitionId);
  });

  test.each(['participants_released', 'draw_released', 'entry_released', 'standings_released'])(
    '%s は書き換えられない',
    async (column) => {
      await anon
        .from('competitions')
        .update({ draw_released: true, [column]: true })
        .eq('id', competitionId);

      const { data } = await admin
        .from('competitions')
        .select('participants_released, draw_released, entry_released, standings_released')
        .eq('id', competitionId)
        .single();
      expect(data).toEqual({
        participants_released: false,
        draw_released: false,
        entry_released: false,
        standings_released: false,
      });
    }
  );
});

/**
 * 試合の入力担当の列（matches.scorer_participant_id / scorer_claimed_at）。
 * 担当は全員の画面に映すので読めるが、書けるのは入口（Route Handler）だけ。
 * 書けてしまうと、誰でも他人を担当から外したり、自分を担当にして点を止められる。
 */
describe('試合の入力担当の列は anon から読めるが書けない', () => {
  let matchId = '';
  let participantId = '';
  const scoredAt = '2027-01-22T10:00:00.000Z';

  beforeAll(async () => {
    const { data: match } = await admin
      .from('matches')
      .select('id')
      .order('created_at')
      .limit(1)
      .single();
    const { data: participant } = await admin
      .from('participants')
      .select('id')
      .order('created_at')
      .limit(1)
      .single();
    matchId = match!.id;
    participantId = participant!.id;
    await admin
      .from('matches')
      .update({ scorer_participant_id: participantId, scorer_claimed_at: scoredAt })
      .eq('id', matchId);
  });

  afterAll(async () => {
    await admin
      .from('matches')
      .update({ scorer_participant_id: null, scorer_claimed_at: null })
      .eq('id', matchId);
  });

  test('担当と担当になった時刻を読める', async () => {
    const { data, error } = await anon
      .from('matches')
      .select('scorer_participant_id, scorer_claimed_at')
      .eq('id', matchId)
      .single();
    expect(error).toBeNull();
    expect(data!.scorer_participant_id).toBe(participantId);
    expect(new Date(data!.scorer_claimed_at!).toISOString()).toBe(scoredAt);
  });

  test('担当を空にする書き換えは通らない', async () => {
    await anon.from('matches').update({ scorer_participant_id: null }).eq('id', matchId);

    const { data } = await admin
      .from('matches')
      .select('scorer_participant_id')
      .eq('id', matchId)
      .single();
    expect(data!.scorer_participant_id).toBe(participantId);
  });

  test('担当になった時刻の書き換えは通らない', async () => {
    await anon
      .from('matches')
      .update({ scorer_claimed_at: '2099-01-01T00:00:00.000Z' })
      .eq('id', matchId);

    const { data } = await admin
      .from('matches')
      .select('scorer_claimed_at')
      .eq('id', matchId)
      .single();
    expect(new Date(data!.scorer_claimed_at!).toISOString()).toBe(scoredAt);
  });
});

/**
 * お知らせの宛先（push_subscriptions）。
 * ほかの表と違い、**読むこともできない**。宛先（endpoint）を知られると、その人に
 * お知らせを送りつけられるため。触れるのは入口（Route Handler の service_role）だけ。
 * 仕様: docs/specs/2026-12-02-pwa.md
 */
describe('お知らせの宛先（push_subscriptions）は anon から読めず書けない', () => {
  const endpoint = `https://push.example.test/rls-${Math.random().toString(36).slice(2, 10)}`;
  let participantId = '';

  beforeAll(async () => {
    const { data: participant } = await admin
      .from('participants')
      .select('id')
      .order('created_at')
      .limit(1)
      .single();
    participantId = participant!.id;
    const { error } = await admin.from('push_subscriptions').insert({
      endpoint,
      p256dh: 'p256dh-original',
      auth: 'auth-original',
      participant_id: participantId,
    });
    expect(error, `宛先の準備に失敗: ${error?.message}`).toBeNull();
  });

  afterAll(async () => {
    await admin.from('push_subscriptions').delete().eq('endpoint', endpoint);
  });

  test('宛先は読めない', async () => {
    const { data, error } = await anon
      .from('push_subscriptions')
      .select('endpoint')
      .eq('endpoint', endpoint);
    const leaked = !error && (data?.length ?? 0) > 0;
    expect(leaked).toBe(false);
  });

  test('宛先は追加できない', async () => {
    const injected = `${endpoint}-injected`;
    await anon
      .from('push_subscriptions')
      .insert({ endpoint: injected, p256dh: 'x', auth: 'x', participant_id: participantId });

    const { data } = await admin.from('push_subscriptions').select('id').eq('endpoint', injected);
    expect(data).toEqual([]);
  });

  test('宛先は書き換えられない', async () => {
    await anon.from('push_subscriptions').update({ p256dh: 'tampered' }).eq('endpoint', endpoint);

    const { data } = await admin
      .from('push_subscriptions')
      .select('p256dh')
      .eq('endpoint', endpoint)
      .single();
    expect(data!.p256dh).toBe('p256dh-original');
  });

  test('宛先は削除できない', async () => {
    await anon.from('push_subscriptions').delete().eq('endpoint', endpoint);

    const { data } = await admin.from('push_subscriptions').select('id').eq('endpoint', endpoint);
    expect(data).toHaveLength(1);
  });
});

/**
 * 参加者の自己紹介と、名簿に書いた順（participants の列）。
 * 一覧に出すので読めるが、書けるのは取り込みだけ。
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 3）
 */
describe('参加者の自己紹介の列は anon から読めるが書けない', () => {
  const PLAYER_NUMBER = 700002;
  let participantId = '';
  const original = { roster_order: 1, level_comment: '元のレベル感', enthusiasm: '元の意気込み' };

  async function cleanup() {
    await admin.from('competitions').delete().eq('name', 'rls-テスト用（自己紹介）');
    await admin.from('players').delete().eq('player_number', PLAYER_NUMBER);
  }

  beforeAll(async () => {
    await cleanup();
    const competition = await admin
      .from('competitions')
      .insert({ name: 'rls-テスト用（自己紹介）', held_on: '2099-01-03' })
      .select('id')
      .single();
    const player = await admin
      .from('players')
      .insert({ player_number: PLAYER_NUMBER, name: 'rls-テスト用（自己紹介）' })
      .select('id')
      .single();
    const participant = await admin
      .from('participants')
      .insert({ competition_id: competition.data!.id, player_id: player.data!.id, ...original })
      .select('id')
      .single();
    expect(participant.error).toBeNull();
    participantId = participant.data!.id;
  });

  afterAll(cleanup);

  test('anon の鍵で自己紹介文を読めるが、書き換えられない', async () => {
    const columns = 'roster_order, level_comment, enthusiasm';
    const readByAnon = await anon
      .from('participants')
      .select(columns)
      .eq('id', participantId)
      .single();
    expect(readByAnon.data).toEqual(original);

    await anon
      .from('participants')
      .update({ roster_order: 9, level_comment: '書き換えた', enthusiasm: '書き換えた' })
      .eq('id', participantId);

    const { data } = await admin
      .from('participants')
      .select(columns)
      .eq('id', participantId)
      .single();
    expect(data).toEqual(original);
  });
});
