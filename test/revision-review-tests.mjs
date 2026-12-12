import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { schedule } from '../scripts/editing-pilot/study.mjs';
import { buildReview } from '../scripts/revision-review/build.mjs';

export async function runRevisionReviewTests() {
  const { html, items, version } = await buildReview();
  const originals = schedule(JSON.parse(await readFile(new URL('../scripts/editing-pilot/tasks.json', import.meta.url), 'utf8')));
  assert.equal(items.length, 27);
  assert.equal(new Set(items.map(t => t.title)).size, items.length);
  assert.equal((await buildReview()).html, html);
  assert(html.includes(version));
  assert.doesNotMatch(html, /<textarea|<script[^>]*src=|\b(?:fetch|localStorage|sessionStorage|setInterval)\b/iu);
  for (const [i, t] of items.entries()) {
    if (i < originals.length) {
      const { draft, title, memo, profile } = originals[i];
      assert.deepEqual([t.draft, t.title, t.memo, t.profile], [draft, title, memo, profile]);
    } else {
      assert(t.draft.includes('\n\n') && t.revision.includes('\n\n'));
    }
    assert.notEqual(t.revision, t.draft);
    assert(t.reason && t.originalFindings.length);
    for (const [text, findings] of [[t.draft, t.originalFindings], [t.revision, t.revisedFindings]]) {
      for (const { ruleId, index, length } of findings) {
        assert(ruleId.startsWith('nihongo-slopless/'));
        assert(index >= 0 && length > 0 && index + length <= text.length);
      }
    }
  }
  const lunch = items[2];
  assert.equal(lunch.title, '昼食の希望');
  assert.deepEqual(lunch.originalFindings.map(f => lunch.draft.slice(f.index, f.index + f.length)), ['ご対応ください']);
  for (const word of ['昼食を希望', '水曜日', '案内状', '昼食欄', '丸', '事務室']) assert(lunch.revision.includes(word));
  assert.match(items[4].revision, /決まっていない.*保守係/u);
  assert.match(items[25].revision, /1\.5冊.*2\.0冊/u);
}
