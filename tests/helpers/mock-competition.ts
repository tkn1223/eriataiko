import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import {
  MOCK_HELD_ON,
  MOCK_PLAYER_NUMBERS,
  buildMockPlan,
  resetMockCompetition,
} from '../../scripts/lib/mock-competition.mjs';
import { loadTestEnv } from '../load-env.mjs';

/** 手元のデータベースに試し用の大会を入れる・片付ける（vitest と e2e の両方が使う）。 */
const env = loadTestEnv();
export const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

export async function resetLocalMockCompetition() {
  const grid = JSON.parse(readFileSync('tests/fixtures/fifth-draw-sheet.json', 'utf8'));
  return resetMockCompetition(admin, buildMockPlan(grid).plan!);
}

export async function deleteLocalMockCompetition() {
  await admin.from('competitions').delete().eq('held_on', MOCK_HELD_ON).eq('is_current', false);
  await admin.from('players').delete().in('player_number', MOCK_PLAYER_NUMBERS);
  await admin.from('halls').delete().eq('name', '試し用の架空体育館');
}
