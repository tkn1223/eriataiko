import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { metadata } from '@/app/layout';
import manifest from '@/app/manifest';

/** 仕様: docs/specs/2026-12-02-pwa.md */
describe('アプリ情報（manifest）', () => {
  const result = manifest();

  test('名前・短い名前・全画面表示・開く場所が入っている', () => {
    expect(result.name).toBe('エリア対抗');
    expect(result.short_name).toBe('エリア対抗');
    expect(result.display).toBe('standalone');
    expect(result.start_url).toBe('/');
  });

  test('タブの名前と iPhone のホーム画面の名前も「エリア対抗」', () => {
    // 画面ごとの名前は前に付く（「参加者一覧｜エリア対抗」）
    expect(metadata.title).toEqual({ default: 'エリア対抗', template: '%s｜エリア対抗' });
    expect(metadata.appleWebApp).toMatchObject({ title: 'エリア対抗' });
  });

  test('192 と 512 のアイコンが入っていて、画像が public/ に実在する', () => {
    const sizes = result.icons?.map((icon) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of result.icons ?? []) {
      expect(existsSync(join(process.cwd(), 'public', icon.src)), icon.src).toBe(true);
    }
  });

  test('iPhone 用のアイコン（180px）が public/ にある', () => {
    expect(existsSync(join(process.cwd(), 'public/apple-icon.png'))).toBe(true);
  });
});
