import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { blankAnswers, validAnswers } from './state.mjs';
import { preferencePanel, showPreference, withPreferences } from './preferences.mjs';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 20);
const choices = ['妥当', '要修正', '原文のほうがよい', '判断保留'];
const methods = ['current', 'candidate'];
const filled = s => typeof s === 'string' && !!s.trim();

// 配列の順は試験前に固定する。表示用データと、手順を復元する照合表を分離する。
export function makeTrial(rows, { practice = false, reference = '', preferences = false } = {}) {
  if (preferences && !practice) throw Error('好みを尋ねる設問は練習版でのみ使用できます。');
  if (!Array.isArray(rows) || !rows.length || (!practice && (rows.length !== 12 || !filled(reference)))) {
    throw Error('本試験には比較条件の識別子と12用件が必要です。');
  }
  const topics = new Map();
  const key = [];
  const pages = rows.map((r, i) => {
    const { topic, use, purpose, draft, memo, revisions, displayFirst } = r;
    if (![topic, purpose, draft, memo, ...methods.map(m => revisions?.[m])].every(filled)
        || ![0, 1].includes(use) || !methods.includes(displayFirst)) throw Error(`画面${i+1}の入力が不正です。`);
    const first = topics.get(topic);
    if (first && (first.draft !== draft || first.memo !== memo || first.purpose === purpose ||
        first.use === use || first.paired)) throw Error('同一題材の用件と原文を確認してください。');
    if (first) first.paired = true;
    else topics.set(topic, { draft, memo, purpose, use, paired: false });
    const order = displayFirst === methods[0] ? methods : methods.toReversed();
    const proposals = [];
    const slots = {};
    for (const method of order) {
      const text = revisions[method];
      if (!proposals.length || proposals[0].text !== text) {
        proposals.push({ id: `p${i+1}-${proposals.length+1}`, text });
      }
      slots[method] = proposals.at(-1).id;
    }
    key.push({ topic, use, slots });
    return { purpose, draft, memo, proposals };
  });
  if (!practice && (topics.size !== 6 || [...topics.values()].some(t => !t.paired) ||
      [0,1].some(u => rows.filter(r => r.use === u && r.displayFirst === 'current').length !== 3))) {
    throw Error('本試験の題材、用件または表示順の割り付けが不正です。');
  }
  if (preferences) {
    const schema = 'revision-practice-v2';
    const preferenceChoices = ['案1', '案2', '同じくらい', '比べにくい'];
    const version = digest({ schema, reference, pages, choices, key, preferenceChoices });
    return { form: { schema, version, pages, choices: [...choices], practice, preferenceChoices }, key };
  }
  const schema = practice ? 'revision-practice-v1' : 'revision-trial-v1';
  const version = digest({ schema, reference, pages, choices, key });
  return { form: { schema, version, pages, choices: [...choices], practice }, key };
}

export async function renderTrial({ form }) {
  const template = (await readFile(new URL('view.html', import.meta.url), 'utf8')).replaceAll('\r\n','\n');
  const show = form.schema === 'revision-practice-v2';
  const helpers = show
    ? [`const { blankAnswers, validAnswers } = (${withPreferences})(${blankAnswers},${validAnswers});`,showPreference.toString()]
    : [validAnswers.toString(), blankAnswers.toString()];
  const script = [...helpers,
    'const form = ' + JSON.stringify(form).replaceAll('<','\\u003c') + ';'].join('\n');
  // 初回用の HTML はバイト単位で再現する。新しい設問は練習版にだけ埋め込む。
  return template.replace('<!-- PREFERENCE -->', show ? preferencePanel : '')
    .replace('/* UPDATE_PREFERENCE */', show ? `
  showPreference(form, state, value => {
    state.preferences[state.page-1] = value;
    dirty = true;
    $('notice').textContent = '';
    $('alert').textContent = '';
    refresh();
  });` : '')
    .replace('/* SHOW_PREFERENCE */', show ? `
    if (p.proposals.length===2) status.textContent += '　好み　' + (state.preferences[i] ?? '未選択');` : '')
    .replace('/* FORM */', () => script);
}

// 判定データは書き換えず、手順と用件の対応を手元で復元。確認が済むまでは採否を出さない。
export function summarize({ form, key }, state, audit = null) {
  const validate = form.schema === 'revision-practice-v2' ? withPreferences(blankAnswers,validAnswers).validAnswers : validAnswers;
  if (!validate(form, state)) throw Error('版、表示位置、判定または識別子が一致しません。');
  if (audit !== null && (audit.version !== form.version || !Array.isArray(audit.checks) ||
      audit.checks.length !== key.length || !key.every(({ slots }, i) => {
        const c = audit.checks[i];
        return c?.id === slots.candidate && ['確認済み','欠落','根拠なし','要確認'].includes(c.status)
          && filled(c.evidence);
      }))) throw Error('事実の確認記録が対応していません。');
  const mapped = new Map(state.answers.map(a => [a.id, a.decision]));
  const unanswered = state.answers.filter(a => a.decision === null).length;
  const pending = state.answers.filter(a => a.decision === '判断保留').length;
  const blocked = !!(unanswered || pending);
  const gains = [], losses = [], issues = [];
  const byTopic = new Map();
  for (const [i, { topic, slots }] of key.entries()) {
    const before = mapped.get(slots.current);
    const after = mapped.get(slots.candidate);
    const rejected = d => ['要修正','原文のほうがよい'].includes(d);
    if (rejected(before) && after === '妥当') gains.push(i + 1);
    if (before === '妥当' && rejected(after)) losses.push(i + 1);
    if (['欠落','根拠なし'].includes(audit?.checks[i].status)) issues.push(i + 1);
    const pair = byTopic.get(topic) ?? { current:0, candidate:0 };
    if (before === '妥当') pair.current++;
    if (after === '妥当') pair.candidate++;
    byTopic.set(topic, pair);
  }
  const count = m => [...byTopic.values()].filter(p => p[m] === 2).length;
  const current = blocked ? null : count('current');
  const candidate = blocked ? null : count('candidate');
  const delta = blocked ? null : candidate - current;
  let outcome = '見送り';
  if (form.practice) outcome = '練習用';
  else if (losses.length || issues.length) outcome = '後退あり';
  else if (blocked) outcome = '判定待ち';
  else if (!audit || audit.checks.some(c => c.status === '要確認')) outcome = '事実確認待ち';
  else if (current >= 5) outcome = '判別不能';
  else if (delta >= 2) outcome = '今回の基準を満たす';
  return { unanswered, pending, current, candidate, delta, gains, losses, issues, outcome };
}
