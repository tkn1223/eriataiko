import 'server-only';

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isAdmin } from '@/server/admin-session';
import { getSession, type PlayerSession } from '@/server/session';
import { getSupabaseAdminClient } from '@/db/admin';
import type { Json } from '@/types/database';

/**
 * 書き込み系 Route Handler の共通部品。
 *
 * 使い方:
 *
 *   export async function POST(request: Request) {
 *     try {
 *       const player = await requirePlayer();
 *       const body = await parseBody(request, z.object({ matchId: z.uuid(), score: z.number() }));
 *       const supabase = getSupabaseAdminClient();
 *       // ...書き込み...
 *       await logWrite(player, 'score.update', body);
 *       return NextResponse.json({ ok: true });
 *     } catch (error) {
 *       return toErrorResponse(error);
 *     }
 *   }
 */

export class ApiError extends Error {
  /**
   * @param code 画面が理由の種類を見分けるための印（任意）。同じ状態番号（409 など）でも
   *   出し方を変えたいときだけ付ける。例: 'not-scorer'（`src/domain/scorer.ts`）
   */
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * 入場済みでなければ 401。書き込み系ハンドラの先頭で必ず呼ぶ。
 *
 * **観戦者もここで弾く。** 観戦者は誰かを名乗っていないので、
 * 書き込みの記録（write_logs）に残す名前が無い。
 */
export async function requirePlayer(): Promise<PlayerSession> {
  const session = await getSession();
  if (!session) {
    throw new ApiError(401, '入場していません。もう一度名前を選んでください。');
  }
  if (session.role === 'viewer') {
    throw new ApiError(403, '観戦中は書き込めません。名前を選んで入場してください。');
  }
  return session;
}

/** 書き込みの記録に残す「だれ」。管理者は 1 人ずつ分けないので、参加者の id を持たない。 */
export type Writer = { playerId: string | null; playerName: string };

/** 管理者でなければ 401。管理者の書き込みは、`requirePlayer()` の代わりにこれで始める。 */
export async function requireAdmin(): Promise<Writer> {
  if (!(await isAdmin())) {
    throw new ApiError(401, '管理者としてログインしてください。');
  }
  return { playerId: null, playerName: '管理者' };
}

/** リクエストボディを zod で検証する。壊れた入力は 400 で返す。 */
export async function parseBody<T extends z.ZodType>(
  request: Request,
  schema: T
): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    throw new ApiError(400, 'リクエストの形式が不正です。');
  }

  const result = schema.safeParse(json);
  if (!result.success) {
    const detail = result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' / ');
    throw new ApiError(400, `入力が不正です（${detail}）`);
  }
  return result.data;
}

/**
 * 「誰が何をしたか」を write_logs に残す。
 * 大会後の突き合わせと、当日トラブル時の巻き戻し判断に使う。
 */
export async function logWrite(
  player: Writer,
  action: string,
  actionDetail?: unknown
): Promise<void> {
  const { error } = await getSupabaseAdminClient()
    .from('write_logs')
    .insert({
      player_id: player.playerId,
      player_name: player.playerName,
      action,
      action_detail: (actionDetail ?? null) as Json,
    });

  // ログ失敗で本処理を落とさない。当日の運営が止まる方が損害が大きい。
  if (error) {
    console.error('[write_logs] 記録に失敗しました', { action, error });
  }
}

export function toErrorResponse(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message, ...(error.code ? { code: error.code } : {}) },
      { status: error.status }
    );
  }
  console.error('[api] 想定外のエラー', error);
  return NextResponse.json(
    { error: 'サーバー側でエラーが起きました。少し待ってからやり直してください。' },
    { status: 500 }
  );
}
