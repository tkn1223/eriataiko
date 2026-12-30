# バドミントン大会 進行管理アプリ

エリア対抗のバドミントン大会で、試合の進み具合と得点をその場で共有する Web アプリです。
仲間内の大会のために、趣味で作っています。

参加者はスマホのブラウザで開くだけで使えます。ホーム画面に置けば、アプリのように全画面で開けます。

## できること

| 画面 | 内容 |
| --- | --- |
| 試合速報 | コートごとの得点を表示する。選手はここから得点を入れ、試合を終了する |
| 進行表 | 全コートの試合順を見る。名前で試合を探す。終わった試合の点を直す |
| 対戦表 | 予選リーグの星取表・順位表と、決勝トーナメントの勝ち上がりを見る |
| myページ | 自分の次の試合と、終わった試合の結果を見る |

- 誰かが入れた得点は、ほかの人の試合速報・進行表にも自動で映ります
- 選手は、名前を選ぶだけで入場できます。観戦だけなら名前も要りません
- 参加者に見せる時期は、管理者がアプリの中で決めます（参加者一覧 → 組み合わせ → 当日の入場の順）。
  **当日の朝に「当日の入場」を公開するまで、誰も入場できません**
- 大会・選手・組み合わせは CSV からまとめて取り込めます

## 使っている技術

| 役割 | 技術 |
| --- | --- |
| フレームワーク | Next.js 16（App Router）/ React 19 / TypeScript |
| 画面 | Konsta UI 5 / Tailwind CSS v4 |
| データベース・自動更新 | Supabase（Postgres / Realtime） |
| テスト | Vitest / Playwright |
| 公開先 | Vercel |

## 手元で動かす

Node.js 22 と Docker が必要です。Docker は、手元用のデータベースを動かすために使います。

```bash
npm install
npm run db:start             # 手元のデータベースを起動（初回は数分かかります）
cp -n .env.test .env.local   # 手元用の設定をコピー（すでにあれば上書きしません）
npm run dev                  # http://localhost:3000
```

データベースには、架空のサンプルデータが最初から入ります。
管理者ログインの暗証番号は、`.env.local` の `ADMIN_PASSCODE` に書いてあります。

### よく使うコマンド

```bash
npm run check       # 型・lint・整形の確認
npm test            # テスト（先に npm run db:start）
npm run test:e2e    # 画面のテスト（初回は先に npx playwright install chromium）
npm run db:reset    # 手元のデータベースを作り直す
npm run db:stop     # 手元のデータベースを止める
```

## しくみ

読み取りと書き込みで、通り道を分けています。

```
読み取り    画面 ─────────────────────→ Supabase（読むことだけ許可）
書き込み    画面 ──→ サーバー（/api）──→ Supabase
                     誰の操作かを確認
```

ブラウザからデータベースを直接書き換えることはできません。
詳しくは [docs/security.md](docs/security.md) にあります。

## フォルダの見取り図

```
src/
  app/         URL と画面の対応、書き込みの入口（api/）
  ui/          画面の見た目
  usecases/    「得点を保存する」などの操作
  domain/      勝敗や順位の計算など、大会のルール
  db/          データベースの読み書き
  server/      入場の確認など、サーバー側の共通処理
  config/      設定
supabase/      表のつくりと、手元用のサンプルデータ
scripts/       CSV の取り込みなど、PC で打つコマンド
tests/  e2e/   データベースのテスト / 画面のテスト
docs/          仕様と手順
```

## 開発に参加する

作業は `develop` から枝を切り、`develop` に向けて PR を作ります。
PR を作るとテストが自動で走ります。マージしただけでは公開されません。

| 知りたいこと | 読むもの |
| --- | --- |
| 開発のルール | [AGENTS.md](AGENTS.md) |
| 次にやること | [docs/roadmap.md](docs/roadmap.md) |
| 公開のしかた | [docs/deploy.md](docs/deploy.md) |
| データベースの扱い | [docs/database.md](docs/database.md) |
| CSV の取り込み | [docs/import.md](docs/import.md) |
| 機能ごとの仕様 | [docs/specs/](docs/specs/) |
