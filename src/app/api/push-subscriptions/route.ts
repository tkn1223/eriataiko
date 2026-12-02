import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/db/admin';
import {
  ApiError,
  logWrite,
  parseBody,
  requirePlayer,
  toErrorResponse,
} from '@/server/route-helpers';

/**
 * お知らせの宛先（端末ごとの Web Push の購読）を保存する・やめる。
 *
 * 宛先の表（push_subscriptions）は anon / authenticated から読めも書けもしないので、
 * 触れるのはこの入口だけ。観戦者は `requirePlayer` が 403 で止める
 * （「あなたの試合」を送る相手が分からない人の宛先は持たない）。
 * 仕様: docs/specs/2026-12-02-pwa.md
 */

/**
 * 宛先 URL。ブラウザが発行する宛先は必ず https（Web Push の決まり）なので、それ以外は受けない。
 * 長さの上限は、実物（Chrome / Safari / Firefox で数百文字）に十分な余裕を持たせつつ、
 * 誰でも叩ける入口に巨大な文字列を溜め込まれないようにするため。
 */
const endpointSchema = z.url({ protocol: /^https$/ }).max(2048);

/** 端末側の鍵（base64url）。実物は p256dh が 87 文字・auth が 22 文字前後。 */
const pushKeySchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[A-Za-z0-9_-]+=*$/);

/** ブラウザの `PushSubscription.toJSON()` の形をそのまま受ける。 */
const subscribeBodySchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: pushKeySchema,
    auth: pushKeySchema,
  }),
});

const unsubscribeBodySchema = z.object({ endpoint: endpointSchema });

/**
 * 入場している人（players の id）に対応する参加者の id を、使ってほしい順に返す。
 *
 * セッションが持つのは players.id だが、宛先の表は participants.id を指す（大会ごとの登録）。
 * 同じ人が複数の大会に登録されていることがあるので、いまの大会（is_current）を先に、
 * 次に開催日が新しい順に並べる。1 人も居なければ空。
 */
async function findParticipantIdsOfPlayer(playerId: string): Promise<string[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from('participants')
    .select('id, competitions!inner(is_current, held_on)')
    .eq('player_id', playerId)
    .limit(20);
  if (error) throw error;
  return data
    .toSorted(
      (a, b) =>
        Number(b.competitions.is_current) - Number(a.competitions.is_current) ||
        b.competitions.held_on.localeCompare(a.competitions.held_on)
    )
    .map((row) => row.id);
}

/**
 * 宛先を保存する。同じ端末（endpoint）は 1 行のまま、別の人として入り直して押したら
 * 参加者を新しい人に付け替える（前の人にお知らせが届き続けないように）。
 * 1 人が複数の端末で受け取るのは別々の endpoint なので、そのまま増える。
 */
export async function POST(request: Request) {
  try {
    const player = await requirePlayer();
    const body = await parseBody(request, subscribeBodySchema);
    const [participantId] = await findParticipantIdsOfPlayer(player.playerId);
    if (!participantId) {
      throw new ApiError(
        403,
        'この大会に参加者として登録されていないため、お知らせを受け取れません。'
      );
    }

    const { error } = await getSupabaseAdminClient().from('push_subscriptions').upsert(
      {
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
        participant_id: participantId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' }
    );
    if (error) {
      console.error('[push-subscriptions] 保存に失敗しました', error);
      throw new ApiError(
        500,
        'お知らせの設定を保存できませんでした。少し待ってからやり直してください。'
      );
    }

    // 宛先そのもの（秘密に近い）は記録に残さない
    await logWrite(player, 'push-subscription.save');
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/**
 * 受け取るのをやめる。自分の宛先だけ消す（他の人の宛先は、endpoint を知っていても消せない）。
 * 該当が無くても成功を返す（電波で返事が失われて押し直されても、エラーにしない）。
 */
export async function DELETE(request: Request) {
  try {
    const player = await requirePlayer();
    const body = await parseBody(request, unsubscribeBodySchema);
    const participantIds = await findParticipantIdsOfPlayer(player.playerId);

    const { error } = await getSupabaseAdminClient()
      .from('push_subscriptions')
      .delete()
      .eq('endpoint', body.endpoint)
      .in('participant_id', participantIds);
    if (error) {
      console.error('[push-subscriptions] 削除に失敗しました', error);
      throw new ApiError(
        500,
        'お知らせの設定をやめられませんでした。少し待ってからやり直してください。'
      );
    }

    await logWrite(player, 'push-subscription.delete');
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
