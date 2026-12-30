import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/db/admin';
import { releaseChangeError, type ReleaseTarget } from '@/domain/release';
import {
  ApiError,
  logWrite,
  parseBody,
  requireAdmin,
  toErrorResponse,
} from '@/server/route-helpers';

const releaseSchema = z.object({
  target: z.enum(['participants', 'draw', 'entry', 'standings']),
  released: z.boolean(),
});

/** 切り替えごとに、書き換える列。 */
function updateOf(target: ReleaseTarget, released: boolean) {
  switch (target) {
    case 'participants':
      return { participants_released: released };
    case 'draw':
      return { draw_released: released };
    case 'entry':
      return { entry_released: released };
    case 'standings':
      return { standings_released: released };
  }
}

/** 表の側の決まり（check 制約）に引っかかったときの番号。 */
const CHECK_VIOLATION = '23514';

/** いまの大会の「公開する／公開前に戻す」。 */
export async function PUT(request: Request) {
  try {
    const admin = await requireAdmin();
    const { target, released } = await parseBody(request, releaseSchema);
    const supabase = getSupabaseAdminClient();

    const { data: competition, error: readError } = await supabase
      .from('competitions')
      .select('id, participants_released, draw_released, entry_released, standings_released')
      .eq('is_current', true)
      .limit(1)
      .maybeSingle();
    if (readError) throw readError;
    if (!competition) throw new ApiError(404, '大会の情報が見つかりません。');

    const reason = releaseChangeError(
      {
        participantsReleased: competition.participants_released,
        drawReleased: competition.draw_released,
        entryReleased: competition.entry_released,
        standingsReleased: competition.standings_released,
      },
      target,
      released
    );
    if (reason) throw new ApiError(409, reason);

    const { error } = await supabase
      .from('competitions')
      .update(updateOf(target, released))
      .eq('id', competition.id);
    // 読んでから書くまでの間に、別の端末がもう一方を切り替えたとき
    if (error?.code === CHECK_VIOLATION) {
      throw new ApiError(
        409,
        '「当日の入場」と「順位」は、「組み合わせ」を公開している間だけ公開できます。画面を開き直してください。'
      );
    }
    if (error) throw error;

    await logWrite(admin, released ? 'release.publish' : 'release.unpublish', {
      competitionId: competition.id,
      target,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
