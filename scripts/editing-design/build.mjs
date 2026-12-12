import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildReview } from '../revision-review/build.mjs';
import { current, inspect, output, supplement } from './request.mjs';

const read = async name => (await readFile(new URL(name, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const filled = value => typeof value === 'string' && !!value.trim();

// 旧画面の原文・メモ・改訂案をそのまま使う。判定ファイルは読み込まない。
export async function buildExamples(sources, examples) {
  const byTitle = new Map(examples.map(t => [t.title, t]));
  if (byTitle.size !== examples.length || byTitle.size !== sources.length ||
      new Set(sources.map(t => t.title)).size !== sources.length) {
    throw Error('題材数または題名の重複を確認してください。');
  }
  const result = [];
  for (const [i, source] of sources.entries()) {
    const { title, draft, memo, profile, genre, revision, originalFindings, revisedFindings } = source;
    const example = byTitle.get(title);
    if (!filled(example?.preserve) || !Array.isArray(example.uses) || example.uses.length !== 2 ||
        !example.uses.every(u => [u?.label, u?.purpose, u?.revision, u?.reason].every(filled)) ||
        ['label', 'purpose'].some(key => example.uses[0][key] === example.uses[1][key])) {
      throw Error(`「${title}」の二つの用件、全文、理由、残す条件を確認してください。`);
    }
    const uses = [];
    for (const { label, purpose, revision, reason } of example.uses) {
      uses.push({ label, purpose, revision, reason, findings: await inspect(revision, profile) });
    }
    result.push({
      number: i + 1, title, genre, profile, draft, memo, originalFindings, previous: revision,
      previousFindings: revisedFindings, preserve: example.preserve, uses,
    });
  }
  return result;
}

export async function buildDesign() {
  const { items: sources, version } = await buildReview();
  const items = await buildExamples(sources, JSON.parse(await read('examples.json')));
  const instruction = [current, supplement, output].join('\n\n');
  const data = JSON.stringify({ items, instruction }).replaceAll('<', '\\u003c');
  const html = (await read('view.html')).replace('/* DATA */', () => `const { items, instruction } = ${data};`);
  return { items, version, html };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { items, html } = await buildDesign();
  const folder = new URL('../../.slopless/', import.meta.url);
  const output = new URL('editing-design.html', folder);
  await mkdir(folder, { recursive: true });
  await writeFile(output, html, 'utf8');
  console.log(fileURLToPath(output));
  const uses = items.flatMap(t => t.uses);
  console.log(`${items.length}題 / ${uses.length}案 / 二つの本文が同じ題材 ${items.filter(t => t.uses[0].revision === t.uses[1].revision).length}題`);
  console.log(`指摘数　原文 ${items.flatMap(t => t.originalFindings).length}件、前回 ${items.flatMap(t => t.previousFindings).length}件、今回 ${uses.flatMap(u => u.findings).length}件`);
}
