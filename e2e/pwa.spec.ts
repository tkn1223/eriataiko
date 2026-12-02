import { expect, test } from '@playwright/test';
import { enterAsPlayer, enterAsViewer } from './helpers/enter';

/**
 * ホーム画面に置く（PWA）まわりの画面確認。
 * 仕様: docs/specs/2026-12-02-pwa.md
 *
 * 「お知らせを受け取る」の中身の分岐は src/ui/me/push-opt-in.test.tsx（jsdom）で見ている。
 * ここでは本物のサーバーが配るものと、スマホ幅でのはみ出しだけを見る。
 */

test('/manifest.webmanifest が読め、名前・短い名前・全画面表示・192 と 512 のアイコンが入っている', async ({
  request,
}) => {
  const response = await request.get('/manifest.webmanifest');
  expect(response.ok()).toBe(true);
  const manifest = await response.json();

  expect(manifest.name).toBe('バドミントン大会 進行管理');
  expect(manifest.short_name).toBe('大会進行');
  expect(manifest.display).toBe('standalone');
  const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
});

test('アイコン画像 3 つ（192 / 512 / 180）が返る', async ({ request }) => {
  for (const path of ['/icon-192.png', '/icon-512.png', '/apple-icon.png']) {
    const response = await request.get(path);
    expect(response.ok(), path).toBe(true);
    expect(response.headers()['content-type'], path).toContain('image/png');
  }
});

test('サービスワーカーのファイルが返る', async ({ request }) => {
  const response = await request.get('/sw.js');
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('javascript');
});

test('選手のmyページの一番下の「お知らせ」が、390px 幅で横にはみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await enterAsPlayer(page, '愛知南', 'さとう');
  await page.goto('/me');

  const section = page.getByTestId('push-opt-in');
  await section.scrollIntoViewIfNeeded();
  await expect(section.getByRole('heading', { name: 'お知らせ' })).toBeVisible();

  // 見た目で判断せず、数値で測る
  const box = await section.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(390);
});

test('観戦者のmyページには「お知らせ」が出ない', async ({ page }) => {
  await enterAsViewer(page);
  await page.goto('/me');

  await expect(page.getByText('あなたのチームを選んでください')).toBeVisible();
  await expect(page.getByTestId('push-opt-in')).toHaveCount(0);
});
