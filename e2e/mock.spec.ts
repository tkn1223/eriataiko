import { expect, test, type Page } from '@playwright/test';
import { loadTestEnv } from '../tests/load-env.mjs';
import {
  deleteLocalMockCompetition,
  resetLocalMockCompetition,
} from '../tests/helpers/mock-competition';

/**
 * 試し用の画面（/mock/...）。本物と同じ流れで入り、帯が出て、リンクが mock/ の中に留まる。
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */

test.beforeAll(async () => {
  await resetLocalMockCompetition();
});
test.afterAll(deleteLocalMockCompetition);

const BANNER = 'これは試しの画面です（本番の結果ではありません）';

/** 画面の中のリンクの行き先が、全部 /mock/ の中にある */
async function expectLinksStayInMock(page: Page) {
  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
  expect(hrefs.length).toBeGreaterThan(0);
  expect(hrefs.filter((href) => !href.startsWith('/mock/'))).toEqual([]);
}

/** 本物と同じ流れ（チームを選ぶ → 名前をタップ）で入る */
async function enterAsPlayer(page: Page) {
  await page.goto('/mock/enter');
  await page.getByRole('button', { name: /中日本A/ }).click();
  await page.getByRole('button', { name: /#9001/ }).click();
  await expect(page).toHaveURL(/\/mock\/courts$/);
}

const PATHS = ['/mock/courts', '/mock/matches', '/mock/bracket', '/mock/me'];

test('まだ入っていなければ、どの画面も試し用の入場画面へ移り、帯が出る', async ({ page }) => {
  for (const path of ['/mock', ...PATHS]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/mock\/enter$/);
  }
  await expect(page.getByText(BANNER)).toBeVisible();
  await expect(page.getByText('あなたのチームを選んでください')).toBeVisible();
});

test('観戦で入ると全画面が見え、帯が出て、リンクが mock/ に留まる', async ({ page }) => {
  await page.goto('/mock/enter');
  await page.getByRole('button', { name: /観戦の方はこちら/ }).click();
  await expect(page).toHaveURL(/\/mock\/courts$/);

  for (const path of PATHS) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByText(BANNER)).toBeVisible();
    await expectLinksStayInMock(page);
  }
  // 本物と同じく、観戦者の myページには名前選びが出る
  await page.getByRole('button', { name: /中日本A/ }).click();
  await page.getByRole('button', { name: /#9001/ }).click();
  await expect(page.getByTestId('my-heading')).toBeVisible();
});

test('進行表の行から試合の詳しい画面へ行っても mock/ の中', async ({ page }) => {
  await enterAsPlayer(page);
  await page.goto('/mock/matches?court=1');
  await page.locator('a[href^="/mock/matches/"]').first().click();

  await expect(page).toHaveURL(/\/mock\/matches\/[0-9a-f-]+$/);
  await expect(page.getByText(BANNER)).toBeVisible();
  await expectLinksStayInMock(page);
});

test('名前を選ぶとマイページがその人になり、「名前を選ぶ画面に戻る」で選び直せる', async ({
  page,
}) => {
  await enterAsPlayer(page);
  await page.goto('/mock/me');

  await expect(page.getByTestId('my-heading')).toBeVisible();
  await expect(page.getByText(/お知らせ/)).toHaveCount(0);

  await page.getByRole('button', { name: /名前を選ぶ画面に戻る/ }).click();
  await expect(page).toHaveURL(/\/mock\/enter$/);
  await expect(page.getByText('あなたのチームを選んでください')).toBeVisible();
});

test('管理者は公開の設定から mock/ へ行き、［管理］で戻れる', async ({ page }) => {
  const login = await page.request.post('/api/admin/session', {
    data: { passcode: loadTestEnv().ADMIN_PASSCODE },
  });
  expect(login.ok()).toBe(true);

  await page.goto('/admin/releases');
  await page.getByRole('link', { name: /試し用の画面/ }).click();
  await expect(page).toHaveURL(/\/mock\/enter$/);
  await expect(page.getByRole('link', { name: '公開の設定' })).toBeVisible();

  await page.getByRole('button', { name: /観戦の方はこちら/ }).click();
  await expect(page).toHaveURL(/\/mock\/courts$/);
  await page.getByRole('link', { name: '管理' }).click();
  await expect(page).toHaveURL(/\/admin\/releases$/);
});

for (const width of [390, 375]) {
  test(`幅 ${width}px で、入場画面も試合速報も横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const scrollWidth = () => page.evaluate(() => document.documentElement.scrollWidth);

    await page.goto('/mock/enter');
    await expect(page.getByText(BANNER)).toBeVisible();
    expect(await scrollWidth()).toBe(width);
    await enterAsPlayer(page);
    await expect(page.getByText(BANNER)).toBeVisible();
    expect(await scrollWidth()).toBe(width);
  });
}
