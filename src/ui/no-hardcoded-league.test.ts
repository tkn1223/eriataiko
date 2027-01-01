import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * 段の名前は大会ごとに違う（第 5 回は「前哨戦」「団体戦」）。画面の文字に「予選リーグ」を
 * 決め打ちすると、ありもしない段の名前が出る。
 * 仕様: docs/specs/2026-12-30-fifth-rules.md
 */

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.|test-support/.test(entry.name) ? [path] : [];
  });
}

/** コメントは画面に出ないので除く。 */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

describe('画面の文字', () => {
  test('src/ の画面に「予選リーグ」の決め打ちが残っていない', () => {
    const offenders = ['src/ui', 'src/mock', 'src/app']
      .flatMap(sourceFiles)
      .filter((path) => /予選(リーグ|の)/.test(withoutComments(readFileSync(path, 'utf8'))));
    expect(offenders).toEqual([]);
  });
});
