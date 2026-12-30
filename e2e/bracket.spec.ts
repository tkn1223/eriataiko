import { expect, test, type Page } from '@playwright/test';
import { enterAsPlayer, enterAsViewer } from './helpers/enter';
import { setStandingsReleased } from './helpers/standings-release';
import {
  createBracketScenario,
  createFinishedFinalScenario,
  deleteBracketScenario,
  deleteFinishedFinalScenario,
  setHokuSeiDivision1Ending,
  EMPTY_SLOT_LABELS,
  FINAL_WINNER_TEAM_NAME,
  HOKU_SEI_PAIR_NAMES,
  KO_BOX_TEST_IDS,
  TEAM_NAMES,
} from './helpers/bracket-scenario';

/**
 * /bracket（対戦表）の画面確認。
 * *.test.tsx は jsdom で見た目の中身を、ここでは本物のデータにつながっていることと、
 * スマホ幅での実際の見え方を確かめる。
 *
 * データは `e2e/helpers/bracket-scenario.ts` が、seed の予選 6 対戦・決勝 4 対戦に試合を足して作る
 * （足したものは終わったら消す）。星取表のマスの結果は、そのファイルの冒頭の表のとおり。
 */

const { nan, chuo, hoku, sei } = TEAM_NAMES;
/** 順位表の行の `data-testid` は `standing-row-<チーム番号>`。seed のチーム番号は 愛知南=1 … 愛知西=4。 */
const STANDING_ROW = { nan: 1, chuo: 2, hoku: 3, sei: 4 } as const;

// 順位表と ○●△ を見るテストなので、順位は公開しておく（公開前の見え方は fifth-rules.spec.ts）
let standingsReleasedBefore = false;

test.beforeAll(async () => {
  standingsReleasedBefore = await setStandingsReleased(true);
  await createBracketScenario();
});

test.afterAll(async () => {
  await deleteBracketScenario();
  await setStandingsReleased(standingsReleasedBefore);
});

// 大会の画面は入場していないと入場画面へ送られる。中身を見たいので先に入っておく。
test.beforeEach(async ({ page }) => {
  await enterAsViewer(page);
});

/** 星取表のマス（行チームから見た対戦）。 */
function cell(page: Page, rowTeam: string, columnTeam: string) {
  return page.getByRole('button', { name: `${rowTeam} 対 ${columnTeam} の対戦` });
}

/** 対戦表を開いて、予選リーグの表にする（見本は準決勝が試合中なので、最初は決勝トーナメントが開く）。 */
async function openLeagueTable(page: Page) {
  await page.goto('/bracket');
  await page.getByRole('button', { name: '予選リーグ' }).click();
  await expect(page.getByRole('heading', { name: '予選リーグの表' })).toBeVisible();
}

async function openTournamentTab(page: Page) {
  await page.getByRole('button', { name: '決勝トーナメント' }).click();
}

async function standingRowTestIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid^="standing-row-"]')
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid') ?? ''));
}

test('「予選リーグ」「決勝トーナメント」の切り替えが出て、押すと中身が入れ替わる', async ({
  page,
}) => {
  await page.goto('/bracket');

  // 準決勝が始まっているので、最初に開くのは決勝トーナメント（始まっている段のうち、いちばん後ろ）
  await expect(page.getByRole('button', { name: '決勝トーナメント' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  // 順位表はどのタブでも、いちばん下に 1 つだけ出る
  await expect(page.getByText('順位表（暫定）')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: '予選リーグの表' })).toHaveCount(0);
  await expect(page.getByText('3位決定戦', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '予選リーグ' }).click();
  await expect(page.getByRole('heading', { name: '予選リーグの表' })).toBeVisible();
  await expect(page.getByText('順位表（暫定）')).toHaveCount(1);
});

test('予選リーグに本物のチーム名が出て、見本の名前は出ない。自分同士のマスは空', async ({
  page,
}) => {
  await openLeagueTable(page);

  await expect(cell(page, nan, chuo)).toBeVisible();
  await expect(cell(page, nan, nan)).toHaveCount(0);
  // 見本データにだけあった名前
  await expect(page.getByText('関東', { exact: true })).toHaveCount(0);
  await expect(page.getByText('関西', { exact: true })).toHaveCount(0);
});

test.describe('星取表のマス', () => {
  test('終わった対戦は、勝ちなら ○・負けなら ● と、行チームから見た勝ち試合数が出る', async ({
    page,
  }) => {
    await openLeagueTable(page);

    await expect(cell(page, hoku, sei)).toContainText('○');
    await expect(cell(page, hoku, sei)).toContainText('2-0');
    await expect(cell(page, sei, hoku)).toContainText('●');
    await expect(cell(page, sei, hoku)).toContainText('0-2');

    await expect(cell(page, sei, nan)).toContainText('○');
    await expect(cell(page, nan, sei)).toContainText('●');
    await expect(cell(page, nan, sei)).toContainText('0-2');
  });

  test('勝ち試合数が同じ終わった対戦は、△（引き分け）が出る', async ({ page }) => {
    await openLeagueTable(page);

    for (const [row, column] of [
      [nan, hoku],
      [hoku, nan],
    ]) {
      await expect(cell(page, row, column)).toContainText('△');
      await expect(cell(page, row, column)).toContainText('1-1');
      await expect(cell(page, row, column)).not.toContainText('○');
      await expect(cell(page, row, column)).not.toContainText('●');
    }
  });

  test('一部だけ終わった対戦は「試合中」と、終わった試合の勝ち数が出る', async ({ page }) => {
    await openLeagueTable(page);

    await expect(cell(page, chuo, sei)).toContainText('試合中');
    await expect(cell(page, chuo, sei)).toContainText('1-0');
  });

  test('試合が 1 つも始まっていない対戦は「未」が出て、数字は出ない', async ({ page }) => {
    await openLeagueTable(page);

    await expect(cell(page, chuo, hoku)).toContainText('未');
    await expect(cell(page, chuo, hoku)).not.toContainText(/\d-\d/);
  });

  test('星取表の下に凡例「○ 勝ち ● 負け △ 引き分け 未 未実施」と数字の説明が出る', async ({
    page,
  }) => {
    await openLeagueTable(page);

    await expect(page.getByText('○ 勝ち ● 負け △ 引き分け 未 未実施')).toBeVisible();
    await expect(page.getByText('数字は、対戦内の勝ち試合数です。')).toBeVisible();
  });

  test('上の帯の小見出しに「対戦表 ・ 予選リーグ <終了>/<全部> 対戦終了」が、本物の対戦の数どおりに出る。本文に大きな「対戦表」の見出しと「対戦中」の文字は無い', async ({
    page,
  }) => {
    await openLeagueTable(page);

    // seed の予選 6 対戦のうち、終わっているのは 愛知北-愛知西・愛知南-愛知北・愛知南-愛知西 の 3 つ
    await expect(page.getByText(/対戦表 ・ 予選リーグ 3\/6 対戦終了/)).toBeVisible();
    await expect(page.getByRole('heading', { name: '対戦表' })).toHaveCount(0);
    await expect(page.getByText(/対戦中/)).toHaveCount(0);
  });

  test('選手として入った人には「自分：チーム名」の札と、星取表の「自分」が出る。観戦者には出ない', async ({
    page,
  }) => {
    await openLeagueTable(page);
    await expect(page.getByText(/自分：/)).toHaveCount(0);
    await expect(page.getByRole('rowheader', { name: /自分/ })).toHaveCount(0);

    await enterAsPlayer(page, hoku, 'なかむら');
    await openLeagueTable(page);
    await expect(page.getByText(`自分：${hoku}`)).toBeVisible();
    await expect(page.getByRole('rowheader', { name: /自分/ })).toHaveCount(1);
    await expect(page.getByRole('rowheader', { name: new RegExp(`${hoku}.*自分`) })).toBeVisible();
  });
});

test.describe('順位表', () => {
  test('団体戦の勝ち → 試合の勝ち → 総得点 の順に並ぶ（愛知北・愛知西が 1 勝で並び、試合の勝ちの差で愛知北が上）', async ({
    page,
  }) => {
    await openLeagueTable(page);

    // 愛知西は総得点では愛知北より多いが、試合の勝ちが少ないので下
    const expected = [
      [STANDING_ROW.hoku, ['1', hoku, '1', '3', '73']],
      [STANDING_ROW.sei, ['2', sei, '1', '2', '74']],
      [STANDING_ROW.nan, ['3', nan, '0', '2', '66']],
      [STANDING_ROW.chuo, ['4', chuo, '0', '1', '32']],
    ] as const;
    expect(await standingRowTestIds(page)).toEqual(expected.map(([n]) => `standing-row-${n}`));
    for (const [teamNumber, cells] of expected) {
      await expect(page.getByTestId(`standing-row-${teamNumber}`).locator('td')).toHaveText([
        ...cells,
      ]);
    }
  });

  test('順位表の下に順位の決め方が出る', async ({ page }) => {
    await openLeagueTable(page);

    await expect(page.getByText('順位表（暫定）')).toBeVisible();
    await expect(
      page.getByText('順位は 予選リーグの勝ち → 試合の勝ち → 総得点 → 直接対決 の順で決定')
    ).toBeVisible();
  });

  test('選手として入った人のチームの行だけが強調される', async ({ page }) => {
    // 愛知北のなかむら（#9）
    await enterAsPlayer(page, hoku, 'なかむら');
    await openLeagueTable(page);

    await expect(page.getByTestId(`standing-row-${STANDING_ROW.hoku}`)).toHaveClass(/bg-self-row/);
    for (const other of [STANDING_ROW.nan, STANDING_ROW.chuo, STANDING_ROW.sei]) {
      await expect(page.getByTestId(`standing-row-${other}`)).not.toHaveClass(/bg-self-row/);
    }
  });

  test('観戦者ではどの行も強調されない', async ({ page }) => {
    await openLeagueTable(page);

    for (const teamNumber of Object.values(STANDING_ROW)) {
      await expect(page.getByTestId(`standing-row-${teamNumber}`)).not.toHaveClass(/bg-self-row/);
    }
  });
});

test.describe('棄権で終わった試合', () => {
  // 愛知北 - 愛知西 の 1 部は愛知北が 21-10 で点数では勝っているが、愛知北側が棄権した
  test.beforeEach(async () => {
    await setHokuSeiDivision1Ending('retired_side_a');
  });
  test.afterEach(async () => {
    await setHokuSeiDivision1Ending('normal');
  });

  test('相手（愛知西）の勝ちに数え、詳細に「（◯◯ 棄権）」が出る。ゲーム数は点数のまま', async ({
    page,
  }) => {
    await openLeagueTable(page);

    // 2 試合のうち 1 試合が愛知西の勝ちになるので、2-0 ではなく 1-1（引き分け）
    await cell(page, hoku, sei).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByTestId('card-result-score')).toHaveText('1-1');
    await expect(sheet.getByText('△ 引き分け')).toBeVisible();
    await expect(sheet.getByText(`（${HOKU_SEI_PAIR_NAMES.hoku.join('・')} 棄権）`)).toBeVisible();
    // 試合ごとのゲーム数は点数のまま（棄権でも変えない）
    await expect(sheet.getByTestId('games-a')).toHaveText(['1', '1']);
    await expect(sheet.getByTestId('games-b')).toHaveText(['0', '0']);
  });
});

test.describe('対戦の詳細', () => {
  test('マスを押すと詳細が下から出て、部・両ペアの名前・ゲーム数が並ぶ。「閉じる」で閉じる', async ({
    page,
  }) => {
    await openLeagueTable(page);

    await cell(page, hoku, sei).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: '予選リーグ・対戦詳細' })).toBeVisible();
    await expect(sheet.getByTestId('card-result-score')).toHaveText('2-0');
    await expect(sheet.getByText(`○ ${hoku}の勝利`)).toBeVisible();
    await expect(sheet.getByText('1部')).toBeVisible();
    await expect(sheet.getByText('2部')).toBeVisible();
    // 名前は同じ 4 人が 2 試合に出ているので 2 行ずつ
    await expect(sheet.getByText(HOKU_SEI_PAIR_NAMES.hoku.join('・'))).toHaveCount(2);
    await expect(sheet.getByText(HOKU_SEI_PAIR_NAMES.sei.join('・'))).toHaveCount(2);
    await expect(sheet.getByTestId('games-a')).toHaveText(['1', '1']);
    await expect(sheet.getByTestId('games-b')).toHaveText(['0', '0']);

    await page.getByRole('button', { name: /閉じる/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('「予選リーグの表に戻る」でも閉じる', async ({ page }) => {
    await openLeagueTable(page);
    await cell(page, hoku, sei).click();

    await page.getByRole('button', { name: '予選リーグの表に戻る' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('試合が 1 つも始まっていない対戦の詳細を開いても、見出しにスコアは出ない', async ({
    page,
  }) => {
    await openLeagueTable(page);

    await cell(page, chuo, hoku).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet.getByTestId('card-result-score')).toHaveText('vs');
    await expect(sheet.getByText('まだの対戦')).toBeVisible();
    await expect(sheet.getByText('0-0')).toHaveCount(0);
  });
});

test.describe('決勝トーナメント', () => {
  test('本物の決勝の対戦が出る。チームが入っている枠はチーム名、空の枠は空枠の名前', async ({
    page,
  }) => {
    await page.goto('/bracket');
    await openTournamentTab(page);

    await expect(page.getByRole('heading', { name: '決勝', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: '3位決定戦' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '準決勝' })).toHaveCount(0);
    await expect(page.getByTestId(KO_BOX_TEST_IDS.semifinal1).getByText('準決勝①')).toBeVisible();

    // チームが入っている準決勝2: 空枠の名前（予選2位など）が表に残っていても、チーム名のほうが出る
    const semifinal2 = page.getByTestId(KO_BOX_TEST_IDS.semifinal2);
    await expect(semifinal2.getByText(nan)).toBeVisible();
    await expect(semifinal2.getByText(hoku)).toBeVisible();
    await expect(semifinal2.getByText('予選2位')).toHaveCount(0);
    await expect(semifinal2.getByTestId('ko-team-dot')).toHaveCount(2);

    // 空の枠は表に入っている名前がそのまま出る
    for (const label of EMPTY_SLOT_LABELS) {
      await expect(page.getByText(label)).toBeVisible();
    }
    // 見本データにだけあった書き方（空白が入る）は出ない
    await expect(page.getByText('予選 1位')).toHaveCount(0);
  });

  test('対戦の状態と数字が、中の試合どおりに出る（試合中は「試合中」の札と 1-0、まだの対戦は数字なし）', async ({
    page,
  }) => {
    await page.goto('/bracket');
    await openTournamentTab(page);

    const live = page.getByTestId(KO_BOX_TEST_IDS.semifinal2);
    await expect(live).toHaveAttribute('data-status', 'live');
    await expect(live.getByText('試合中')).toBeVisible();
    await expect(live.getByTestId('ko-score-a')).toHaveText('1');
    await expect(live.getByTestId('ko-score-b')).toHaveText('0');

    const waiting = page.getByTestId(KO_BOX_TEST_IDS.thirdPlace);
    await expect(waiting).toHaveAttribute('data-status', 'waiting');
    await expect(waiting.getByTestId('ko-score-a')).toHaveCount(0);
  });

  test('予選リーグの試合が残っている間は「組み合わせは予選リーグ終了後に確定します」が出る', async ({
    page,
  }) => {
    await page.goto('/bracket');
    await openTournamentTab(page);

    await expect(page.getByText('組み合わせは予選リーグ終了後に確定します')).toBeVisible();
  });

  test('決勝が終わっていなければ「🏆 優勝」は出ない', async ({ page }) => {
    await page.goto('/bracket');
    await openTournamentTab(page);

    await expect(page.getByText(/🏆 優勝/)).toHaveCount(0);
    await expect(page.getByText('まだ決まっていません')).toHaveCount(0);
    await expect(page.getByTestId('ko-champion-box')).toHaveText('優勝 未確定');
    // 優勝の札は決勝の箱の中の、いちばん上
    const finalBox = page.getByTestId(KO_BOX_TEST_IDS.final);
    await expect(finalBox.getByTestId('ko-champion-box')).toBeVisible();
    await expect(finalBox.getByText('VS')).toBeVisible();
  });

  test('準決勝の状態の言葉は 試合中 / 試合前 / 終了 で、「まだ」は出ない', async ({ page }) => {
    await page.goto('/bracket');
    await openTournamentTab(page);

    await expect(page.getByTestId(KO_BOX_TEST_IDS.semifinal2).getByText('試合中')).toBeVisible();
    await expect(page.getByTestId(KO_BOX_TEST_IDS.semifinal1).getByText('試合前')).toBeVisible();
    await expect(page.getByText('まだ', { exact: true })).toHaveCount(0);
  });
});

// 決勝の対戦が終わっているときの確認。ここだけ終わった決勝を作り、test ごとに消す。
test.describe('終わった決勝の対戦があるとき', () => {
  test.afterEach(async () => {
    await deleteFinishedFinalScenario();
  });

  test('決勝の対戦が終わっていても、予選の順位表の数字も並びも変わらない（#62）', async ({
    page,
  }) => {
    await openLeagueTable(page);
    const standingsBefore = await page.getByTestId('standings-scroll').innerText();
    const orderBefore = await standingRowTestIds(page);

    await createFinishedFinalScenario();
    await page.reload();

    // 決勝は本当に終わっていて、画面にも出ている（出ていなければ、この確認は何も確かめていない）
    await openTournamentTab(page);
    await expect(page.getByTestId(KO_BOX_TEST_IDS.final)).toHaveAttribute('data-status', 'done');
    await page.getByRole('button', { name: '予選リーグ' }).click();

    expect(await page.getByTestId('standings-scroll').innerText()).toBe(standingsBefore);
    expect(await standingRowTestIds(page)).toEqual(orderBefore);
    // 星取表のマスにも決勝の対戦は入らない（予選の 6 対戦 = 12 マスのまま）
    await expect(page.getByRole('button', { name: /の対戦$/ })).toHaveCount(12);
  });

  test('決勝の対戦が終わって勝ちが決まると、決勝の箱の札に「🏆 優勝 ◯◯」が出る（黒い帯は無い）', async ({
    page,
  }) => {
    await createFinishedFinalScenario();
    await page.goto('/bracket');
    await openTournamentTab(page);

    const finalBox = page.getByTestId(KO_BOX_TEST_IDS.final);
    await expect(finalBox.getByTestId('ko-champion-box')).toHaveText(
      `🏆 優勝 ${FINAL_WINNER_TEAM_NAME}`
    );
    await expect(page.getByText(`🏆 優勝：${FINAL_WINNER_TEAM_NAME}`)).toHaveCount(0);
    await expect(finalBox).toHaveAttribute('data-status', 'done');
    await expect(finalBox.getByTestId('ko-score-a')).toHaveText('1');
    await expect(finalBox.getByTestId('ko-score-b')).toHaveText('0');
  });
});

// 手元に多いのは 390px（iPhone 12 以降）だが、375px（iPhone SE / 8）もまだ使われている
for (const width of [375, 390]) {
  test(`${width}px 幅で、予選リーグ側も決勝トーナメント側もページ全体が横にはみ出さない`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLeagueTable(page);

    const measure = () =>
      page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));

    const league = await measure();
    expect(league.innerWidth).toBe(width);
    expect(league.scrollWidth).toBe(width);

    await openTournamentTab(page);
    const tournament = await measure();
    expect(tournament.scrollWidth).toBe(width);
  });

  test(`${width}px 幅で、予選リーグのページ・星取表・順位表は横にはみ出さず、4 チーム目の列も画面の中`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLeagueTable(page);

    for (const testId of ['league-matrix-scroll', 'standings-scroll']) {
      const { scrollWidth, clientWidth } = await page
        .getByTestId(testId)
        .evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
      const box = (await page.getByTestId(testId).boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }

    // 4 チーム目（右端の列）のマスの右端が画面の中に入っている
    const lastColumnCell = (await cell(page, nan, sei).boundingBox())!;
    expect(lastColumnCell.x + lastColumnCell.width).toBeLessThanOrEqual(width);
    // 4 チーム目の列の見出しも画面の中
    const lastHeader = (await page
      .getByRole('columnheader', { name: new RegExp(sei) })
      .boundingBox())!;
    expect(lastHeader.x + lastHeader.width).toBeLessThanOrEqual(width);
  });

  test(`${width}px 幅で、星取表の凡例が枠からはみ出さない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLeagueTable(page);

    for (const text of ['○ 勝ち ● 負け △ 引き分け 未 未実施', '数字は、対戦内の勝ち試合数です。']) {
      const note = page.getByText(text);
      await expect(note).toBeVisible();
      const box = (await note.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const { scrollWidth, clientWidth } = await note.evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    }
  });

  test(`${width}px 幅で、予選リーグの表の上の段のチーム名（色の印＋名前）は、下のマスの真ん中にそろう`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLeagueTable(page);

    for (const [rowTeam, columnTeam] of [
      [sei, nan],
      [nan, chuo],
      [nan, hoku],
      [nan, sei],
    ]) {
      const header = page.getByRole('columnheader', { name: new RegExp(columnTeam) });
      // 見出しの箱ではなく、色の印と名前の字そのものの左右を測る。箱は列の幅いっぱいなので、
      // 左寄せでも箱の真ん中はマスの真ん中と同じになってしまう（最初はそれで素通りした）
      const label = await header.evaluate((th) => {
        const rects: DOMRect[] = [];
        const mark = th.querySelector('[aria-hidden="true"]');
        if (mark) rects.push(mark.getBoundingClientRect());
        const walker = document.createTreeWalker(th, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          rects.push(...Array.from(range.getClientRects()).filter((rect) => rect.width > 0));
        }
        const left = Math.min(...rects.map((rect) => rect.left));
        const right = Math.max(...rects.map((rect) => rect.right));
        return { center: (left + right) / 2 };
      });
      const below = (await cell(page, rowTeam, columnTeam).boundingBox())!;
      expect(Math.abs(label.center - (below.x + below.width / 2))).toBeLessThanOrEqual(2);
    }
  });

  test(`${width}px 幅で、決勝トーナメントは横に動かさず、決勝・準決勝 2 つ・3位決定戦が画面の幅の中に収まる`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/bracket');
    await openTournamentTab(page);

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth).toBeLessThanOrEqual(width);

    const testIds = [
      KO_BOX_TEST_IDS.semifinal1,
      KO_BOX_TEST_IDS.semifinal2,
      KO_BOX_TEST_IDS.final,
      KO_BOX_TEST_IDS.thirdPlace,
    ];
    for (const testId of testIds) {
      const box = (await page.getByTestId(testId).boundingBox())!;
      expect(box.x, testId).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, testId).toBeLessThanOrEqual(width);
      // 箱の中の文字も、箱からはみ出さない
      const overflow = await page
        .getByTestId(testId)
        .evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(overflow, testId).toBe(false);
    }
  });

  test(`${width}px 幅で、決勝・3位決定戦の点数「A-B」は 1 行に収まり、横にはみ出さない`, async ({
    page,
  }) => {
    await createFinishedFinalScenario();
    try {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/bracket');
      await openTournamentTab(page);

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );
      const finalBox = page.getByTestId(KO_BOX_TEST_IDS.final);
      const score = finalBox.getByTestId('ko-score-a').locator('..');
      await expect(score).toHaveText('1-0');
      const box = (await score.boundingBox())!;
      // 1 行なら、高さは字の高さ（28px の字で 40px 未満）。折り返すと 2 行ぶんになる
      expect(box.height).toBeLessThan(40);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      const overflow = await finalBox.evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(overflow).toBe(false);
    } finally {
      await deleteFinishedFinalScenario();
    }
  });

  // マイページで実際に文字が消えたことがあるので、幅と高さを実測して見張る
  test(`${width}px 幅で、詳細シートの文字が途中で切れない`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openLeagueTable(page);
    await cell(page, hoku, sei).click();

    const clipped = await page
      .locator('[role="dialog"] p, [role="dialog"] h2, [role="dialog"] span')
      .evaluateAll((lines) =>
        lines
          .filter(
            (line) => line.scrollWidth > line.clientWidth || line.scrollHeight > line.clientHeight
          )
          .map((line) => line.textContent)
      );
    expect(clipped).toEqual([]);
  });
}

test('切り替え・マス・閉じるは、どれも高さ 44px 以上でタップできる', async ({ page }) => {
  await openLeagueTable(page);

  for (const name of ['予選リーグ', '決勝トーナメント']) {
    const tabBox = (await page.getByRole('button', { name }).boundingBox())!;
    expect(tabBox.height).toBeGreaterThanOrEqual(44);
  }

  const cellBox = (await cell(page, hoku, sei).boundingBox())!;
  expect(cellBox.height).toBeGreaterThanOrEqual(44);

  await cell(page, hoku, sei).click();
  const closeBox = (await page.getByRole('button', { name: /閉じる/ }).boundingBox())!;
  expect(closeBox.height).toBeGreaterThanOrEqual(44);

  const backBox = (await page.getByRole('button', { name: '予選リーグの表に戻る' }).boundingBox())!;
  expect(backBox.height).toBeGreaterThanOrEqual(44);
});

test('詳細を開いている間、暗い部分を指でなぞっても背後のページは動かない', async ({
  page,
  context,
}) => {
  await openLeagueTable(page);
  // 縦スクロールするのは window ではなく Konsta の Page（.k-page）
  const scroller = page.locator('.k-page');

  await cell(page, hoku, sei).click();

  // マウスのホイールではなく、実機と同じ指のなぞりで確かめる
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', {
    x: 190,
    y: 300,
    xDistance: 0,
    yDistance: -300,
    gestureSourceType: 'touch',
    preventFling: true,
  });

  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(0);
});

test('詳細は、暗い部分を指でタップしても閉じる', async ({ page }) => {
  await openLeagueTable(page);
  await cell(page, hoku, sei).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  // 暗い部分はなぞっても動かない設定（touch-none）にしてあるので、タップは効くことを実機同様に確かめる
  await page.touchscreen.tap(190, 200);

  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('/standings を開くと「ページがありません」になる', async ({ page }) => {
  const response = await page.goto('/standings');

  expect(response?.status()).toBe(404);
  await expect(page.getByText('ページがありません')).toBeVisible();
});
