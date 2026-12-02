import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import manifest from '@/app/manifest';

/** 仕様: docs/specs/2026-12-02-pwa.md */
describe('アプリ情報（manifest）', () => {
  const result = manifest();

  test('名前・短い名前・全画面表示・開く場所が入っている', () => {
    expect(result.name).toBe('バドミントン大会 進行管理');
    expect(result.short_name).toBe('大会進行');
    expect(result.display).toBe('standalone');
    expect(result.start_url).toBe('/');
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
