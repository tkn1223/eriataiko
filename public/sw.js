/**
 * お知らせ（Web Push）の受け口。やることは 2 つだけ。
 *   1. お知らせが届いたら表示する
 *   2. お知らせを押されたらアプリを開く（開いていれば前に出す）
 *
 * **fetch の処理もキャッシュも入れない。** ページを保存して電波なしで出す仕組みにすると、
 * 体育館で電波が切れたときに古い画面（古い点数）を最新と見間違えるため。
 * 電波が無ければ、普通にページが開けないほうが安全。
 * 仕様: docs/specs/2026-12-02-pwa.md
 */

self.addEventListener('push', (event) => {
  // 送る側がまだ無いので形は仮。{ title, body, url } の JSON を想定し、読めなければ既定の文言にする
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = payload.title || '大会進行';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      icon: '/icon-192.png',
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      // すでに開いている画面があれば、新しく開かずにそれを前に出す
      const open = windows.find((client) => 'focus' in client);
      if (open) {
        return open.navigate(url).then((client) => (client || open).focus());
      }
      return self.clients.openWindow(url);
    })
  );
});
