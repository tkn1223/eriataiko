import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { loadTestEnv } from '../tests/load-env.mjs';
import type { Database } from '@/types/database';
import { enterAsViewer } from './helpers/enter';

/**
 * 参加者一覧（/participants）。本物のデータにつながっていることと、スマホ幅の見え方を確かめる。
 * 長い名前の人を seed の大会に足して、終わったら消す。
 * 仕様: docs/specs/2026-12-30-staged-publish.md（PR 1）
 */
const env = loadTestEnv();
const admin = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

const COMPETITION_ID = 'c0000000-0000-4000-8000-000000000001';
const TEAM_AINAN_ID = '40000000-0000-4000-8000-000000000001';
const DIVISION_1_ID = 'd0000000-0000-4000-8000-000000000001';
const LONG_PEOPLE = [
  { number: 899915, name: 'じゅげむじゅげむごこうのすりきれかいじゃりすいぎょ' },
  { number: 899916, name: 'Abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz' },
  { number: 899917, name: 'ハルキ' },
];

const LONG_LEVEL_COMMENT = `週 1 回\nhttps://example.com/${'abcdefghij'.repeat(12)}\n${'長い文。'.repeat(40)}`;

async function deleteLongPeople() {
  const { error } = await admin
    .from('players')
    .delete()
    .in(
      'player_number',
      LONG_PEOPLE.map((person) => person.number)
    );
  if (error) throw new Error(error.message);
}

test.beforeAll(async () => {
  await deleteLongPeople();
  const players = await admin
    .from('players')
    .insert(LONG_PEOPLE.map((p) => ({ player_number: p.number, name: p.name })))
    .select('id');
  if (players.error) throw new Error(players.error.message);
  const { error } = await admin.from('participants').insert(
    players.data.map((player, index) => ({
      // 自己紹介は 1 人目だけに付ける（長い文・区切りの無い英字・タグ・改行を混ぜる）
      level_comment: index === 0 ? LONG_LEVEL_COMMENT : null,
      enthusiasm: index === 0 ? '<b>全力</b>で楽しみます 🏸' : null,
      competition_id: COMPETITION_ID,
      player_id: player.id,
      team_id: TEAM_AINAN_ID,
      division_id: DIVISION_1_ID,
    }))
  );
  if (error) throw new Error(error.message);
});

test.afterAll(deleteLongPeople);

test.beforeEach(async ({ page }) => {
  await enterAsViewer(page);
});

/** 画面全体と、文字の入る要素が、横にはみ出したり切れたりしていないことを数値で測る。 */
async function expectNoHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const scroller = document.querySelector('.k-page') ?? document.documentElement;
    const bad = [...document.querySelectorAll('main *, nav a, [data-testid="participants-link"]')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0) return false;
        // 軍の見出しの帯は、画面の端まで届くようにわざと親より広げてある。その親は「中身が広い」で
        // 数えない（帯そのものと、中の名前・カードは 1 つずつここで測っている）
        const holdsFullWidthBand =
          element.querySelector('[data-testid="participant-group-heading"]') !== null;
        const clipped =
          !holdsFullWidthBand &&
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth + 1;
        return rect.right > width + 0.5 || rect.left < -0.5 || clipped;
      })
      .map((element) => element.outerHTML.slice(0, 120));
    return {
      pageOverflow: document.documentElement.scrollWidth - width,
      scrollerOverflow: scroller.scrollWidth - scroller.clientWidth,
      bad,
    };
  });
  expect(result).toEqual({ pageOverflow: 0, scrollerOverflow: 0, bad: [] });
}

test('対戦表の一番上から参加者一覧を開け、「‹ 対戦表」で戻れる', async ({ page }) => {
  await page.goto('/bracket');
  await page.getByRole('link', { name: /参加者一覧 \d+名/ }).click();

  await expect(page).toHaveURL(/\/participants$/);
  await expect(page.getByRole('heading', { level: 2, name: '愛知南' })).toBeVisible();
  await expect(page.getByText(/参加者一覧 · \d+名/)).toBeVisible();
  await expect(page.getByText('本部（入力だけ）')).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'メインメニュー' });
  await expect(nav.getByRole('link')).toHaveCount(4);
  await expect(nav.getByRole('link', { name: '対戦表' })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('main').getByRole('link', { name: '対戦表' }).click();
  await expect(page).toHaveURL(/\/bracket$/);
});

test('当日の入場を公開したあとも、参加者一覧は入場なしで見られる', async ({ page }) => {
  await page.context().clearCookies();
  await page.goto('/participants');

  await expect(page).toHaveURL(/\/participants$/);
  await expect(page.getByRole('heading', { level: 2, name: '愛知南' })).toBeVisible();
});

test('「はるき」と打つと「ハルキ」が出て、［すべて表示］で全員に戻る', async ({ page }) => {
  await page.goto('/participants');
  const people = page.getByTestId('participant');
  const all = await people.count();

  await page.getByRole('searchbox', { name: '選手名で探す' }).fill('はるき');
  await expect(page.locator('mark')).toHaveText(['ハルキ']);
  await expect(page.getByRole('status')).toContainText('1名 見つかりました');

  await page.getByRole('button', { name: 'すべて表示' }).click();
  await expect(people).toHaveCount(all);
});

test('名前を押すと「レベル感」と「意気込み」が開き、もう一度押すと閉じる', async ({ page }) => {
  await page.goto('/participants');
  const row = page.getByRole('button', { name: LONG_PEOPLE[0].name });
  const enthusiasm = page.getByText('<b>全力</b>で楽しみます 🏸');

  await expect(enthusiasm).toBeHidden();
  await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
  await expect(enthusiasm).toBeVisible();
  // 欄の中の改行は、画面でも改行になる
  await expect(page.getByText('週 1 回')).toHaveCSS('white-space', 'pre-line');

  await row.click();
  await expect(enthusiasm).toBeHidden();
  await expect(page.getByRole('button', { name: LONG_PEOPLE[2].name })).toHaveCount(0);
});

for (const width of [375, 390]) {
  test(`幅 ${width}px で、長い名前があっても横にはみ出さず文字も切れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });

    await page.goto('/participants');
    await expect(page.getByText(LONG_PEOPLE[1].name)).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // 長い自己紹介を開いても、はみ出さない
    await page.getByRole('button', { name: LONG_PEOPLE[0].name }).click();
    await expectNoHorizontalOverflow(page);

    // 1 人 1 行で、省略せず折り返している
    const heights = await page.getByTestId('participant').evaluateAll((items) =>
      items.map((item) => ({
        height: item.getBoundingClientRect().height,
        ellipsis: getComputedStyle(item).textOverflow,
      }))
    );
    expect(Math.max(...heights.map((h) => h.height))).toBeGreaterThan(50);
    expect(heights.every((h) => h.ellipsis !== 'ellipsis')).toBe(true);

    // 押すものは 44px 以上、検索欄の文字は 16px
    for (const target of await page.locator('main button, main a, main input').all()) {
      expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('searchbox')).toHaveCSS('font-size', '16px');
    await page.getByRole('button', { name: '愛知中央' }).click();
    await expectNoHorizontalOverflow(page);

    await page.goto('/bracket');
    const link = page.getByRole('link', { name: /参加者一覧 \d+名/ });
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expectNoHorizontalOverflow(page);
  });
}

test('名前は 20px・太字で出る（遠目でも読める大きさ。極太は太すぎた）', async ({ page }) => {
  await page.goto('/participants');
  // 自己紹介が無い人（行そのものが名前）と、ある人（押せるボタンが名前）の両方
  const plain = page.getByTestId('participant').filter({ hasText: LONG_PEOPLE[1].name });
  const withIntroduction = page.getByRole('button', { name: LONG_PEOPLE[0].name });
  for (const name of [plain, withIntroduction]) {
    await expect(name).toHaveCSS('font-size', '20px');
    await expect(name).toHaveCSS('font-weight', '700');
  }
});

test('下にスクロールしても、軍（チーム）の見出しは上の帯のすぐ下に残る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/participants');

  // いちばん人の多い軍の枠を使う（見出しが動ける余地がいちばん大きい）
  const groups = page.getByTestId('participant-group');
  const heights = await groups.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().height)
  );
  const tallest = groups.nth(heights.indexOf(Math.max(...heights)));
  const heading = tallest.getByTestId('participant-group-heading');

  const headerBottom = await page
    .locator('header.app-bar')
    .evaluate((header) => header.getBoundingClientRect().bottom);
  // 枠の頭を帯の下へ 100px もぐらせる。見出しが残らなければ、一緒に帯の裏へ隠れる
  await tallest.evaluate((group, bottom) => {
    const scroller = document.querySelector('.k-page')!;
    scroller.scrollTop += group.getBoundingClientRect().top - bottom + 100;
  }, headerBottom);

  const headingBox = (await heading.boundingBox())!;
  expect(Math.abs(headingBox.y - headerBottom)).toBeLessThan(1);
});
