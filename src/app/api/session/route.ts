import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ApiError, logWrite, parseBody, toErrorResponse } from '@/server/route-helpers';
import { findCurrentCompetition } from '@/db/competition';
import { isMatchDayOpen } from '@/domain/release';
import { isAdmin } from '@/server/admin-session';
import { createSession, destroySession, getSession } from '@/server/session';
import { getSupabaseAdminClient } from '@/db/admin';

/** 現在の入場状態を返す。 */
export async function GET() {
  try {
    const session = await getSession();
    return NextResponse.json({ session });
  } catch (error) {
    return toErrorResponse(error);
  }
}

const enterSchema = z.object({
  /** 観戦者は名前を選ばずに入る。既定は「名前を選んで入る人」。 */
  as: z.enum(['player', 'viewer']).default('player'),
  playerId: z.uuid({ message: '名前を選んでください' }).optional(),
});

/**
 * 入場。当日の入場が公開されていることと、選ばれた人が**いまの大会に参加している**ことを
 * サーバー側で確かめてから署名付き Cookie を発行する。
 * ブラウザから来た名前は信用しない。
 */
export async function POST(request: Request) {
  try {
    const { as, playerId } = await parseBody(request, enterSchema);

    // 画面を隠すだけだと、URL を知っている人が公開前に入場して点を入れられる
    const competition = await findCurrentCompetition();
    if (competition && !isMatchDayOpen(competition.release, await isAdmin())) {
      throw new ApiError(403, '当日の入場はまだ公開されていません。大会当日に開いてください。');
    }

    // 観戦者は見るだけ。名前も要らない（docs/specs/2026-08-23-viewer-entrance.md）。
    if (as === 'viewer') {
      const session = { role: 'viewer' as const };
      await createSession(session);
      return NextResponse.json({ session });
    }

    if (!playerId) {
      throw new ApiError(400, '名前を選んでください。');
    }

    // 「いまの大会に参加しているか」まで確かめる。過去の大会にだけ出た人では入場できない。
    const { data: participant, error } = await getSupabaseAdminClient()
      .from('participants')
      .select('players!inner(id, player_number, name), competitions!inner(is_current)')
      .eq('player_id', playerId)
      .eq('competitions.is_current', true)
      .maybeSingle();

    if (error) throw error;
    if (!participant) {
      throw new ApiError(404, 'その名前は見つかりませんでした。一覧を更新してください。');
    }

    const session = {
      role: 'player' as const,
      playerId: participant.players.id,
      playerName: participant.players.name,
      playerNumber: participant.players.player_number,
    };
    await createSession(session);
    await logWrite(session, 'session.enter');

    return NextResponse.json({ session });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** 退場（別の人に端末を渡すとき用）。 */
export async function DELETE() {
  try {
    const session = await getSession();
    // 観戦者は誰かを名乗っていないので記録に残せない（残す名前が無い）
    if (session?.role === 'player') await logWrite(session, 'session.leave');
    await destroySession();
    return NextResponse.json({ session: null });
  } catch (error) {
    return toErrorResponse(error);
  }
}
