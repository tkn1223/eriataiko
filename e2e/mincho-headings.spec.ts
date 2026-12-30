import { expect, test, type Locator } from '@playwright/test';
import { enterAsPlayer } from './helpers/enter';
import { setStandingsReleased } from './helpers/standings-release';

/**
 * 見出しの字体（2026-11-29 yosuke さん「決勝トーナメントの字体を全ページに」）。
 * まとまりの見出しは明朝の太字＋右に細い線、カードの「Aコート」と myページの名前は明朝の太字。
 * 字体は画面で測るしかないので e2e で確かめる。
 */

async function fontFamilyOf(locator: Locator) {
  return locator.evaluate((element) => getComputedStyle(element).fontFamily);
}

async function hasLineAfter(locator: Locator) {
  return locator.evaluate((element) => getComputedStyle(element, '::after').content === '""');
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterAsPlayer(page, '愛知南', 'たろう');
});

test('試合速報: カードの「Aコート」が明朝', async ({ page }) => {
  await page.goto('/courts');
  const courtName = page.getByText('Aコート', { exact: true }).first();
  expect(await fontFamilyOf(courtName)).toMatch(/Mincho/);
});

test('進行表: カードの「Aコート」と、見出し「コート未定」が明朝。「コート未定」は右に線', async ({
  page,
}) => {
  await page.goto('/matches');
  expect(await fontFamilyOf(page.getByText('Aコート', { exact: true }).first())).toMatch(/Mincho/);
  const undecided = page.getByRole('heading', { name: 'コート未定' });
  expect(await fontFamilyOf(undecided)).toMatch(/Mincho/);
  expect(await hasLineAfter(undecided)).toBe(true);
});

test('対戦表: 見出し「予選リーグの表」「順位表（暫定）」が明朝で、右に線', async ({ page }) => {
  const before = await setStandingsReleased(true);
  try {
    await page.goto('/bracket');
    for (const name of ['予選リーグの表', '順位表（暫定）']) {
      const heading = page.getByRole('heading', { name });
      expect(await fontFamilyOf(heading)).toMatch(/Mincho/);
      expect(await hasLineAfter(heading)).toBe(true);
    }
  } finally {
    await setStandingsReleased(before);
  }
});

test('myページ: 自分の名前が明朝', async ({ page }) => {
  await page.goto('/me');
  const name = page.getByText('たろう', { exact: true }).first();
  expect(await fontFamilyOf(name)).toMatch(/Mincho/);
});
