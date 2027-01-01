import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * mock と本番の画面が混ざっていないかを見張る。
 * 混ざると「mock だけ直したつもりで、公開中の画面も変わる」が起きる。
 * 決まり: AGENTS.md の「どこを直すか」 / 説明: src/mock/README.md
 */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function importsOf(path: string): string[] {
  return [...readFileSync(path, 'utf8').matchAll(/(?:from|import|mock)\s*\(?\s*['"]([^'"]+)['"]/g)]
    .map((match) => match[1])
    .filter((name) => name.startsWith('@/') || name.startsWith('.'));
}

const isMockFile = (path: string) =>
  path.startsWith('src/mock/') || path.startsWith('src/app/mock/');
const allFiles = sourceFiles('src');
const mockFiles = allFiles.filter(isMockFile);
const productionFiles = allFiles.filter((path) => !isMockFile(path));

/** 公開の設定へ戻るリンクだけは、管理の画面のものをそのまま使う（mock に管理の画面は無い）。 */
const ALLOWED_PRODUCTION_UI = ['@/ui/admin/admin-login'];

/** mock に写してある「画面に出す中身の組み立て」。mock は写した側を使う。 */
const copiedUsecases = new Set(
  readdirSync('src/mock/usecases')
    .filter((name) => !name.includes('.test.'))
    .map((name) => `@/usecases/${name.replace(/\.ts$/, '')}`)
);

describe('mock と本番の境目', () => {
  test('mock は、本番の画面の部品（src/ui）を使わない', () => {
    const offenders = mockFiles.flatMap((path) =>
      importsOf(path)
        .filter((name) => name.startsWith('@/ui/') && !ALLOWED_PRODUCTION_UI.includes(name))
        .map((name) => `${path} → ${name}`)
    );
    expect(offenders).toEqual([]);
  });

  test('mock は、写してある組み立て（src/mock/usecases）の本番側を使わない', () => {
    const offenders = mockFiles.flatMap((path) =>
      importsOf(path)
        .filter((name) => copiedUsecases.has(name))
        .map((name) => `${path} → ${name}`)
    );
    expect(offenders).toEqual([]);
  });

  test('本番は、mock のものを使わない', () => {
    const offenders = productionFiles.flatMap((path) =>
      importsOf(path)
        .filter((name) => name.startsWith('@/mock/'))
        .map((name) => `${path} → ${name}`)
    );
    expect(productionFiles.length).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  test('mock の部品は、データベースを直接触らない（その場で映すための接続だけは使う）', () => {
    const offenders = sourceFiles('src/mock/ui').filter((path) =>
      importsOf(path).some((name) => name.startsWith('@/db/') && name !== '@/db/client')
    );
    expect(offenders).toEqual([]);
  });
});
