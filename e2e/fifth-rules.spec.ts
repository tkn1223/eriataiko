import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { loadTestEnv } from '../tests/load-env.mjs';
import type { Database } from '@/types/database';
import { enterAsPlayer } from './helpers/enter';
import { setStandingsReleased } from './helpers/standings-release';

/**
 * 第 5 回の形（総当たりの段が 2 つ・審判・コートは A〜J）の画面確認。
 * 中身の出し分けは部品のテストで確かめているので、ここでは**実際の表からつながって出ること**と、
 * スマホの幅で横にはみ出さないことを測る。
 * 仕様: docs/specs/2026-12-30-fifth-rules.md
 *
 * seed の大会に「団体戦」の段を足し、終わったら消す（seed の「さとう」が主審）。
 * 「順位」の公開の状態も切り替えるので、終わったら始める前の状態に戻す。
 */

const env = loadTestEnv();
const admin = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const COMPETITION_ID = 'c0000000-0000-4000-8000-000000000001';
const TEAM_AINAN_ID = '40000000-0000-4000-8000-000000000001';
const TEAM_CHUO_ID = '40000000-0000-4000-8000-000000000002';
const DIVISION_1_ID = 'd0000000-0000-4000-8000-000000000001';
const STAGE_NAME = '団体戦';
const COURT_NUMBER = 10; // J コート

/** 崩れるのは長い名前のとき。どれも架空の名前。 */
const PLAYERS = [
  { number: 899961, name: '勅使河原　長十郎左衛門', teamId: TEAM_AINAN_ID },
  { number: 899962, name: '五十嵐　十四郎之助', teamId: TEAM_CHUO_ID },
  { number: 899963, name: '小鳥遊　寿限無太郎', teamId: null },
] as const;

let matchId = '';

function must<T>(result: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (result.error || result.data === null) throw new Error(result.error?.message ?? 'no data');
  return result.data as NonNullable<T>;
}

async function cleanup() {
  await admin.from('stages').delete().eq('competition_id', COMPETITION_ID).eq('name', STAGE_NAME);
  await admin
    .from('players')
    .delete()
    .in(
      'player_number',
      PLAYERS.map((p) => p.number)
    );
}

test.beforeAll(async () => {
  await cleanup();
  const participantIds: string[] = [];
  for (const player of PLAYERS) {
    const { id } = must(
      await admin
        .from('players')
        .insert({ player_number: player.number, name: player.name })
        .select('id')
        .single()
    );
    const participant = must(
      await admin
        .from('participants')
        .insert({
          competition_id: COMPETITION_ID,
          player_id: id,
          team_id: player.teamId,
          division_id: player.teamId ? DIVISION_1_ID : null,
        })
        .select('id')
        .single()
    );
    participantIds.push(participant.id);
  }
  const sato = must(
    await admin
      .from('participants')
      .select('id, players!inner(name)')
      .eq('competition_id', COMPETITION_ID)
      .eq('team_id', TEAM_AINAN_ID)
      .eq('players.name', 'さとう')
      .single()
  );

  const stage = must(
    await admin
      .from('stages')
      .insert({
        competition_id: COMPETITION_ID,
        name: STAGE_NAME,
        format: 'league',
        sort_order: 15,
      })
      .select('id')
      .single()
  );
  const matchup = must(
    await admin
      .from('matchups')
      .insert({
        stage_id: stage.id,
        round_name: '団体戦 1回戦',
        side_a_team_id: TEAM_AINAN_ID,
        side_b_team_id: TEAM_CHUO_ID,
      })
      .select('id')
      .single()
  );
  // J コートの、いまの試合（呼出中）と次の試合
  const matches = must(
    await admin
      .from('matches')
      .insert(
        [1, 2].map((order) => ({
          matchup_id: matchup.id,
          division_id: DIVISION_1_ID,
          order_in_matchup: order,
          court_number: COURT_NUMBER,
          order_in_court: order + 2,
          max_game_count: 3,
        }))
      )
      .select('id, order_in_matchup')
  );
  const idOf = (order: number) => matches.find((m) => m.order_in_matchup === order)!.id;
  matchId = idOf(1);
  const players = await admin.from('match_players').insert(
    [idOf(1), idOf(2)].flatMap((id) => [
      { match_id: id, side: 'a', participant_id: participantIds[0], order_in_pair: 1 },
      { match_id: id, side: 'b', participant_id: participantIds[1], order_in_pair: 1 },
    ])
  );
  const referees = await admin.from('match_referees').insert([
    { match_id: idOf(1), participant_id: sato.id, role: 'umpire' },
    { match_id: idOf(1), participant_id: participantIds[2], role: 'line_judge' },
    // 次の試合は主審と線審が入れ替わる（どちらの試合の審判かを取り違えないように）
    { match_id: idOf(2), participant_id: participantIds[2], role: 'umpire' },
    { match_id: idOf(2), participant_id: sato.id, role: 'line_judge' },
  ]);
  if (players.error || referees.error) throw new Error('出場者・審判を入れられませんでした');
});

test.afterAll(cleanup);

async function expectNoSideScroll(page: Page, width: number) {
  const measured = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(measured.innerWidth).toBe(width);
  expect(measured.scrollWidth).toBe(width);
}

for (const width of [375, 390]) {
  test.describe(`${width}px 幅`, () => {
    test.beforeEach(async ({ page }) => {
      await enterAsPlayer(page, '愛知南', 'さとう');
      await page.setViewportSize({ width, height: 844 });
    });

    test('進行表のコートの札に、いまの試合と次の試合の審判が出て、横にはみ出さない', async ({
      page,
    }) => {
      await page.goto('/matches');
      const card = page.getByTestId(`matches-court-card-${COURT_NUMBER}`);
      await expect(card).toContainText('Jコート');
      const cardBox = (await card.boundingBox())!;
      for (const text of ['審判 さとう・小鳥遊　寿限無太郎', '審判 小鳥遊　寿限無太郎・さとう']) {
        const line = card.getByText(text, { exact: true });
        await expect(line).toBeVisible();
        const lineBox = (await line.boundingBox())!;
        expect(lineBox.x + lineBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
        // 「…」で切れずに、2 人とも読める
        expect(await line.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      await expectNoSideScroll(page, width);
    });

    test('進行表の行と詳しい画面に審判が出て、横にはみ出さない', async ({ page }) => {
      await page.goto(`/matches?court=${COURT_NUMBER}`);
      const row = page.getByTestId(`match-row-${matchId}`);
      await expect(row).toContainText('審判 さとう・小鳥遊　寿限無太郎');
      await expect(page.getByRole('heading', { level: 2, name: /^Jコート/ })).toBeVisible();
      await expectNoSideScroll(page, width);

      await page.goto(`/matches/${matchId}`);
      await expect(page.getByText('主審 さとう')).toBeVisible();
      await expect(page.getByText('線審 小鳥遊　寿限無太郎')).toBeVisible();
      await expectNoSideScroll(page, width);
    });

    test('マイページに審判の担当が出て、横にはみ出さない', async ({ page }) => {
      await page.goto('/me');
      const duties = page.getByTestId('referee-duties');
      await expect(duties).toContainText('3試合目');
      await expect(duties).toContainText('Jコート');
      await expect(duties).toContainText('主審（得点を入力）');
      await expectNoSideScroll(page, width);
    });

    test('対戦表に段ごとのタブが出て、選んだ段の表になり、横にはみ出さない', async ({ page }) => {
      await page.goto('/bracket');
      await expect(page.getByRole('button', { name: '予選リーグ' })).toBeVisible();
      await page.getByRole('button', { name: STAGE_NAME }).click();
      await expect(page.getByRole('heading', { name: `${STAGE_NAME}の表` })).toBeVisible();
      await expectNoSideScroll(page, width);
      // 3 つ並んだタブも指で押せる高さ
      const box = (await page.getByRole('button', { name: STAGE_NAME }).boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
    });
  });
}

test.describe('順位の公開', () => {
  let releasedBefore = false;

  test.beforeAll(async () => {
    releasedBefore = await setStandingsReleased(false);
  });
  test.beforeEach(async ({ page }) => {
    await setStandingsReleased(false);
    await enterAsPlayer(page, '愛知南', 'さとう');
  });
  test.afterAll(async () => {
    await setStandingsReleased(releasedBefore);
  });

  /** 画面の移動で受け取る中身（RSC）。画面に出していないものも、渡していれば入っている。 */
  const pageData = async (page: Page) =>
    (await page.request.get('/bracket', { headers: { RSC: '1' } })).text();
  /** 対戦ごとの勝ち数は、対戦の試合の一覧のすぐ後ろに並ぶ（1 試合ごとの数字とは区別できる）。 */
  const CARD_TOTAL = /\}\],"gamesWonA"/;
  const prelimCell = (page: Page) =>
    page.getByRole('button', { name: '愛知南 対 愛知中央 の対戦' });

  async function openPrelim(page: Page) {
    await page.goto('/bracket');
    await page.getByRole('button', { name: '予選リーグ' }).click();
  }

  /** 進行表をチーム名で探したときの、終わった試合の見出し。 */
  async function searchTeamDoneHeading(page: Page) {
    await page.goto('/matches');
    await page.getByRole('searchbox').fill('愛知南');
    return page.getByTestId('search-results').getByRole('heading', { name: /^終わった試合/ });
  }

  async function expectHidden(page: Page) {
    await openPrelim(page);
    await expect(page.getByText('順位は閉会式で発表します')).toBeVisible();
    await expect(page.getByTestId('standings-scroll')).toHaveCount(0);
    await expect(prelimCell(page)).toHaveText('試合中');
    await expect(page.getByText(/○ 勝ち/)).toHaveCount(0);

    const data = await pageData(page);
    expect(data).toContain('gamesWonA'); // 1 試合ごとの数字は渡している
    expect(data).not.toMatch(CARD_TOTAL);
    expect(data).not.toMatch(/stageWins|matchWins|totalPoints/);

    await expect(await searchTeamDoneHeading(page)).toHaveText('終わった試合');
  }

  async function expectPublic(page: Page) {
    await openPrelim(page);
    await expect(page.getByRole('heading', { name: '順位表（暫定）' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: `${STAGE_NAME}の勝ち` })).toBeVisible();
    await expect(prelimCell(page)).toContainText('-');
    await expect(page.getByText(/○ 勝ち/)).toBeVisible();

    const data = await pageData(page);
    expect(data).toMatch(CARD_TOTAL);
    expect(data).toContain('totalPoints');

    await expect(await searchTeamDoneHeading(page)).toHaveText(/終わった試合 ・ \d+勝\d+敗/);
  }

  test('公開前は順位も対戦の勝ち数も出ず、ページに渡すデータにも入っていない', async ({ page }) => {
    await expectHidden(page);

    await openPrelim(page);
    await prelimCell(page).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByTestId('card-result-score')).toHaveText('vs');
    await expect(sheet.getByText(/の勝利|引き分け/)).toHaveCount(0);
  });

  test('［管理］で「順位」を公開すると参加者に出て、戻すと消える', async ({ page }) => {
    const loginAsAdmin = async () => {
      const response = await page.request.post('/api/admin/session', {
        data: { passcode: env.ADMIN_PASSCODE },
      });
      expect(response.status()).toBe(200);
    };
    const toggle = async (confirm: string) => {
      await loginAsAdmin();
      await page.goto('/admin/releases');
      const before = await page.getByRole('switch', { name: '順位' }).getAttribute('aria-checked');
      await page.getByRole('switch', { name: '順位' }).click();
      await page.getByRole('button', { name: confirm }).click();
      await expect(page.getByRole('switch', { name: '順位' })).toHaveAttribute(
        'aria-checked',
        before === 'true' ? 'false' : 'true'
      );
      // ここから先は参加者として見る
      await page.context().clearCookies({ name: 'eriataiko_admin' });
    };

    await expectHidden(page);
    await toggle('公開する');
    await expectPublic(page);
    await toggle('公開前に戻す');
    await expectHidden(page);
  });

  for (const width of [375, 390]) {
    test(`${width}px 幅で、公開前・公開後・管理者の対戦表が横にはみ出さない`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });

      await openPrelim(page);
      await expect(page.getByText('順位は閉会式で発表します')).toBeVisible();
      await expectNoSideScroll(page, width);

      // 管理者は公開前でも順位表が見える
      const response = await page.request.post('/api/admin/session', {
        data: { passcode: env.ADMIN_PASSCODE },
      });
      expect(response.status()).toBe(200);
      await openPrelim(page);
      await expect(page.getByText('参加者にはまだ見えません')).toBeVisible();
      await expectNoSideScroll(page, width);
      // 進行表の「探す」でも、管理者には公開前からチームの勝敗が見える
      await expect(await searchTeamDoneHeading(page)).toHaveText(/終わった試合 ・ \d+勝\d+敗/);
      await page.context().clearCookies({ name: 'eriataiko_admin' });

      await setStandingsReleased(true);
      await openPrelim(page);
      const table = page.getByTestId('standings-scroll');
      await expect(table).toBeVisible();
      expect(await table.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expectNoSideScroll(page, width);
    });
  }
});
