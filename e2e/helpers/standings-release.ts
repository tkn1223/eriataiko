import { createClient } from '@supabase/supabase-js';
import { loadTestEnv } from '../../tests/load-env.mjs';
import type { Database } from '@/types/database';

/**
 * 「順位」の公開の状態を、画面テストの間だけ切り替える。
 *
 * 手元の DB は作り直さない限り公開前（列の既定）で、CI は seed.sql のとおり公開中。
 * どちらでも同じ結果になるように、順位表を見るテストは自分で切り替えて、**終わったら元に戻す。**
 */
const env = loadTestEnv();
const admin = createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

/** 切り替える前の状態を返す（戻すときに、そのまま渡す）。 */
export async function setStandingsReleased(released: boolean): Promise<boolean> {
  const before = await admin
    .from('competitions')
    .select('standings_released')
    .eq('is_current', true)
    .single();
  if (before.error) throw new Error(before.error.message);

  const { error } = await admin
    .from('competitions')
    .update({ standings_released: released })
    .eq('is_current', true);
  if (error) throw new Error(error.message);
  return before.data.standings_released;
}
