import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { loadTestEnv } from '../tests/load-env.mjs';
import type { Database } from '@/types/database';
import { enterAsPlayer, enterAsViewer } from './helpers/enter';
import { setStandingsReleased } from './helpers/standings-release';

/**
 * 参加者に見せる時期を分ける（公開の状態と管理者ログイン）。
 *
 * ここだけは手元の「いまの大会」の公開の状態を書き換える（画面テストは直列なので、ほかと重ならない）。
 * **終わったら必ず 3 つとも公開に戻す**（ほかの画面テストは「当日」が前提）。
 * 「順位」は組み合わせと一緒に切り替え、終わったら始める前の状態に戻す。
 *
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 2）
 */
const env = loadTestEnv();
const admin = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

let competitionId = '';
let competitionName = '';
let matchId = '';
let standingsReleasedBefore = false;
/** HTML に入っていてはいけない名前（出場者とチーム）。 */
let secrets: string[] = [];

async function setRelease(participants: boolean, draw: boolean, entry: boolean) {
  const { error } = await admin
    .from('competitions')
    .update({
      participants_released: participants,
      draw_released: draw,
      entry_released: entry,
      // 組み合わせが公開前のまま順位だけは公開できない（表の決まり）
      standings_released: draw,
    })
    .eq('id', competitionId);
  if (error) throw new Error(error.message);
}

test.beforeAll(async () => {
  const competition = await admin
    .from('competitions')
    .select('id, name')
    .eq('is_current', true)
    .single();
  if (competition.error) throw new Error(competition.error.message);
  competitionId = competition.data.id;
  competitionName = competition.data.name;

  const people = await admin
    .from('participants')
    .select('players!inner(name), teams!inner(name)')
    .eq('competition_id', competitionId)
    .limit(500);
  if (people.error) throw new Error(people.error.message);
  secrets = [...new Set(people.data.flatMap((row) => [row.players.name, row.teams.name]))];
  expect(secrets.length).toBeGreaterThan(5);

  const match = await admin
    .from('matches')
    .select('id, matchups!inner(stages!inner(competition_id))')
    .eq('matchups.stages.competition_id', competitionId)
    .limit(1)
    .single();
  if (match.error) throw new Error(match.error.message);
  matchId = match.data.id;

  // 「管理者の画面と参加者の当日の画面の違い」は、順位が公開中でないと対戦表の中身が違う
  standingsReleasedBefore = await setStandingsReleased(true);
});

test.afterEach(async () => {
  await setRelease(true, true, true);
});

test.afterAll(async () => {
  await setRelease(true, true, true);
  await setStandingsReleased(standingsReleasedBefore);
});

const paths = () => [
  '/',
  '/participants',
  '/bracket',
  '/matches',
  '/matches?court=1',
  `/matches/${matchId}`,
  `/matches/${matchId}/correct`,
  '/courts',
  '/me',
  '/enter',
  '/admin/releases',
];

/** 返ってくる HTML と、画面の移動で受け取る中身（RSC）。 */
async function bodiesOf(page: Page, path: string) {
  return {
    html: await (await page.request.get(path)).text(),
    rsc: await (await page.request.get(path, { headers: { RSC: '1' } })).text(),
  };
}

async function leakedNames(page: Page, path: string) {
  const { html, rsc } = await bodiesOf(page, path);
  return secrets.filter((secret) => html.includes(secret) || rsc.includes(secret));
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'メインメニュー' });
const menuLabels = (page: Page) => nav(page).getByRole('link').allTextContents();
const closedHeading = (page: Page, name: string) =>
  page.getByRole('heading', { name: `${name}は公開前です` });

async function loginAsAdmin(page: Page) {
  const response = await page.request.post('/api/admin/session', {
    data: { passcode: env.ADMIN_PASSCODE },
  });
  expect(response.status()).toBe(200);
}

test('公開しているときは名前が HTML にも RSC にも入る（下の調べ方が効いていることの確認）', async ({
  page,
}) => {
  await enterAsViewer(page);
  for (const path of ['/participants', '/bracket', '/matches', '/courts', '/me']) {
    const { html, rsc } = await bodiesOf(page, path);
    expect(rsc, path).not.toContain('<!DOCTYPE html>');
    for (const body of [html, rsc]) {
      expect(
        secrets.some((secret) => body.includes(secret)),
        path
      ).toBe(true);
    }
  }
});

test('3 つとも公開前なら、未入場でどの経路を開いても名前・組み合わせ・点が返らない', async ({
  page,
}) => {
  await setRelease(false, false, false);
  for (const path of paths()) {
    expect(await leakedNames(page, path), path).toEqual([]);
  }
  await page.goto('/');
  await expect(page).toHaveURL(/\/participants$/);
  await expect(closedHeading(page, '参加者一覧')).toBeVisible();
  await expect(page.getByRole('button', { name: '管理者ログイン' })).toBeVisible();
  await expect(nav(page)).toHaveCount(0);
  await expect(page.getByRole('link', { name: '参加者一覧を見る' })).toHaveCount(0);
  await page.goto('/enter');
  await expect(page).toHaveURL(/\/participants$/);
});

test('前に入場した Cookie が残っている端末でも、公開前の画面は見えない', async ({ page }) => {
  await enterAsPlayer(page, '愛知南', 'さとう');
  await setRelease(false, false, false);
  for (const path of paths()) {
    // 選手本人の名前は Cookie の中身なので、ほかの人の名前とチーム名を見る
    const leaked = (await leakedNames(page, path)).filter((name) => name !== 'さとう');
    expect(leaked, path).toEqual([]);
  }
});

test('参加者一覧だけ公開すると、未入場の / で一覧が見え、メニューは出ない', async ({ page }) => {
  await setRelease(true, false, false);
  await page.goto('/');

  await expect(page).toHaveURL(/\/participants$/);
  await expect(page.getByRole('heading', { level: 2, name: '愛知南' })).toBeVisible();
  await expect(nav(page)).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('link', { name: '対戦表' })).toHaveCount(0);

  for (const [path, name] of [
    ['/bracket', '対戦表'],
    ['/matches', '進行表'],
    ['/courts', '試合速報'],
    ['/me', 'myページ'],
  ]) {
    await page.goto(path);
    await expect(closedHeading(page, name)).toBeVisible();
    await expect(page.getByRole('link', { name: '参加者一覧を見る' })).toBeVisible();
  }
});

test('組み合わせを公開すると、未入場のまま対戦表・進行表が見え、メニューが 3 つになる', async ({
  page,
}) => {
  await setRelease(true, true, false);
  for (const path of ['/matches', `/matches/${matchId}`, '/bracket']) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('heading', { name: /公開前です/ })).toHaveCount(0);
    expect(await menuLabels(page)).toEqual(['参加者', '進行表', '対戦表']);
  }
  await nav(page).getByRole('link', { name: '参加者' }).click();
  await expect(page.getByRole('heading', { level: 2, name: '愛知南' })).toBeVisible();
  await expect(nav(page).getByRole('link', { name: '参加者' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(page.getByRole('main').getByRole('link', { name: '対戦表' })).toHaveCount(0);
});

test('組み合わせだけ公開中は、前の入場の Cookie が残る選手も訂正できない。管理者は開ける', async ({
  page,
}) => {
  const idOf = async (status: 'done' | 'waiting') => {
    const { data, error } = await admin
      .from('matches')
      .select('id, matchups!inner(stages!inner(competition_id))')
      .eq('matchups.stages.competition_id', competitionId)
      .eq('status', status)
      .not('court_number', 'is', null)
      .limit(1)
      .single();
    if (error) throw new Error(error.message);
    return data.id;
  };
  const [doneId, waitingId] = await Promise.all([idOf('done'), idOf('waiting')]);
  const correctLink = page.getByRole('link', { name: '得点を訂正する' });
  const courtsLink = page.getByRole('link', { name: /試合速報を開く/ });

  await enterAsPlayer(page, '愛知南', 'さとう');
  await setRelease(true, true, false);
  await page.goto(`/matches/${doneId}/correct`);
  await expect(page).toHaveURL(new RegExp(`/matches/${doneId}$`));
  await expect(page.getByTestId('result-table')).toBeVisible();
  await expect(correctLink).toHaveCount(0);
  await page.goto(`/matches/${waitingId}`);
  await expect(page.getByTestId('match-detail-card')).toBeVisible();
  await expect(courtsLink).toHaveCount(0);

  await loginAsAdmin(page);
  await page.goto(`/matches/${waitingId}`);
  await expect(courtsLink).toBeVisible();
  await page.goto(`/matches/${doneId}`);
  await correctLink.click();
  await expect(page).toHaveURL(new RegExp(`/matches/${doneId}/correct$`));
});

test('参加者一覧を公開前に戻すと、対戦表の中の入口も消え、/ は進行表になる', async ({ page }) => {
  await setRelease(false, true, false);
  await page.goto('/');
  await expect(page).toHaveURL(/\/matches$/);
  expect(await menuLabels(page)).toEqual(['進行表', '対戦表']);
  await page.goto('/bracket');
  await expect(page.getByTestId('participants-link')).toHaveCount(0);
});

test('当日の入場を公開すると、未入場の / は /enter に着き、名前を押すと 4 つのメニューになる', async ({
  page,
}) => {
  await setRelease(true, true, true);
  await page.goto('/');
  await expect(page).toHaveURL(/\/enter$/);

  await page.getByRole('button', { name: /愛知南/ }).click();
  await page.getByRole('button', { name: /さとう/ }).click();

  await expect(page).toHaveURL(/\/courts$/);
  expect(await menuLabels(page)).toEqual(['試合速報', '進行表', '対戦表', 'myページ']);
});

test('当日の入場が公開前は、選手でも観戦でも入場できない（403）', async ({ page }) => {
  await setRelease(true, true, false);
  const player = await admin
    .from('participants')
    .select('player_id')
    .eq('competition_id', competitionId)
    .limit(1)
    .single();
  for (const data of [{ as: 'viewer' }, { as: 'player', playerId: player.data!.player_id }]) {
    const response = await page.request.post('/api/session', { data });
    expect(response.status()).toBe(403);
    expect((await response.json()).error).toContain('公開されていません');
  }
});

test('公開前に戻したあと、メニューで画面を移ると公開前の文が出る', async ({ page }) => {
  await enterAsViewer(page);
  await page.goto('/courts');
  await setRelease(false, false, false);

  await nav(page).getByRole('link', { name: '対戦表' }).click();
  await expect(closedHeading(page, '対戦表')).toBeVisible();
  await nav(page).getByRole('link', { name: '進行表' }).click();
  await expect(closedHeading(page, '進行表')).toBeVisible();
});

test('ログインしていなければ公開の設定は開けず、入口も 401', async ({ page }) => {
  await enterAsPlayer(page, '愛知南', 'さとう');
  await page.goto('/admin/releases');

  await expect(page).toHaveURL(/\/courts$/);
  await expect(page.getByText('公開の設定')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '管理' })).toHaveCount(0);
  const response = await page.request.put('/api/admin/releases', {
    data: { target: 'participants', released: false },
  });
  expect(response.status()).toBe(401);
});

test('管理者ログイン → 全部見える → 公開の設定で公開 → ログアウト', async ({ page }) => {
  await setRelease(false, false, false);
  const releaseLogs = () =>
    admin
      .from('write_logs')
      .select('player_id, player_name, action')
      .like('action', 'release.%')
      .order('id', { ascending: false })
      .limit(1000);
  const before = (await releaseLogs()).data!.length;

  await page.goto('/participants');
  await page.getByRole('button', { name: '管理者ログイン' }).click();
  await page.getByPlaceholder('管理者用の暗証番号').fill(env.ADMIN_PASSCODE);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();

  // ログインした直後に、中身も下のメニューも描き直される
  await expect(page.getByRole('heading', { level: 2, name: '愛知南' })).toBeVisible();
  await expect(page.getByRole('link', { name: '管理' })).toBeVisible();
  await expect(nav(page).getByRole('link')).toHaveCount(4);
  await expect(page.getByRole('button', { name: '管理者ログイン' })).toHaveCount(0);

  // 未入場でも 5 画面とも中身が見える（myページは名前選び）
  for (const path of ['/bracket', '/matches', '/courts', '/me']) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('heading', { name: /公開前です/ })).toHaveCount(0);
  }
  await expect(page.getByText('あなたのチームを選んでください')).toBeVisible();

  // 入場画面の一番下は「公開の設定」に変わる
  await page.goto('/enter');
  await expect(page.getByRole('button', { name: '管理者ログイン' })).toHaveCount(0);
  await page.getByRole('link', { name: '公開の設定' }).click();

  await expect(page.getByRole('switch', { name: '当日の入場' })).toBeDisabled();
  await page.getByRole('switch', { name: '参加者一覧' }).click();
  await page.getByRole('button', { name: '公開する' }).click();
  await expect(page.getByRole('switch', { name: '参加者一覧' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  const logs = (await releaseLogs()).data!;
  expect(logs.length).toBe(before + 1);
  expect(logs[0]).toEqual({ player_id: null, player_name: '管理者', action: 'release.publish' });

  await page.getByRole('button', { name: 'ログアウト' }).click();
  await expect(page).toHaveURL(/\/participants$/);
  await expect(page.getByRole('button', { name: '管理者ログイン' })).toBeVisible();
  await expect(page.getByRole('link', { name: '管理' })).toHaveCount(0);
  await expect(nav(page)).toHaveCount(0);
});

test('違う暗証番号は、その場で理由が出る', async ({ page }) => {
  await page.goto('/participants');
  await page.getByRole('button', { name: '管理者ログイン' }).click();
  await page.getByPlaceholder('管理者用の暗証番号').fill('ちがう暗証番号です');
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();

  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('暗証番号が違います');
});

test('管理者の画面と参加者の当日の画面の違いは、上の帯の［管理］だけ', async ({ page }) => {
  await enterAsPlayer(page, '愛知南', 'さとう');
  const read = async (path: string) => {
    await page.goto(path);
    await expect(nav(page).getByRole('link')).toHaveCount(4);
    // 帯の副題は画面が動き出してから入る。待たずに読むと、片方だけ副題が無いまま比べて落ちる
    await expect(page.locator('header p')).toBeVisible();
    return {
      header: await page.locator('header').innerText(),
      menu: await menuLabels(page),
      body: await page.locator('header ~ *').allInnerTexts(),
    };
  };
  for (const path of ['/bracket', '/matches', '/me']) {
    await page.context().clearCookies({ name: 'eriataiko_admin' });
    const participant = await read(path);
    await loginAsAdmin(page);
    const manager = await read(path);

    expect(manager.body, path).toEqual(participant.body);
    expect(manager.menu).toEqual(participant.menu);
    expect(manager.header.replace('管理', '').trim()).toBe(participant.header.trim());
  }
});

for (const width of [375, 390]) {
  test(`幅 ${width}px で、長い大会名でも中央のまま［管理］に重ならず、押せる大きさがある`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await loginAsAdmin(page);
    const rename = async (name: string) => {
      const { error } = await admin.from('competitions').update({ name }).eq('id', competitionId);
      if (error) throw new Error(error.message);
    };
    try {
      for (const name of ['第5回エリア対抗バドミントン大会 2027 冬の部', competitionName]) {
        await rename(name);
        await page.goto('/participants');
        const button = (await page.getByRole('link', { name: '管理' }).boundingBox())!;
        const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
        const icon = (await page.locator('header svg').first().boundingBox())!;

        expect(button.width).toBeGreaterThanOrEqual(44);
        expect(button.height).toBeGreaterThanOrEqual(44);
        expect(button.x + button.width).toBeLessThanOrEqual(width);
        expect(heading.x + heading.width).toBeLessThanOrEqual(button.x);
        // シャトルと大会名のかたまりが、画面の真ん中にある
        expect(Math.abs((icon.x + heading.x + heading.width) / 2 - width / 2)).toBeLessThan(1);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow).toBe(0);
      }
    } finally {
      await rename(competitionName);
    }
  });
}
