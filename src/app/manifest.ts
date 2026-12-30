import type { MetadataRoute } from 'next';
import { APP_NAME } from '@/config/app';

/**
 * ホーム画面に置いたときのアプリ情報（`/manifest.webmanifest` として配られる）。
 * 仕様: docs/specs/2026-12-02-pwa.md
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: 'コート進行表と勝ち上がりトーナメント表',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    // globals.css の --color-brand-primary（Konsta 標準の #007aff。変えたらここも）
    theme_color: '#007aff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
