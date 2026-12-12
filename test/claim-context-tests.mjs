import assert from 'node:assert/strict';
import { allRules, lintText } from '../src/index.mjs';

const decorations = [
  value => value,
  value => `**${value}**`,
  value => `*${value}*`,
  value => `~~${value}~~`,
  value => `[${value}](https://example.invalid/check)`,
  value => `**[${value}](https://example.invalid/check)**`,
];

function findingsFor(ruleId, text, options = {}) {
  return lintText(text, {
    filePath: '<claim-context-test>',
    config: { rules: Object.fromEntries(allRules.map(rule => [
      rule.id, rule.id === ruleId ? ['warning', options] : false,
    ])) },
  }).messages;
}

export function runClaimContextTests() {
  let assertions = 0;
  const check = (ruleId, text, terms, options) => {
    const actual = findingsFor(ruleId, text, options);
    assert.deepEqual(actual.map(item => text.slice(item.index, item.index + item.length)), terms, text);
    assertions += 1;
    return actual;
  };

  // Independent synthetic examples: no article text or personal data.
  for (const decorate of decorations) {
    check('deadline-missing', `監査メモは、自らを${decorate('改善する')}システムの挙動を記録した。`, []);
    check('absolute-claim', `検証装置は入力を${decorate('完全に')}自動処理する段階には未達としている。`, []);
    check('absolute-claim', `この手順で照合が${decorate('必ず')}成功するともしていない。`, []);

    const action = `確認用😀\n当社は自らを${decorate('改善する')}システムを${decorate('整備する')}。`;
    const [finding] = check('deadline-missing', action, ['整備する']);
    assert.equal(finding.index, action.indexOf('整備する'));
    assert.equal(finding.line, 2);
    assert.equal(finding.column, action.indexOf('整備する') - action.indexOf('\n'));
    assertions += 3;

    const claims = `検証装置は入力を${decorate('完全に')}自動処理する段階には未達としているが、照合は${decorate('必ず')}成功する。`;
    const [claim] = check('absolute-claim', claims, ['必ず']);
    assert.equal(claim.index, claims.indexOf('必ず'));
    assertions += 1;
  }

  check('deadline-missing', '当社は、監査で指摘された課題に向き合いながら自らを改善する。', ['改善する']);
  check('deadline-missing', '当社は、監査で指摘された課題に向き合いながら自らを改善する予定です。', ['改善する']);
  check('deadline-missing', '当社は、利用者向けの案内を改善するシステムを整備する。', ['改善する', '整備する']);
  check('deadline-missing', '監査メモは、自らを改善する`注`システムの挙動を記録した。', ['改善する']);
  check('deadline-missing', '監査メモは、自らを改善するシステムの挙動を記録した。', ['改善する'], {
    selfImprovementBeforePatterns: [],
  });

  check('absolute-claim', '検証装置は入力を完全に自動処理する段階に到達している。', ['完全に']);
  // 短い二重否定は従来のnegatedAbsoluteExclusionsも拾うため、新しい除外だけを検証する。
  check('absolute-claim', '検証装置は入力を完全に自動処理する段階には未達ではない。', ['完全に'], {
    negatedAbsoluteExclusions: [],
  });
  check('absolute-claim', '検証装置は完全に定型入力の受付処理を自動化する段階には未達ではない。', ['完全に']);
  check('absolute-claim', '検証装置は入力を完全に自動処理する段階には未達との説明は誤りだ。', ['完全に']);
  check('absolute-claim', '検証装置は入力を完全に自動処理する。次の段階には未達としている。', ['完全に']);
  check('absolute-claim', '検証装置は入力を完全に自動処理し、別の段階には未達としている。', ['完全に']);
  check('absolute-claim', '検証装置は入力を完全に自動処理する段階には`注`未達としている。', ['完全に']);
  check('absolute-claim', '検証装置は入力を完全に自動処理する段階には未達としている。', ['完全に'], {
    localNegatedClaimExclusions: [],
  });
  check('absolute-claim', 'この手順で照合が必ず成功する。', ['必ず']);
  check('absolute-claim', 'この手順で照合が必ず成功するともしていない。', ['必ず'], {
    localNegatedClaimExclusions: [],
  });
  const earlier = '必ず照合が成功し担当者は必ず承認するともしていない。';
  const [firstClaim] = check('absolute-claim', earlier, ['必ず']);
  assert.equal(firstClaim.index, 0, 'A later negated claim must not suppress the earlier claim');
  assertions += 1;
  check('absolute-claim', '照合は必ず成功し、担当者が承認するともしていない。', ['必ず']);
  check('absolute-claim', '照合は必ず成功する。担当者が承認するともしていない。', ['必ず']);
  check('absolute-claim', '照合が必ず成功する`注`ともしていない。', ['必ず']);
  check('absolute-claim', `検証装置は完全に${'手順'.repeat(35)}する段階には未達としている。`, ['完全に']);

  // 表示用の値だけを除外し、同じ文に残る保証の原文位置も確かめる。
  for (const decorate of decorations) {
    check('absolute-claim', `印刷前に${decorate('表示倍率')}を${decorate('100%')}${decorate('に設定')}した。`, []);
    check('absolute-claim', `グラフの${decorate('縦軸の上限')}を${decorate('１００％')}に変更した。`, []);
    const mixed = `校正用😀\n表示倍率を${decorate('100%')}に戻せば、かすれた文字も${decorate('100%')}読み取れる。`;
    const [guarantee] = check('absolute-claim', mixed, ['100%']);
    assert.equal(guarantee.index, mixed.lastIndexOf('100%'));
    assert.equal(guarantee.line, 2);
    assert.equal(guarantee.column, guarantee.index - mixed.indexOf('\n'));
    assertions += 3;
  }
  for (const text of [
    '初期値が１００％の項目だけを一覧にした。',
    '校正刷りには充電表示が100%の画面を載せた。',
    'グラフの縦軸は下限を0%、上限を１００％に設定した。',
    '図の横軸の最小値を 20%、最大値を 100% に設定した。',
    '横軸の目盛りを0%から１００％まで十等分した。',
    '目盛りの右端にある数値は１００％です。',
    '表示欄には達成率の上限値として「100%」と入力する。',
    '縦軸の目盛りを 0% から 100% まで振った。',
    'ブラウザのズーム倍率を「100%」に設定した。',
    '表示倍率は100%で、今回の回収率（8枚中8枚）は100%だった。',
  ]) check('absolute-claim', text, []);
  for (const text of [
    'この設定なら資料の判読率は100%です。',
    '画面の表示倍率は100%を保証する。',
    '設定画面を開けば100%問題を解決できる。',
    '目盛りが示す成功率は100%です。',
    'ズームを活用すると誤記を100%発見できる。',
    '初期値を記入すると合格率が100%になる。',
    '設定欄にある上限は100%に設定した。',
    'この設定で処理完了率は100%に達します。',
    'グラフでは次期の成功率を100%に設定している。',
    '来期の市場の拡大率は100%です。',
    '表示倍率を変えれば100%の利用者が読める。',
    '表示倍率は別途決める。100%である。',
  ]) check('absolute-claim', text, ['100%']);
  for (const barrier of ['`注`', '<!-- 注 -->']) {
    check('absolute-claim', `表示倍率を${barrier}100%に戻す。`, ['100%']);
    check('absolute-claim', `表示倍率は100%${barrier}正確だ。`, ['100%']);
  }
  const beforeSetting = '見本と100%一致するので、印刷倍率を100%に設定してください。';
  const [copyClaim] = check('absolute-claim', beforeSetting, ['100%']);
  assert.equal(copyClaim.index, beforeSetting.indexOf('100%'));
  assertions += 1;
  check('absolute-claim', '表示倍率を100%に戻す。', ['100%'], { ignoreDisplayPercentages: false });
  check('absolute-claim', '回答者は8人中8人で、回答率は100%だった。', [], { ignoreDisplayPercentages: false });

  // 同じ段落・同じ文にある別の断定まで実績や義務の除外で消さない。
  for (const decorate of decorations) {
    const report = `照合結果😀\n6件${decorate('すべて')}が記録と一致したので、次も${decorate('すべて')}成功する。`;
    const [future] = check('absolute-claim', report, ['すべて']);
    assert.equal(future.index, report.lastIndexOf('すべて'));
    assert.equal(future.line, 2);
    assert.equal(future.column, future.index - report.indexOf('\n'));
    assertions += 3;
    check('absolute-claim', `次も${decorate('100%')}成功すると考えたが、6件すべてが記録と一致したにすぎない。`, ['100%']);
    check('absolute-claim', `申請時は${decorate('必ず')}理由を添えるが、審査には${decorate('確実に')}通る。`, ['確実に']);
    check('absolute-claim', `この講座で成績は${decorate('必ず')}上がるが、希望者全員が入れるとは限らない。`, ['必ず']);
  }
  check('absolute-claim', '設備は必ず、すぐに直す必要はない。', []);
  check('absolute-claim', '申請時は必ず記録を残す。', ['必ず'], { operationalRequirementExclusions: [] });
  check('absolute-claim', '社内基準では必ず記録し、次も100%成功する。', [], {
    operationalRequirementExclusions: ['社内基準'],
  });
  check('absolute-claim', '報告書は必ず`控え`保存する。', ['必ず']);
  check('absolute-claim', '初回の5件が完全に<!-- 注 -->一致した。', ['完全に']);

  for (const decorate of decorations) {
    const task = `補足😀\n支援室は週末までに名簿を配り、${decorate('調整課')}は新入生の相談会を実施する。`;
    const [finding] = check('deadline-missing', task, ['実施する']);
    assert.equal(finding.index, task.indexOf('実施する'));
    assert.equal(finding.column, finding.index - task.indexOf('\n'));
    assertions += 2;
    check('deadline-missing', `支援室は名簿を配り、${decorate('調整課')}は週末までに相談会を実施する。`, []);
    for (const rate of ['100%', '１００％', '100％', '１００%']) {
      const pct = decorate(rate);
      check('absolute-claim', `この手順なら${pct}成功する。`, [rate]);
      check('absolute-claim', `対象は9人中9人で、回答率は${pct}だった。`, []);
      check('absolute-claim', `縦軸の上限を${pct}に指定した。`, []);
      check('absolute-claim', `材料費を${pct}負担した。`, []);
      check('absolute-claim', `ほぼ${pct}終わった。`, []);
      check('absolute-claim', `合計が${pct}未満だった。`, []);
      check('absolute-claim', `差は0.${pct}だ。`, []);
      check('absolute-claim', `前期の１${pct}に達した。`, []);
    }
  }
  check('absolute-claim', '契約100％達成を願う。', [], { ignoreApproximatePercentages: false });
  check('absolute-claim', 'ほぼ100％正しい。', ['100％'], { ignoreApproximatePercentages: false });
  check('absolute-claim', '成功率は100％だ。', [], { terms: ['100%'] });
  check('absolute-claim', '約`断片`100％正しい。', ['100％']);
  check('absolute-claim', '100％<!-- 区切り -->負担した。', ['100％']);
  check('deadline-missing', '支援室は週末までに名簿を配り、**調整課**は相談会を実施する。', [], {
    deadlinePatterns: ['週末'],
  });

  // 過去の照合、主張の否定、語への言及を別の主張まで広げない。
  for (const decorate of decorations) {
    check('absolute-claim', `測定した8項目の値は${decorate('全て')}原資料と一致した。`, []);
    check('absolute-claim', `先頭の32行は${decorate('完全に')}同じだった。`, []);
    check('absolute-claim', `24行を比較し、相違は${decorate('一切')}見つからなかった。`, []);
    check('absolute-claim', `8個を${decorate('すべて')}再現できたが、次も${decorate('必ず')}成功する。`, ['必ず']);
    check('absolute-claim', `再試験で差が${decorate('必ず')}出るとは言えない。`, []);
    check('absolute-claim', `初回の誤差を${decorate('完全に')}は解消できなかった。`, []);
    check('absolute-claim', `次回の一致率が${decorate('１００%')}になる保証はない。`, []);
    check('absolute-claim', `「${decorate('万能')}」の初出箇所を確認した。`, []);
    check('absolute-claim', `「${decorate('確実に')}」という副詞の用法を調べた。`, []);
    const revised = `校正😀\n「${decorate('必ず')}」という表現を削ったが、${decorate('必ず')}実現すると信じる。`;
    const [remaining] = check('absolute-claim', revised, ['必ず']);
    assert.equal(remaining.index, revised.lastIndexOf('必ず'));
    assertions += 1;

    check('absolute-claim', `この図では${decorate('100％')}を縦軸の上限とした。`, []);
    check('absolute-claim', `横軸の目盛りは最小値の10%から${decorate('１００％')}までです。`, []);
    check('absolute-claim', `図版の拡大率は${decorate('100%')}のままだ。`, []);
    check('absolute-claim', `完了画面には「${decorate('100%')}」と表示された。`, []);
    check('absolute-claim', `画面には「${decorate('100%')}」と表示されることを保証する。`, ['100%']);
  }

  for (const barrier of ['`注`', '<!-- 注 -->']) {
    check('absolute-claim', `32行は${barrier}完全に同じだった。`, ['完全に']);
    check('absolute-claim', `差は必ず出る${barrier}とは言えない。`, ['必ず']);
    check('absolute-claim', `「絶対に」${barrier}という表現を削った。`, ['絶対に']);
    check('absolute-claim', `この図では100%${barrier}を縦軸の上限とした。`, ['100%']);
  }
  check('absolute-claim', '先頭の32行は完全に同じだった。', ['完全に'], { ignoreReportedComparisons: false });
  check('absolute-claim', '次も必ず成功するとは言えない。', ['必ず'], { localNegatedClaimExclusions: [] });
  check('absolute-claim', '「万能」の初出を調べた。', ['万能'], { ignoreMentionedTerms: false });
  check('absolute-claim', '100%を縦軸の上限に設定した。', ['100%'], { ignoreDisplayPercentages: false });
  check('absolute-claim', '「必ず成功する」と言い切った。', ['必ず']);
  check('absolute-claim', '必ず成功するとは言えないわけがない。', ['必ず']);
  check('absolute-claim', '市場の拡大率は100%である。', ['100%']);
  check('absolute-claim', '今後も結果は完全に同じになる。', ['完全に']);
  return assertions;
}
