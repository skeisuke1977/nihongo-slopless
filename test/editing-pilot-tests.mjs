import assert from 'node:assert/strict';
import { buildPilot } from '../scripts/editing-pilot/build.mjs';
import { profiles, reading, summarize, validProgress } from '../scripts/editing-pilot/study.mjs';

export async function runEditingPilotTests() {
  const { plan, html, version, compatibleVersions } = await buildPilot();
  assert.equal((await buildPilot()).html, html);
  assert.equal(plan.length, 24);
  assert.equal(new Set(plan.map(t => t.draft)).size, 24);
  assert.deepEqual(reading.toSorted((a, b) => a - b), plan.map((_, i) => i));
  assert.doesNotMatch(html, /<script[^>]*src=|\b(?:fetch|localStorage|sessionStorage)\b|\/\* (?:DATA|STUDY) \*\//u);
  for (const [i, t] of plan.entries()) {
    assert.equal(t.assisted, i % 2 === 1);
    assert.equal(Boolean(t.hint), t.assisted);
    assert(t.memo && t.question && t.title && t.draft);
    if (t.hint) {
      const { index, length, message } = t.hint;
      assert(index >= 0 && length > 0 && index + length <= t.draft.length && message);
    }
    const other = plan.findIndex(u => u.pair === t.pair && u.assisted !== t.assisted);
    assert(other >= 0 && plan[other].profile === t.profile);
    assert(Math.abs(reading.indexOf(i) - reading.indexOf(other)) >= 6);
  }
  for (const p of Object.keys(profiles)) {
    for (const assisted of [true, false]) {
      assert.equal(plan.filter(t => t.profile === p && t.assisted === assisted).length, 4);
    }
  }

  // 画面の順序から元の組に戻して計算できるか。ここで使う回答は機械的な試験値。
  const edits = plan.map(({ assisted }, i) => ({
    text: '試験用' + i, seconds: assisted ? 60 : 50, decision: assisted ? '確認して残した' : null,
    unneeded: false, lost: false, invented: i === 3, missed: false,
  }));
  const reviews = reading.map(i => {
    const t = plan[i];
    if (t.profile === 'research') return t.assisted ? 'yes' : 'missing';
    if (t.profile === 'business') return t.assisted ? 'conflict' : 'yes';
    return 'yes';
  });
  const valid = patch => validProgress(plan, version, { version, edits, reviews, ...patch });
  assert(valid({}));
  assert(valid({ edits: edits.slice(0, 5), reviews: [] }));
  // 初版の3題分をそのまま読み込めること。課題や順序を変えたときは互換性を再検討する。
  const previous = { version: '2bb687ae5f2498a8', edits: edits.slice(0, 3), reviews: [] };
  assert(validProgress(plan, version, previous, compatibleVersions));
  assert(!validProgress(plan, version, { ...previous, version: '異なる試験' }, compatibleVersions));
  assert(!validProgress(plan, version, { ...previous, edits: [edits[1]] }, compatibleVersions));
  const longText = '　見出し\n' + '改行も残す。'.repeat(100) + '\n末尾まで。  ';
  assert(valid({ edits: edits.with(0, { ...edits[0], text: longText }) }));
  assert(!valid({ edits: edits.with(0, { ...edits[0], text: '  \n' }) }));
  assert.doesNotMatch(html, /<textarea[^>]*maxlength=/iu);
  assert(valid({ reviews: reviews.slice(0, 3) }));
  assert(!valid({ version: '別の版' }));
  assert(!valid({ edits: edits.slice(0, -1) }));
  assert(!valid({ edits: edits.with(1, { ...edits[1], decision: '' }) }));
  assert(!valid({ edits: edits.with(0, { ...edits[0], seconds: 121 }) }));
  assert(!valid({ reviews: reviews.with(0, '未定') }));
  assert.throws(() => summarize(plan, { edits, reviews: [] }));
  const summary = summarize(plan, { edits, reviews });
  assert.deepEqual(summary.groups.map(g => [g.usual, g.assisted, g.onlyUsual, g.onlyAssisted]),
    [[0, 4, 0, 4], [4, 0, 4, 0], [4, 4, 0, 0]]);
  assert.deepEqual(summary.conditions.map(c => [c.success, c.seconds]), [[8, 50], [8, 60]]);
  assert.equal(summary.decisions['確認して残した'], 12);
  assert.equal(summary.slower, true);
  assert.equal(summary.invented, 1);
  assert.equal(summary.difference, 0);
  assert(!JSON.stringify(summary).includes('試験用'));
}
