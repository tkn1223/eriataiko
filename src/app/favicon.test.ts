import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

/**
 * .ico の中の PNG が透明度なし（RGB）だと、Next.js の組み立てが
 * 「The PNG is not in RGBA format!」で落ち、開発サーバーも公開も止まる（2026-12-30 に起きた）。
 * PR のテストでは組み立てをしないので、ここで気づけるようにする。
 */
test('タブのアイコンに入っている PNG は、すべて透明度つき（RGBA）', () => {
  const ico = readFileSync('src/app/favicon.ico');
  const PNG_SIGNATURE = '89504e470d0a1a0a';
  const RGBA = 6;

  const imageCount = ico.readUInt16LE(4);
  expect(imageCount).toBeGreaterThan(0);
  for (let index = 0; index < imageCount; index += 1) {
    const offset = ico.readUInt32LE(6 + 16 * index + 12);
    const isPng = ico.subarray(offset, offset + 8).toString('hex') === PNG_SIGNATURE;
    if (isPng) expect(ico[offset + 25], `${index + 1} 枚目`).toBe(RGBA);
  }
});
