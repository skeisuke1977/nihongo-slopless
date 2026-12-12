import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lintText } from '../../src/index.mjs';
import { loadProfileConfig } from '../../src/profiles.mjs';
import { profiles, schedule } from '../editing-pilot/study.mjs';

const read = async name => (await readFile(new URL(name, import.meta.url), 'utf8')).replaceAll('\r\n', '\n');

export async function buildReview() {
  // 前の試験と同じ番号で原文を参照する。指摘を隠す割り当ては引き継がない。
  const originals = schedule(JSON.parse(await read('../editing-pilot/tasks.json')));
  const proposals = JSON.parse(await read('proposals.json'));
  const articles = JSON.parse(await read('articles.json'));
  const byTitle = new Map(proposals.map(p => [p.title, p]));
  if (byTitle.size !== originals.length || proposals.length !== originals.length) {
    throw Error('原文と改訂案の組み合わせを確認してください。');
  }
  const sources = originals.map(({ title, profile, draft, memo }) => {
    const proposal = byTitle.get(title);
    if (!proposal) throw Error(`「${title}」の改訂案がありません。`);
    return { title, profile, draft, memo, revision: proposal.revision, reason: proposal.reason };
  });
  const items = [];
  for (const source of [...sources, ...articles]) {
    const { title, profile, draft, revision, reason, memo } = source;
    if (!profiles[profile] || ![title, draft, revision, reason, memo].every(s => s?.trim())) {
      throw Error('用途・題名・原文・改訂案・理由・事実メモを確認してください。');
    }
    // 改訂案と理由はCodexが執筆した固定の例。生成時には両方の全文を同じ設定で検査する。
    const config = await loadProfileConfig(profile);
    const inspect = text => lintText(text, { config }).messages.map(({ ruleId, index, length, message }) =>
      ({ ruleId, index, length, message }));
    items.push({ ...source, genre: profiles[profile], originalFindings: inspect(draft), revisedFindings: inspect(revision) });
  }
  const choices = ['妥当', '要修正', '原文のほうがよい', '判断保留'];
  const data = { items, choices };
  const version = createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
  const json = JSON.stringify({ ...data, version }).replaceAll('<', '\\u003c');
  const html = (await read('view.html')).replace('/* DATA */', () => `const { items, choices, version } = ${json};`);
  return { items, choices, version, html };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { html } = await buildReview();
  const folder = new URL('../../.slopless/', import.meta.url);
  const output = new URL('revision-review.html', folder);
  await mkdir(folder, { recursive: true });
  await writeFile(output, html, 'utf8');
  console.log(fileURLToPath(output));
}
