// mock の画面が、本番の画面とどこが違うかを一覧にする。読むだけで、何も書き換えない。
//
// 使い方: npm run mock:status
// 置き換えるとき・本番だけ直して mock に写し忘れていないかを見るときに使う（src/mock/README.md）。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const FOLDERS = ['ui', 'usecases'];

/** @param {string} dir @returns {string[]} */
function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesIn(path) : [path];
  });
}

/** 読み込み元の名前と、整形による改行の違いは「違い」に数えない。 @param {string} path */
function comparable(path) {
  return readFileSync(path, 'utf8')
    .replaceAll('@/mock/ui/', '@/ui/')
    .replaceAll('@/mock/usecases/', '@/usecases/')
    .replace(/\s+/g, '')
    .replace(/,([}\])])/g, '$1');
}

const changed = [];
const added = [];
let same = 0;
for (const folder of FOLDERS) {
  for (const path of filesIn(join('src/mock', folder))) {
    const production = path.replace(/^src\/mock\//, 'src/');
    if (!existsSync(production)) added.push(path);
    else if (comparable(path) !== comparable(production))
      changed.push(`${path}  ←→  ${production}`);
    else same += 1;
  }
}

/** @param {string} title @param {string[]} items */
function print(title, items) {
  console.log(`\n${title}: ${items.length === 0 ? 'なし' : `${items.length} 件`}`);
  for (const item of items) console.log(`  ${item}`);
}

print('中身が違う（mock で直した、または本番だけ直して写していない）', changed);
print('mock にだけある', added);
console.log(`\n同じ: ${same} 件`);
console.log('ページ（src/app/mock と src/app/(app)）は作りが違うので、ここでは比べていません。');
