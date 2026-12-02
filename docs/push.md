# お知らせ（Web Push）の鍵

仕様: `docs/specs/2026-12-02-pwa.md`

**いまは「受け取る設定」を集めるだけで、実際にお知らせを送る仕組みはまだ無い。**
鍵は公開鍵と秘密鍵の 1 組。送る仕組みを作るときに秘密鍵を使う。先に置き場所だけ作ってある。

| 名前 | 中身 | 公開してよいか |
| --- | --- | --- |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | 公開鍵 | **よい**（ブラウザに配られる） |
| `VAPID_PRIVATE_KEY` | 秘密鍵 | **だめ**。`NEXT_PUBLIC_` を付けない・コミットしない |

公開鍵が未設定だと、myページの「お知らせを受け取る」の部分は「お知らせの準備ができていません」と出るだけで、
ほかの機能は普通に動く。

## 鍵の組を作る

ライブラリは入れない。node の標準機能だけで作る（`npx web-push` も使わない）。
リポジトリの直下で次を貼る。

```bash
node -e "
const { generateKeyPairSync } = require('node:crypto');
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = privateKey.export({ format: 'jwk' });
const publicKey = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(jwk.x, 'base64url'),
  Buffer.from(jwk.y, 'base64url'),
]).toString('base64url');
console.log('NEXT_PUBLIC_VAPID_PUBLIC_KEY=' + publicKey);
console.log('VAPID_PRIVATE_KEY=' + jwk.d);
"
```

2 行出る。上が公開鍵、下が秘密鍵。**必ず 2 行を同じ回に作ったものでそろえる**
（別々に作ると組にならず、お知らせが送れない）。

## 手元（`.env.local`）に入れる

出た 2 行を `.env.local` に貼る。そのあと `npm run dev` を入れ直す
（`NEXT_PUBLIC_` の値は起動時に画面へ焼き込まれる）。

## 本番（公開先の環境変数）に入れる

**本番の鍵は手元の鍵と別に作る**（手元の鍵を本番に流用しない）。

1. 上のコマンドをもう一度流して、本番用の 2 行を作る
2. 公開先（Vercel）の Project Settings > Environment Variables に 2 つとも入れる
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`：公開鍵
   - `VAPID_PRIVATE_KEY`：秘密鍵（Sensitive にしておく）
3. 入れ直したあと、**もう一度公開する**（`NEXT_PUBLIC_` の値は公開のときに焼き込まれるため、
   環境変数を足しただけでは画面に反映されない）

**公開後に鍵を作り直すと、集まった宛先は全部使えなくなる**（古い公開鍵で作られた宛先に、
新しい秘密鍵では送れない）。大会が近づいてからは作り直さない。

## 表を足しているので、公開の順番に注意

宛先をしまう表 `push_subscriptions` を足している。公開するときは
**先に `npm run db:push`、あとからコード**（`docs/database.md` の「本番に流す」）。
