import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createAdminSession,
  destroyAdminSession,
  isAdminLoginReady,
  verifyAdminPasscode,
} from '@/server/admin-session';
import { ApiError, parseBody, toErrorResponse } from '@/server/route-helpers';

// ログイン前の誰でも叩ける入口なので、とても長い文字を照合の計算に回さない
const loginSchema = z.object({
  passcode: z.string().max(200, { message: '暗証番号が長すぎます' }),
});

/** 管理者ログイン。 */
export async function POST(request: Request) {
  try {
    const { passcode } = await parseBody(request, loginSchema);
    if (!isAdminLoginReady()) {
      throw new ApiError(503, '管理者ログインの準備ができていません');
    }
    if (!verifyAdminPasscode(passcode)) {
      throw new ApiError(401, '暗証番号が違います。');
    }
    await createAdminSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** ログアウト。 */
export async function DELETE() {
  try {
    await destroyAdminSession();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return toErrorResponse(error);
  }
}
