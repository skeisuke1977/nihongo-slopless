import assert from 'node:assert/strict';
import { buildDesign, buildExamples } from '../scripts/editing-design/build.mjs';
import { current, makeRequest, supplement } from '../scripts/editing-design/request.mjs';
import { buildReview } from '../scripts/revision-review/build.mjs';

export async function runEditingDesignTests() {
  const old = await buildReview();
  const { items, version, html } = await buildDesign();
  assert.equal(old.version, version);
  assert.equal(items.length, 27);
  assert.equal((await buildDesign()).html, html);
  assert.doesNotMatch(html, /<textarea|<script[^>]*src=|\b(?:fetch|localStorage|sessionStorage|setInterval|decisions)\b/iu);
  assert(!html.includes('/* DATA */'));
  assert(html.includes(supplement.split('\n')[0]));

  for (const [i, t] of items.entries()) {
    const source = old.items[i];
    assert.equal(t.number, i + 1);
    assert.deepEqual([t.title, t.profile, t.draft, t.memo, t.previous, t.previousFindings],
      [source.title, source.profile, source.draft, source.memo, source.revision, source.revisedFindings]);
    assert.equal(t.uses.length, 2);
    for (const u of t.uses) {
      assert(u.purpose && u.reason && u.revision && t.preserve);
      if (i >= 24) {
        const [first, second, ...extra] = u.revision.split('\n\n');
        assert.equal(first, t.draft.split('\n\n')[0]);
        assert(second && !extra.length);
      }
      for (const f of u.findings) {
        assert(f.index >= 0 && f.length > 0 && f.index + f.length <= u.revision.length);
      }
    }
  }
  const texts = id => items[id - 1].uses.map(u => u.revision);
  const pair = (id, included, optional) => {
    const [brief, answer] = texts(id);
    for (const s of included) assert(brief.includes(s) && answer.includes(s), `${id}番で「${s}」を保持`);
    assert(!optional.test(brief) && optional.test(answer), `${id}番の用件による違い`);
  };
  pair(8, ['総務課','週末','図書課','月末','検討'], /まだ決まっていない/u);
  pair(23, ['南倉庫','平均','500円','460円','今月の集荷は40件'], /来月/u);
  pair(26, ['16人','初回の絵本','各4週間','1人平均1.5冊から2.0冊'], /参加しなかった子ども/u);
  pair(24, ['教務課','今週中','研修室','研修室長'], /決まっていない/u);
  pair(5, ['警備室','金曜','設備課','保守係'], /決まっていない/u);
  for (const id of [7,14]) pair(id, ['[1]'], /全国/u);
  for (const id of [10,17]) {
    pair(id, [id === 10 ? '50枚' : '200kg'], /次回/u);
    assert.doesNotMatch(texts(id)[1], /調査先が異なるため|保証する/u);
  }
  for (const id of [9,16]) pair(id, ['欄'], /手続きは不要/u);
  for (const text of texts(11)) assert.match(text, /30人を超えた場合に限り/u);
  for (const text of texts(25)) {
    assert.match(text, /返却ポストも使えません[\s\S]*9月9日[\s\S]*手続きは不要[\s\S]*通知[\s\S]*保管/u);
  }
  assert.equal(...texts(25)); // 読者が違っても、同じ案を示せる。
  const t = items[7];
  await assert.rejects(buildExamples([old.items[7]], [{ ...t, uses: [t.uses[0], t.uses[0]] }]), /用件/u);
  await assert.rejects(buildExamples(old.items, items.slice(1)), /題材数/u);

  // 比較する二条件では、編集指示以外の入力を一致させる。
  const input = { ...t, purpose: t.uses[0].purpose };
  const base = await makeRequest(input, 'current');
  const candidate = await makeRequest(input);
  assert(base.startsWith(current));
  assert.equal(candidate.replace(supplement + '\n\n', ''), base);
  const payload = JSON.parse(base.slice(base.indexOf('{')));
  assert.deepEqual(payload, { profile: t.profile, purpose: input.purpose, draft: t.draft,
    memo: t.memo, findings: old.items[7].originalFindings });
  const minimal = await makeRequest({ draft: '開催日をお知らせします。', profile: 'public' });
  assert.match(minimal, /"purpose": ""/u);
  assert.match(minimal, /"memo": ""/u);
  await assert.rejects(makeRequest({ ...input, draft: ' ' }), /原文/u);
  await assert.rejects(makeRequest({ ...input, profile: 'unknown' }), /用途/u);
  await assert.rejects(makeRequest(input, 'unknown'), /手順名/u);
}
