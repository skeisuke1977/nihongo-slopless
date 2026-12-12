import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lintText } from '../../src/index.mjs';
import { loadProfileConfig } from '../../src/profiles.mjs';
import { decisions, limit, reading, schedule } from './study.mjs';

const read = async name => (await readFile(new URL(name, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

export async function buildPilot() {
  const plan = schedule(JSON.parse(await read('tasks.json')));
  for (const t of plan) {
    const config = await loadProfileConfig(t.profile);
    const { messages } = lintText(t.draft, { config });
    if (messages.length !== 1) throw Error(`「${t.title}」の指摘が1件になりません。課題を再点検してください。`);
    // 通常条件の原稿には表示用の指摘を埋め込まない。
    if (t.assisted) {
      const { index, length, message } = messages[0];
      t.hint = { index, length, message };
    }
  }
  const study = await read('study.mjs');
  const view = await read('view.html');
  const json = JSON.stringify(plan).replaceAll('<', '\\u003c');
  const version = createHash('sha256').update(study).update(view).update(json).digest('hex').slice(0, 16);
  // 初版の進捗は、課題・順序・時間枠・判断の選択肢が同じ場合に限って引き継ぐ。
  const protocol = createHash('sha256').update(JSON.stringify({ plan, reading, limit, decisions })).digest('hex');
  const compatibleVersions = protocol === '95d97e681ca09339f84b175f29f97de4988d38044b47598adda4e9def60722c5'
    ? ['2bb687ae5f2498a8'] : [];
  const html = view.replace('/* STUDY */', () => study)
    .replace('/* DATA */', () => `const plan = ${json};\nconst version = '${version}';\nconst compatibleVersions = ${JSON.stringify(compatibleVersions)};`);
  return { plan, html, version, compatibleVersions };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { html } = await buildPilot();
  const folder = new URL('../../.slopless/', import.meta.url);
  const output = new URL('editing-pilot.html', folder);
  await mkdir(folder, { recursive: true });
  await writeFile(output, html, 'utf8');
  console.log(fileURLToPath(output));
}
