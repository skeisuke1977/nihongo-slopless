import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeTrial, renderTrial } from './trial.mjs';

// 操作を確認するためだけの作例。同文の画面も含む。
export function practice({ preferences = false } = {}) {
  const shared = '資料室は午後5時に閉まります。見学を希望する方は、午後4時半までに受付でお名前をお書きください。';
  return makeTrial([
    {
      topic: 'news', use: 0, displayFirst: 'candidate',
      purpose: '会報の担当者が、どの作業をいつまでに行うかを確認する。',
      draft: '写真係は木曜までに写真を選び、編集係は表紙の変更を検討する。',
      memo: '写真を選ぶのは写真係で、期限は木曜。編集係は金曜までに表紙の変更を検討する。変更はまだ決まっていない。',
      revisions: {
        current: '写真係は木曜までに写真を選ぶ。編集係は金曜までに表紙の変更を検討する。変更するかどうかはまだ決まっていない。',
        candidate: '写真係は木曜までに写真を選ぶ。編集係は金曜までに表紙の変更を検討する。',
      },
    },
    {
      topic: 'visit', use: 0, displayFirst: 'current',
      purpose: '見学を希望する方が、当日の受付方法を調べる。',
      draft: '資料室は午後5時に閉まります。見学を希望する方は、早めにご対応ください。',
      memo: '受付で名前を書く。見学の受付は午後4時半まで。閉室は午後5時。',
      revisions: { current:shared, candidate:shared },
    },
  ], { practice:true, preferences });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dir = new URL('../../.slopless/', import.meta.url);
  const preferences = process.argv[2] === '--preferences';
  const file = new URL(preferences ? 'revision-preferences.html' : 'revision-practice.html',dir);
  await mkdir(dir, {recursive:true});
  await writeFile(file, await renderTrial(practice({ preferences })), 'utf8');
  console.log(fileURLToPath(file));
}
