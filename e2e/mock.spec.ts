import { expect, test, type Page } from '@playwright/test';
import {
  deleteLocalMockCompetition,
  resetLocalMockCompetition,
} from '../tests/helpers/mock-competition';

/**
 * 試し用の画面（/mock/...）。入場していなくても開け、帯が出て、リンクが mock/ の中に留まる。
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */

test.beforeAll(async () => {
  await resetLocalMockCompetition();
});
test.afterAll(deleteLocalMockCompetition);

const BANNER = 'これは試しの画面です（本番の結果ではありません）';
const person = (page: Page) => page.getByRole('combobox', { name: 'いまの自分' });

/** 画面の中のリンクの行き先が、全部 /mock/ の中にある */
async function expectLinksStayInMock(page: Page) {
  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')!));
  expect(hrefs.length).toBeGreaterThan(0);
  expect(hrefs.filter((href) => !href.startsWith('/mock/'))).toEqual([]);
}

/** 1 人目の選手を選んで、入り直しが終わるまで待つ */
async function choosePlayer(page: Page) {
  const value = await person(page).locator('optgroup option').first().getAttribute('value');
  await person(page).selectOption(value!);
  await expect(person(page)).toBeEnabled();
  await expect(person(page)).toHaveValue(value!);
}

for (const path of ['/mock/courts', '/mock/matches', '/mock/bracket', '/mock/me']) {
  test(`${path} は入場していなくても開け、帯が出て、リンクが mock/ に留まる`, async ({ page }) => {
    await page.goto(path);

    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByText(BANNER)).toBeVisible();
    await expect(person(page)).toBeVisible();
    await expectLinksStayInMock(page);
  });
}

test('進行表の行から試合の詳しい画面へ行っても mock/ の中', async ({ page }) => {
  await page.goto('/mock/matches?court=1');
  await page.locator('a[href^="/mock/matches/"]').first().click();

  await expect(page).toHaveURL(/\/mock\/matches\/[0-9a-f-]+$/);
  await expect(page.getByText(BANNER)).toBeVisible();
  await expectLinksStayInMock(page);
});

test('選手を選ぶとマイページがその人になり、お知らせと入り直しのボタンは出ない', async ({
  page,
}) => {
  await page.goto('/mock/me');
  await choosePlayer(page);

  await expect(page.getByTestId('my-heading')).toBeVisible();
  await expect(page.getByText(/名前を選ぶ画面に戻る/)).toHaveCount(0);
  await expect(page.getByText(/お知らせ/)).toHaveCount(0);
});

for (const width of [390, 375]) {
  test(`幅 ${width}px で、帯と「いまの自分」欄が横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/mock/courts');
    await choosePlayer(page);

    for (const target of [page.getByText(BANNER), person(page)]) {
      const box = (await target.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
