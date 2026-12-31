// 試し用の大会（開催日 2000-01-01）を入れる。もう一度打つと、その大会だけ最初の状態に戻る。
// **書き込む先のデータベースを触る。** 本物の大会の行には手を出さない。
//
// 使い方:
//   node --env-file=.env.local scripts/mock-competition.mjs [--yes]
//
// 仕様: docs/specs/2026-12-31-mock-competition.md / 説明: docs/import.md
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { createAdminClientFromEnv } from './lib/import-competition-db.mjs';
import { MOCK_HELD_ON, buildMockPlan, resetMockCompetition } from './lib/mock-competition.mjs';

const skipConfirm = process.argv.includes('--yes');

let client;
try {
  client = createAdminClientFromEnv(process.env);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
const { url, db } = client;
// URL を間違えると本番を触る。まず見せる
console.log(`つなぐ先: ${url}\n`);

const grid = JSON.parse(
  readFileSync(new URL('../tests/fixtures/fifth-draw-sheet.json', import.meta.url), 'utf8')
);
const { problems, plan } = buildMockPlan(grid);
if (!plan) {
  console.error(`試し用の大会を組み立てられませんでした:\n${problems.join('\n')}`);
  process.exit(1);
}

console.log(
  `試し用の大会（開催日 ${MOCK_HELD_ON}）を最初の状態にします。\n` +
    'すでにある場合、試し用の大会で入れた点は消えます。本物の大会は変わりません。'
);
if (!skipConfirm) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // 入力が閉じられた（Ctrl+D・パイプの終わり）ときは「やめる」とみなす
  const answer = await Promise.race([
    rl.question(`\n${url} に書き込みます。よければ y を押して Enter: `),
    once(rl, 'close').then(() => ''),
  ]);
  rl.close();
  if (answer.trim().toLowerCase() !== 'y') {
    console.log('やめました。何も書き込んでいません。');
    process.exit(0);
  }
}

try {
  const result = await resetMockCompetition(db, plan);
  console.log(`\n${result.replaced ? '最初の状態に戻しました' : '入れました'}:`);
  for (const [label, count] of Object.entries(result.counts)) console.log(`  ${label}: ${count}`);
  console.log(`  終了にした前哨戦: ${result.finishedMatches}`);
  console.log('\n画面は /mock/courts から開きます。');
} catch (error) {
  console.error(`\n${error instanceof Error ? error.message : String(error)}`);
  console.error('途中で失敗したときは、もう一度打てばやり直せます。');
  process.exit(1);
}
