import { expect, test } from '@playwright/test';

/**
 * /install（ホーム画面への追加方法）。
 * 案内の紙や LINE で URL を配るだけのページで、アプリの中からはどこにもつながない。
 * 入場していなくても開ける（入場前の人に配るため）。
 */

test('入場していなくても /install を開くと追加方法の案内が出る', async ({ page }) => {
  const response = await page.goto('/install');

  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: /ホーム画面に追加しよう/ })).toBeVisible();
});

test('「大会アプリを開く」を押すとアプリのトップへ行く', async ({ page }) => {
  // 案内ページそのものをホーム画面に追加されないよう、先にアプリ本体を開いてもらう
  await page.goto('/install');

  await expect(page.getByRole('link', { name: '大会アプリを開く' })).toHaveAttribute('href', '/');
});

test('Android で開くと Android の手順が先に出る', async ({ browser }) => {
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36',
  });
  const page = await context.newPage();
  await page.goto('/install');

  await expect(page.getByRole('tab', { name: 'Android' })).toHaveAttribute('aria-selected', 'true');
  await context.close();
});
