import type { Metadata, Viewport } from 'next';
import { APP_NAME } from '@/config/app';
import { Providers } from '@/ui/providers';
import './globals.css';

export const metadata: Metadata = {
  // 画面ごとの名前は src/config/page-meta.ts。タブには「参加者一覧｜エリア対抗」と出る
  title: { default: APP_NAME, template: `%s｜${APP_NAME}` },
  description: 'コート進行表と勝ち上がりトーナメント表',
  // 大会関係者だけが見るページなので検索させない
  robots: { index: false, follow: false },
  // iPhone のホーム画面のアイコン（180px）
  icons: { apple: '/apple-icon.png' },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: APP_NAME,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // 得点ボタンの誤ダブルタップでズームさせない
  maximumScale: 1,
  userScalable: false,
  // ノッチ端末で Konsta の safe-areas を効かせるのに必須
  viewportFit: 'cover',
  // globals.css の --color-brand-primary と同じ色。ダークモードは使わないので 1 色だけ
  themeColor: '#007aff',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
