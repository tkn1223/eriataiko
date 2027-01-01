import { redirect } from 'next/navigation';

/** 本物のトップ（/）と同じく、試合速報へ送る。まだ入っていなければ、その先で入場画面へ移る。 */
export default function MockRootPage() {
  redirect('/mock/courts');
}
