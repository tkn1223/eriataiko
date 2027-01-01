import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { PAGE_META } from '@/config/page-meta';

/** 画面を持たず、別の画面へ飛ばすだけのページ。タブ名を付けても誰も見ない。 */
const REDIRECT_ONLY = ['src/app/(app)/page.tsx', 'src/app/mock/page.tsx'];

function findPageFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return findPageFiles(path);
    return entry.name === 'page.tsx' ? [path] : [];
  });
}

// 2026-12-30: どの画面も同じタブ名・同じ説明文（対戦表の説明）で、参加者一覧を共有すると説明がずれていた
test('どの画面も、自分の名前と説明文を持っている（画面を足したときの付け忘れを防ぐ）', () => {
  const pages = findPageFiles('src/app').filter((path) => !REDIRECT_ONLY.includes(path));
  expect(pages.length).toBeGreaterThan(0);
  for (const path of pages) {
    expect(readFileSync(path, 'utf8'), path).toMatch(/export const metadata = pageMetadata\(/);
  }
});

test('画面ごとの名前と説明文は、ほかの画面と重ならない', () => {
  const entries = Object.values(PAGE_META);
  expect(new Set(entries.map((meta) => meta.title)).size).toBe(entries.length);
  expect(new Set(entries.map((meta) => meta.description)).size).toBe(entries.length);
});
