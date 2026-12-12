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
    const forecast = `試算😀\r\n照合した6件はすべて同じだったが、次回の6件は${decorate('すべて')}${decorate('同じ')}になる。`;
    const [item] = check('absolute-claim', forecast, ['すべて']);
    assert.equal(item.index, forecast.lastIndexOf('すべて'));
    assert.equal(item.line, 2);
    assert.equal(item.column, item.index - forecast.indexOf('\n'));
    assert.doesNotMatch(item.excerpt, /example\.invalid/u);
    assertions += 4;
    check('absolute-claim', `次回も画像は${decorate('全て')}${decorate('同じ')}幅になる。`, []);
    check('absolute-claim', `前の6件は${decorate('すべて')}同じだった。`, []);
  }
  const sameResult = '次回の6件はすべて同じになる。';
  check('absolute-claim', sameResult, ['すべて']);
  check('absolute-claim', sameResult, [], { technicalSpecificationExclusions: ['同じになる'] });
  check('absolute-claim', '次回の6件はすべて同じ幅になる。', ['すべて'], { technicalSpecificationExclusions: [] });
  for (const text of [
    '照合した6件はすべて同じだった。',
    '次回の6件はすべて同じ幅になる。',
    '規格により次回の6件はすべて同じになる。',
    'この配置なら幅はすべて同じになる。',
    'この規則では値がすべて同じになる。',
    '集計方式を変更すると、計算結果がすべて同じになる。',
    '次の試験では全て同じ成績になるとは限らない。',
    '授業で全て同じ成績になる可能性がある。',
    '次回の6件はすべて同じになるかを調べる。',
    '次回の6件はすべて同じになる`注`かどうかを確認する。',
  ]) check('absolute-claim', text, []);
  check('absolute-claim', '次の試験で得点は全て同じになります。', ['全て']);
  check('absolute-claim', '今年の実験の結果は、すべて同じになる。', ['すべて']);
  check('absolute-claim', '次の試験で全て同じ成績になると保証する。', ['全て']);
  const widthFirst = 'すべて同じ幅になるが、次回の6件はすべて同じになる。';
  const [laterForecast] = check('absolute-claim', widthFirst, ['すべて']);
  assert.equal(laterForecast.index, widthFirst.lastIndexOf('すべて'));
  const resultFirst = '次回の6件はすべて同じになるが、幅も全て同じになる。';
  const [earlierForecast] = check('absolute-claim', resultFirst, ['すべて']);
  assert.equal(earlierForecast.index, resultFirst.indexOf('すべて'));
  assertions += 2;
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
  // 予測に続く別の作業の否定と、予測そのものの否定を区別する。
  const course = 'この講座で成績は必ず上がり、別の教材を買う必要はありません。';
  check('absolute-claim', course, ['必ず']);
  check('absolute-claim', '費用は必ず下がり、予算の見直しの必要はない。', ['必ず']);
  check('absolute-claim', '精度は必ず上がり、コストは一定ではない。', ['必ず']);
  check('absolute-claim', 'これで必ず成績が上がり, 参考書を買う必要はない。', ['必ず']);
  for (const decorate of decorations) {
    const prediction = `予測😀\r\n評価は${decorate('必ず')}${decorate('上がり')}、必ず昇進するとは限らない。`;
    const [item] = check('absolute-claim', prediction, ['必ず']);
    assert.equal(item.index, prediction.indexOf('必ず'));
    assert.equal(item.length, 2);
    assert.equal(item.line, 2);
    assert.equal(item.column, item.index - prediction.indexOf('\n'));
    assert.doesNotMatch(item.excerpt, /example\.invalid/u);
    assertions += 5;
    check('absolute-claim', `成績は必ず上がり、別の教材を買う${decorate('必要はありません')}。`, ['必ず']);
    check('absolute-claim', `この講座で成績が${decorate('必ず')}上がるとは限らない。`, []);
  }
  for (const text of [
    'この講座で成績が必ず上がり、合格するとは限らない。',
    '講義で関心が必ず高まり、理解も深まるとは限らない。',
    '照明を替えれば視認性は必ず上がり、事故率も下がるというわけではない。',
    '成績が必ず上がり、合格につながるとまで言う必要はない。',
    '成績が必ず上がり、合格するという説明を信じる必要はない。',
    '成績が必ず上がり、必ず合格するというわけではない。',
    '成績は必ずしも上がり、授業料の免除を受けられるわけではない。',
    '成績が必ず上がり、合格すると保証する必要はありません。',
    '必ず階段を上がり、三階で受付を済ませる必要はありません。',
    '入口では必ず立ち止まり、係員に声を掛ける必要はない。',
    '荷台から必ず下がり、止まる必要はない。',
    '成績はほぼ必ず上がり、別の教材を買う必要はありません。',
    '成績は必ず上`補足`がり、別の教材を買う必要はない。',
    '成績は必ず上がり、別の教材を買う<!-- 注 -->必要はない。',
    '> この講座で成績は必ず上がり、別の教材を買う必要はありません。',
  ]) check('absolute-claim', text, []);
  check('absolute-claim', course, [], { exclusionPatterns: ['^必ず.*必要はありません'] });
  check('absolute-claim', course, [], { contextExclusionPatterns: ['講座'] });
  check('absolute-claim', '成績が必ず上がるとは限らない。', ['必ず'], { exclusionPatterns: [] });
  check('absolute-claim', '申請時は必ず記録を残す。', ['必ず'], { operationalRequirementExclusions: [] });
  // 本人確認を行う手順と、確認の成功や受験結果の保証を分ける。
  const identity = '受験時には必ず本人確認を行う。';
  check('absolute-claim', identity, []);
  check('absolute-claim', identity, ['必ず'], { operationalRequirementExclusions: [] });
  check('absolute-claim', identity, ['必ず'], { operationalRequirementExclusions: ['別の義務'] });
  for (const decorate of decorations) {
    const procedure = `受験時には${decorate('必ず')}${decorate('本人確認')}を${decorate('行う')}`;
    const after = `案内😀\r\n${procedure}。申し込めば必ず合格する。`;
    const before = `申し込めば必ず合格するが、${procedure}。`;
    for (const text of [before, after]) {
      const [promise] = check('absolute-claim', text, ['必ず']);
      const start = text.indexOf('必ず合格');
      assert.equal(promise.index, start);
      assert.equal(promise.line, text === before ? 1 : 2);
      assert.equal(promise.column, start - text.lastIndexOf('\n', start));
      assert.doesNotMatch(promise.excerpt, /example\.invalid/u);
      assertions += 4;
    }
    const oneSentence = `受験時は、必ず${decorate('本人確認')}を行い、申し込めば必ず合格する。`;
    const [second] = check('absolute-claim', oneSentence, ['必ず']);
    assert.equal(second.index, oneSentence.lastIndexOf('必ず'));
    assertions++;
  }
  for (const text of [
    '受験時には必ず本人確認を行ってください。',
    '利用を再開する際は担当者が必ず本人確認を実施すること。',
    '申込時には必ず本人確認を行うが、合格するとは限らない。',
    '契約するときは必ず本人確認を行う',
  ]) check('absolute-claim', text, []);
  for (const text of [
    '受験時には必ず本人確認を行える。',
    '受験時には必ず本人確認を行うことができる。',
    '受験時には必ず本人確認を行うと約束する。',
    '受験時には必ず本人確認が完了する。',
    '受験時には必ず本人確認を実施できる。',
    '受験時には必ず本人確認を通過する。',
    '受験時には必ず合格し、本人確認を行う。',
    '受験時には必ず本`人`確認を行う。',
    '受験時には必ず本人確認を行う<!-- 区切り -->ことができる。',
    '受験時には受付を済ませる。必ず本人確認を行う。',
  ]) check('absolute-claim', text, ['必ず']);
  check('absolute-claim', '社内基準では必ず記録し、次も100%成功する。', [], {
    operationalRequirementExclusions: ['社内基準'],
  });
  check('absolute-claim', '報告書は必ず`控え`保存する。', ['必ず']);
  check('absolute-claim', '初回の5件が完全に<!-- 注 -->一致した。', ['完全に']);

  // 「決め、」で担当部署が替わった場合に限り、前後の作業の期限を分ける。
  for (const decorate of decorations) {
    const decision = `会議録😀\n支援室は週末までに会場を決め、${decorate('広報課')}は新入生の相談会を実施する。`;
    const [later] = check('deadline-missing', decision, ['実施する']);
    assert.equal(later.index, decision.indexOf('実施する'));
    assert.equal(later.line, 2);
    assert.equal(later.column, later.index - decision.indexOf('\n'));
    assertions += 3;
    check('deadline-missing', decision, [], { deadlinePatterns: ['週末'] });
    check('deadline-missing', `支援室は週末までに会場を決め、${decorate('広報課')}は月末までに相談会を実施する。`, []);
    check('deadline-missing', `${decorate('支援室')}は週末までに会場を決め、支援室は新入生の相談会を実施する。`, []);
  }
  check('deadline-missing', '審査室が今月中に費用を決め、[本社の経理部](https://example.invalid/team)は手順を検討する。', ['検討する']);
  check('deadline-missing', '企画課は説明会を実施すると決め、広報課が週末までに会場を整備する。', ['実施する']);
  check('deadline-missing', '支援室は週末までに会場を決め、自動車部が利用計画を検討する。', ['検討する']);
  check('deadline-missing', '企画課は翌日までに説明会を実施すると決め、広報課が週末までに会場を整備する。', []);
  check('deadline-missing', '支援室は週末までに会場を決め、広報課が翌日までに相談会を実施する。', []);
  check('deadline-missing', '事務局は受け付けた翌日までに登録内容の確認を実施する。', []);
  check('deadline-missing', '事務局は「翌日までに」の記載を検討する。', ['検討する']);
  check('deadline-missing', '事務局は翌日までの予約分の返金に対応する。', ['対応する']);
  check('deadline-missing', '事務局は翌日までに受け取った申込書の確認を実施する。', ['実施する']);
  check('deadline-missing', '事務局は翌日までに申込書の確認を実施する。', ['実施する'], { deadlinePatterns: ['月末'] });
  check('deadline-missing', '市は今期から街路灯を整備すると決め、環境課が月内に住民に知らせる。', []);
  check('deadline-missing', '市は月内に対象を決め、環境課は来年度から街路灯を整備する。', []);
  check('deadline-missing', '市は2028年から街路灯の一斉点検を実施する。', []);
  check('deadline-missing', '市は2028年度から街路灯の一斉点検を実施する。', []);
  check('deadline-missing', '市は来期からの新基準への対応を検討する。', ['検討する']);
  check('deadline-missing', '市は来年度からの新基準への対応を検討する。', ['検討する']);
  check('deadline-missing', '市は点検の開始を「今期から」とする案を検討する。', ['検討する']);
  check('deadline-missing', '市は今年度から始めた点検の手順を改善する。', ['改善する']);
  check('deadline-missing', '市は来期から始まる点検の手順を改善する。', ['改善する']);
  for (const text of [
    '支援室は週末までに会場を決め、教室の利用方法を検討する。',
    '支援室は週末までに会場を決め、相談会は校内で実施する。',
    '支援室は週末までに会場を決め、同室が案内を実施する。',
    '支援室は週末までに会場を決め、支援室の担当者が案内を実施する。',
    '支援室は週末までに会場を決め、一部は校内で実施する。',
    '支援室は週末までに会場を決め、会議室では参加者への説明を実施する。',
    '支援室は週末までに会場を決め、教室は利用者の希望に沿って整備する。',
    '支援室は週末までに会場を決め、広報課は相談会を実施する予定はない。',
    '支援室は週末までに会場を決め、`別件`広報課は相談会を実施する。',
    '支援室は週末までに会場を決め、広<!-- 注 -->報課は相談会を実施する。',
    '今週中に対応が必要なため、総務課は窓口での相談会を実施する。',
  ]) check('deadline-missing', text, []);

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

      const achieved = `実績😀\r\n今期は目標を${pct}達成したので、来期も目標を${pct}${decorate('達成')}できると保証する。`;
      const [promise] = check('absolute-claim', achieved, [rate]);
      assert.equal(promise.index, achieved.lastIndexOf(rate));
      assert.equal(promise.length, rate.length);
      assert.equal(promise.line, 2);
      assert.equal(promise.column, promise.index - achieved.indexOf('\n'));
      assert.doesNotMatch(promise.excerpt, /example\.invalid/u);
      assertions += 5;
      check('absolute-claim', `来期は目標を${pct}達成することを${decorate('保証します')}。`, [rate]);
      check('absolute-claim', `今期は目標を${pct}達成した。`, []);
      check('absolute-claim', `目標を${pct}達成できるという保証はない。`, []);
    }
  }
  const promiseFirst = '来期も目標を100%達成できると保証するが、今期も100%達成した。';
  const [first] = check('absolute-claim', promiseFirst, ['100%']);
  assert.equal(first.index, promiseFirst.indexOf('100%'));
  assertions += 1;
  check('absolute-claim', '来期の目標を100%達成できると保証する', ['100%']);
  check('absolute-claim', '計画の100%達成を保証いたします。', ['100%']);
  check('absolute-claim', '計画を100%達成すると保証した。', ['100%']);
  check('absolute-claim', '前半の目標の100%達成を保証する。後半も100%達成すると保証する。', ['100%', '100%']);
  for (const text of [
    '来期の目標は100%達成することだ。',
    '来期も目標を100%達成する。',
    '目標を100%達成したと保証する。',
    '目標の100%達成を保証しない。',
    '来期も目標を100%達成できると保証するものではありません。',
    '来期も目標を100%達成できると保証するとは言えない。',
    '目標を100%達成すると保証しますか。',
    '「100%達成できると保証する」という表現を見直した。',
    '「100%達成できると保証する。」という表現を見直した。',
    '> 目標を100%達成できると保証する。',
    '<!-- nihongo-slopless-disable-next-line absolute-claim -->\n目標を100%達成できると保証する。',
    '目標を100%達成したが、翌期の支援を保証する。',
    '目標を100%達成した。別の計画の実現を保証する。',
    '目標を100%達成できると`注`保証する。',
    '目標を100%達成できると保証する<!-- 補足 -->わけではない。',
    '目標を100%達成できると<!-- 注 -->保証する。',
    '材料費を100%負担すると保証します。',
    '目標をほぼ100%達成できると保証する。',
  ]) check('absolute-claim', text, []);
  check('absolute-claim', '今期は目標を100%達成した。', ['100%'], { numericMeasureExclusions: [] });
  check('absolute-claim', '目標を100%達成できると保証する。', [], { numericMeasureExclusions: ['^100%達成'] });
  check('absolute-claim', '目標を**100%**達成できると保証する。', [], { numericMeasureExclusions: ['^100%達成'] });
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
