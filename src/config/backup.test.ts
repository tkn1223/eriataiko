import { expect, test } from 'vitest';
import { BACKUP_TABLES } from '@/config/backup';

// 表を足したのに書き出しに足し忘れても、当日データが消えるまで誰も気づけないため
test('試合にぶら下がる表（出場者・審判・得点）が、当日バックアップに全部入っている', () => {
  const tables = BACKUP_TABLES.map(({ table }) => table);
  expect(tables).toEqual(
    expect.arrayContaining(['matches', 'match_players', 'match_referees', 'game_scores'])
  );
});
