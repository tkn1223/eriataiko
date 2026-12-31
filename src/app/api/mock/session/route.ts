import { NextResponse } from 'next/server';
import { z } from 'zod';
import { MOCK_HELD_ON } from '@/config/mock';
import { getSupabaseAdminClient } from '@/db/admin';
import { ApiError, logWrite, parseBody, toErrorResponse } from '@/server/route-helpers';
import { createSession } from '@/server/session';

const enterSchema = z.object({
  as: z.enum(['player', 'viewer']).default('player'),
  playerId: z.uuid({ message: '名前を選んでください' }).optional(),
});

/**
 * 試し用の画面（mock/）の入場。**受け付けるのは試し用の大会の参加者だけ。**
 *
 * 公開の設定は見ない（URL を知っていれば誰でも、が決定事項）。本物の大会の人をここから
 * 名乗れないことは、開催日と「いまの大会でない」ことの両方で確かめて守る。
 *
 * 仕様: docs/specs/2026-12-31-mock-competition.md
 */
export async function POST(request: Request) {
  try {
    const { as, playerId } = await parseBody(request, enterSchema);

    if (as === 'viewer') {
      const session = { role: 'viewer' as const };
      await createSession(session);
      return NextResponse.json({ session });
    }

    if (!playerId) {
      throw new ApiError(400, '名前を選んでください。');
    }

    const { data: participant, error } = await getSupabaseAdminClient()
      .from('participants')
      .select('players!inner(id, player_number, name), competitions!inner(held_on, is_current)')
      .eq('player_id', playerId)
      .eq('competitions.held_on', MOCK_HELD_ON)
      .eq('competitions.is_current', false)
      .maybeSingle();

    if (error) throw error;
    if (!participant) {
      throw new ApiError(404, 'その名前は見つかりませんでした。画面を読み込み直してください。');
    }

    const session = {
      role: 'player' as const,
      playerId: participant.players.id,
      playerName: participant.players.name,
      playerNumber: participant.players.player_number,
    };
    await createSession(session);
    await logWrite(session, 'mock.session.enter');

    return NextResponse.json({ session });
  } catch (error) {
    return toErrorResponse(error);
  }
}
