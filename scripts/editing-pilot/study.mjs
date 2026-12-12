// ビルド時とブラウザーで共通の試験条件。課題は3用途を交互に並べた12組。
export const profiles = { research: '研究概要', business: '業務連絡', public: '案内文' };
export const decisions = ['直した', '確認して残した', '誤検出', '判断保留'];
export const limit = 120;
export const reading = [6, 14, 5, 11, 9, 23, 2, 3, 15, 12, 19, 4, 18, 20, 10, 13, 0, 16, 7, 1, 21, 22, 17, 8];

export function schedule(pairs) {
  // 後半の開始を5組ずらし、同じ組の2題が逆の条件になるようにする。
  return reading.map((_, i) => {
    const second = i >= 12;
    const pair = second ? (i + 5) % 12 : i;
    const { profile, tasks } = pairs[pair];
    const variant = Number(second !== (pair >= 6));
    return { profile, pair, assisted: i % 2 === 1, ...tasks[variant] };
  });
}

export function validProgress(plan, version, state, compatibleVersions = []) {
  if (state?.version !== version && !compatibleVersions.includes(state?.version)) return false;
  const { edits, reviews } = state;
  if (!Array.isArray(edits) || !Array.isArray(reviews) || edits.length > plan.length ||
      reviews.length > plan.length || (reviews.length && edits.length !== plan.length)) return false;
  return edits.every((e, i) =>
    typeof e?.text === 'string' && e.text.trim() &&
    Number.isInteger(e.seconds) && e.seconds >= 1 && e.seconds <= limit &&
    typeof e.unneeded === 'boolean' && typeof e.lost === 'boolean' &&
    (plan[i].assisted
      ? decisions.includes(e.decision) && typeof e.invented === 'boolean' && typeof e.missed === 'boolean'
      : e.decision === null && e.invented === false && e.missed === false))
    && reviews.every(r => ['yes', 'missing', 'conflict'].includes(r));
}

function median(values) {
  const a = values.toSorted((x, y) => x - y);
  return (a[a.length / 2 - 1] + a[a.length / 2]) / 2;
}

export function summarize(plan, { edits, reviews }) {
  if (edits.length !== plan.length || reviews.length !== plan.length) throw Error('未完了の課題があります。');
  const groups = Object.keys(profiles).map(profile => {
    const tasks = plan.filter(t => t.profile === profile);
    const pairs = new Set(tasks.map(t => t.pair));
    const result = { profile, usual: 0, assisted: 0, onlyUsual: 0, onlyAssisted: 0 };
    for (const pair of pairs) {
      const success = assisted => {
        const index = plan.findIndex(t => t.pair === pair && t.assisted === assisted);
        return reviews[reading.indexOf(index)] === 'yes';
      };
      const a = success(false), b = success(true);
      if (a) result.usual++;
      if (b) result.assisted++;
      if (a && !b) result.onlyUsual++;
      if (b && !a) result.onlyAssisted++;
    }
    return result;
  });
  const conditions = [false, true].map(assisted => {
    const rows = edits.filter((_, i) => plan[i].assisted === assisted);
    return {
      assisted,
      success: groups.reduce((n, g) => n + (assisted ? g.assisted : g.usual), 0),
      seconds: median(rows.map(e => e.seconds)),
      atLimit: rows.filter(e => e.seconds === limit).length,
      unneeded: rows.filter(e => e.unneeded).length,
      lost: rows.filter(e => e.lost).length,
    };
  });
  const [usual, assisted] = conditions;
  const count = fn => edits.filter(fn).length;
  return {
    groups, conditions,
    difference: assisted.success - usual.success,
    slower: assisted.seconds >= usual.seconds * 1.2,
    invented: count(e => e.invented),
    missed: count(e => e.missed),
    decisions: Object.fromEntries(decisions.map(d => [d, count(e => e.decision === d)])),
  };
}
