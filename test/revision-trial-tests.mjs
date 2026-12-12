import assert from 'node:assert/strict';
import { blankAnswers, validAnswers } from '../scripts/revision-trial/state.mjs';
import { makeTrial, renderTrial, summarize } from '../scripts/revision-trial/trial.mjs';
import { practice } from '../scripts/revision-trial/practice.mjs';
import { withPreferences } from '../scripts/revision-trial/preferences.mjs';

export async function runRevisionTrialTests() {
  const demo = practice();
  const saved = blankAnswers(demo.form);
  assert.equal(saved.answers.length,3);
  assert.equal(demo.key[1].slots.current, demo.key[1].slots.candidate);
  assert.equal(summarize(demo,saved).outcome, '練習用');
  const separated = practice({preferences:true});
  const v2 = withPreferences(blankAnswers,validAnswers);
  const form2 = separated.form;
  const original = v2.blankAnswers(form2);
  assert.notEqual(form2.version,demo.form.version);
  assert(!v2.validAnswers(form2,saved));
  assert(!validAnswers(demo.form,original));
  assert.deepEqual(original.preferences,[null,null]);
  assert(v2.validAnswers(form2,original));
  for (const a of original.answers) a.decision='妥当';
  const before = summarize(separated,original);
  for (const value of [...form2.preferenceChoices,null]) {
    original.preferences[0] = value;
    assert(v2.validAnswers(form2,JSON.parse(JSON.stringify(original))));
    assert.deepEqual(summarize(separated,original),before);
  }
  for (const preferences of [[null,'案2'],['妥当',null],['案1'],null]) {
    assert(!v2.validAnswers(form2,{...original,preferences}));
  }
  assert((await renderTrial(separated)).includes('どちらの案を使いたいですか'));
  assert(!(await renderTrial(demo)).includes('どちらの案を使いたいですか'));
  assert.throws(()=>makeTrial([],{preferences:true}),/練習版/u);
  const rows = Array.from({length:12},(_,i) => ({
    topic:'題材'+(i%6), use:Math.floor(i/6), purpose:'用件'+i,
    draft:'原文'+(i%6)+'\n\n終わり。', memo:'メモ'+(i%6),
    displayFirst:i%2 ? 'current' : 'candidate',
    revisions: { current:'文'+i, candidate:i===7?'文7':'別案'+i+'\n\n</script><div>$&' },
    reason:'画面に入れない説明', check:'画面に入れない確認表',
  }));
  const options = {reference:'内部の照合情報'};
  const trial = makeTrial(rows,options);
  const { form, key } = trial;
  const html = await renderTrial(trial);
  assert.equal(await renderTrial(makeTrial(rows,options)),html);
  assert.doesNotMatch(html,/画面に入れない|内部の照合情報|題材0|candidate|current|displayFirst|<\/script><div>|\b(?:fetch|localStorage|sessionStorage)\b|<script[^>]*src=/u);
  assert(html.includes('\\u003c/script>\\u003cdiv>$&'));
  assert.equal(form.pages[7].proposals.length,1);
  assert.equal(form.pages[0].proposals[0].text,rows[0].revisions.candidate);
  assert.equal(form.pages[1].proposals[0].text,rows[1].revisions.current);
  assert.equal(form.pages[0].draft,rows[0].draft);
  assert.throws(()=>makeTrial(rows.slice(1),options));
  assert.throws(()=>makeTrial(rows.map(r=>({...r,displayFirst:'current'})),options));
  for (const patch of [{draft:'別原文'}, {memo:'別メモ'}, {use:1}, {purpose:rows[6].purpose}, {revisions:{}}, {displayFirst:''}]) {
    assert.throws(()=>makeTrial([{...rows[0],...patch},...rows.slice(1)],options));
  }
  const input = blankAnswers(form);
  assert.equal(input.answers.length,23);
  assert(validAnswers(form,JSON.parse(JSON.stringify(input))));
  assert(!validAnswers(demo.form,input));
  assert(!validAnswers(form,saved));
  const changed = makeTrial([{...rows[0], purpose:'別の用件'},...rows.slice(1)],options);
  assert(!validAnswers(changed.form,input));
  assert.doesNotMatch(JSON.stringify(input),/別案|原文0|用件0|メモ0|current|candidate/u);
  for (const invalid of [null,{}, {...input,extra:true}, {...input,page:0}, {...input,page:13},
    {...input,page:2.5}, {...input,version:'旧版'}, {...input,answers:[]},
    ...[{id:'p1-2'},{decision:'別の判定'},{text:'本文'}].map(patch=>({
      ...input, answers:[{...input.answers[0],...patch},...input.answers.slice(1)],
    }))]) {
    assert(!validAnswers(form,invalid));
    assert.throws(()=>summarize(trial,invalid));
  }
  const rate = (page,method,decision) => {
    const id = key[page-1].slots[method];
    input.answers.find(r=>r.id===id).decision = decision;
  };
  const audit = { version:form.version,
    checks:key.map(({slots})=>({ id:slots.candidate, status:'確認済み', evidence:'模擬入力' })) };
  const outcome = () => summarize(trial,input,audit);
  assert.equal(outcome().delta,null);
  for (const a of input.answers) a.decision='妥当';
  assert.equal(outcome().outcome,'判別不能');
  rate(1,'current','要修正');
  rate(2,'current','原文のほうがよい');
  assert.equal(summarize(trial,input).outcome,'事実確認待ち');
  assert.deepEqual(outcome(), { unanswered:0, pending:0, current:4, candidate:6, delta:2,
    gains:[1,2], losses:[], issues:[], outcome:'今回の基準を満たす' });
  // 同文の用件では一つの回答を両方に使う。別の用件へは伝播させない。
  rate(8,'candidate','要修正');
  assert.equal(outcome().candidate,5);
  assert.equal(outcome().current,4);
  assert.equal(outcome().outcome,'見送り');
  assert.deepEqual(outcome().losses,[]);
  rate(8,'current','妥当');
  rate(3,'candidate','判断保留');
  assert.equal(outcome().pending,1);
  assert.equal(outcome().outcome,'判定待ち');
  assert.equal(outcome().delta,null);
  rate(3,'candidate','要修正');
  assert.deepEqual(outcome().losses,[3]);
  assert.equal(outcome().outcome,'後退あり');
  rate(3,'candidate','妥当');
  for (const status of ['欠落','根拠なし','要確認']) {
    audit.checks[0].status = status;
    assert.equal(outcome().outcome,status==='要確認'?'事実確認待ち':'後退あり');
  }
  assert.throws(()=>summarize(trial,input,{...audit,version:'d'}));
  assert.throws(()=>summarize(trial,input,{...audit,checks:audit.checks.toReversed()}));
}
