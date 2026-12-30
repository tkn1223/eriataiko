import { expect, test } from '@playwright/test';

/**
 * 入場画面。見た目は運用中のアプリ（badminton-app）に合わせてある。
 * 流れは「チームを選ぶ → 名前をタップ」で入場する。チーム分けの無い大会では
 * チームを選ぶ画面ごと出さない。見るだけの人は最初の画面の一番下から入れる。
 */

/** 手元の見本データ（supabase/seed.sql）の 1 チーム目と、そこに居る人。 */
const TEAM = '愛知南';
const PLAYER = 'さとう';

test.describe('入場画面', () => {
  test('チームを選ぶと、そのチームの人が名前のボタンで並ぶ', async ({ page }) => {
    await page.goto('/enter');

    await expect(page.getByText('あなたのチームを選んでください')).toBeVisible();
    await page.getByRole('button', { name: new RegExp(TEAM) }).click();

    await expect(page.getByText('あなたの名前をタップ')).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(PLAYER) })).toBeVisible();
    // 部ごとにまとまっている
    await expect(page.getByText('1部', { exact: true })).toBeVisible();
  });

  test('「← 戻る」でチーム選びに戻れる', async ({ page }) => {
    await page.goto('/enter');
    await page.getByRole('button', { name: new RegExp(TEAM) }).click();
    await page.getByRole('button', { name: '← 戻る' }).click();

    await expect(page.getByText('あなたのチームを選んでください')).toBeVisible();
  });

  test('観戦の入口から、そのまま大会の画面に入れる', async ({ page }) => {
    await page.goto('/enter');
    await page.getByRole('button', { name: /観戦の方はこちら/ }).click();

    // 「観戦中」の画面は挟まない
    await expect(page).toHaveURL(/\/courts$/);
    await expect(page.getByText('観戦中')).toHaveCount(0);
  });

  test('名前を押すだけで入場でき、何も聞かれずに大会の画面に移る', async ({ page }) => {
    await page.goto('/enter');
    await page.getByRole('button', { name: new RegExp(TEAM) }).click();
    await page.getByRole('button', { name: new RegExp(PLAYER) }).click();

    await expect(page).toHaveURL(/\/courts$/);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('入場済みで入場画面を開くと、大会の画面へ送られる', async ({ page }) => {
    await page.goto('/enter');
    await page.getByRole('button', { name: /観戦の方はこちら/ }).click();
    await expect(page).toHaveURL(/\/courts$/);

    await page.goto('/enter');

    await expect(page).toHaveURL(/\/courts$/);
  });

  test('390px 幅で横にはみ出さない', async ({ page }) => {
    await page.goto('/enter');
    const overflowOnTeamStep = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowOnTeamStep).toBe(false);

    await page.getByRole('button', { name: new RegExp(TEAM) }).click();
    const overflowOnNameStep = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowOnNameStep).toBe(false);
  });
});
