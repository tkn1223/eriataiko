import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/**
 * うっかり Server Component から DB を触ると、公開ページに出してはいけない値を
 * 載せてしまうことがあるので、import そのものが無いことを機械で見張る。
 *
 * `src/ui/bracket/` と `src/ui/participants/` の部品は `@/db` を一切 import しない。
 * `page.tsx` は読み取りに `createSupabaseServerClient()`（`src/db/bracket.ts` の中）を使ってよいが、
 * `getSupabaseAdminClient()`（`@/db/admin`）は使わない
 * （AGENTS.md の「破ってはいけない 3 つ」の 2 番目。結果LIVE と同じ見張り方。src/ui/courts/no-db-import.test.ts）。
 */
const UI_COMPONENT_FILES = [
  'src/ui/bracket/bracket-page.tsx',
  'src/ui/bracket/league-matrix.tsx',
  'src/ui/bracket/standings-table.tsx',
  'src/ui/bracket/ko-bracket.tsx',
  'src/ui/bracket/card-detail-sheet.tsx',
  'src/ui/bracket/participants-link.tsx',
  'src/ui/participants/participants-page.tsx',
  'src/ui/participants/participants-subtitle.tsx',
  'src/ui/participants/back-to-bracket.tsx',
  'src/ui/participants/filter-participants.ts',
];

const PAGE_FILES = ['src/app/(app)/bracket/page.tsx', 'src/app/(app)/participants/page.tsx'];

function readSource(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('/bracket と /participants の画面', () => {
  test.each(UI_COMPONENT_FILES)('%s は @/db を import していない', (path) => {
    const source = readSource(path);
    expect(source).not.toMatch(/from\s+['"](@\/db|.*src\/db|\.{1,2}\/.*\/db)\//);
  });

  test.each(PAGE_FILES)('%s は @/db/admin を import していない', (path) => {
    const source = readSource(path);
    expect(source).not.toMatch(/from\s+['"]@\/db\/admin['"]/);
  });
});
