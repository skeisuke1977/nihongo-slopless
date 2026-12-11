import assert from 'node:assert/strict';
import { allRules, lintText } from '../src/index.mjs';

const decorations = [
  value => value,
  value => `**${value}**`,
  value => `*${value}*`,
  value => `~~${value}~~`,
  value => `[${value}](https://example.invalid/context)`,
  value => `**[${value}](https://example.invalid/context)**`,
];

function checker(ruleId) {
  let assertions = 0;
  return {
    check(text, terms, options = {}) {
      const actual = lintText(text, {
        filePath: '<partial-conditional-context-test>',
        config: { rules: Object.fromEntries(allRules.map(rule => [
          rule.id, rule.id === ruleId ? ['warning', options] : false,
        ])) },
      }).messages;
      assert.deepEqual(actual.map(item => text.slice(item.index, item.index + item.length)), terms, text);
      assertions += 1;
      return actual;
    },
    position(finding, text, term) {
      const index = text.indexOf(term);
      assert.equal(finding.index, index);
      assert.equal(finding.line, text.slice(0, index).split('\n').length);
      assert.equal(finding.column, index - text.lastIndexOf('\n', index - 1));
      assertions += 3;
    },
    count: () => assertions,
  };
}

export function runPartialNegationTests() {
  const test = checker('absolute-claim');
  // Independent synthetic examples; private article text is not a test fixture.
  for (const decorate of decorations) {
    for (const term of ['すべて', '全て']) {
      test.check(`${decorate(term)}を一度に交換しなくても、必要な部品だけ取り替えられる。`, []);
      test.check(`${term}を${decorate('一括で交換しなくても')}、必要な部品だけ取り替えられる。`, []);
    }
    const mixed = `確認用😀\n${decorate('すべて')}を一度に交換しなくても、作業は${decorate('必ず')}成功する。`;
    const [finding] = test.check(mixed, ['必ず']);
    test.position(finding, mixed, '必ず');
  }

  test.check('全てを作り直さなくても、古い筐体を再利用できる。', []);
  test.check('すべてを最初からやり直さなくても、保存済みの箇所から再開できる。', []);
  test.check('すべてをまとめて取り替えなくても、電源だけを修理できる。', []);
  test.check('全てを交換しなくても, 必要な部品だけ取り替えられる。', []);
  test.check('すべてを一度に交換する。', ['すべて']);
  test.check('この手順ですべての不備を解消できる。', ['すべて']);
  test.check('すべてを一度に交換し検品しなくても、装置は動く。', ['すべて']);
  test.check('すべてを一度に交換し、検品しなくても装置は動く。', ['すべて']);
  test.check('すべてを一度に交換する。検品しなくても装置は動く。', ['すべて']);
  test.check('すべてを一度に交換しなくてもらうのは困る。', ['すべて']);
  test.check('すべてを一度に交換しなくても', ['すべて']);
  test.check('すべてを一度に交換しなくても、必要な部品だけ取り替えられる。', ['すべて'], {
    localNegatedClaimExclusions: [],
  });
  for (const barrier of ['`注`', '<!-- 注 -->']) {
    test.check(`すべてを一度に交換し${barrier}なくても、装置は動く。`, ['すべて']);
    test.check(`すべてを一度に交換しなくても${barrier}、装置は動く。`, ['すべて']);
  }
  const earlier = '必ず成功するので全てを一度に交換しなくても、必要な部品だけ取り替えられる。';
  const [finding] = test.check(earlier, ['必ず']);
  test.position(finding, earlier, '必ず');
  return test.count();
}

export function runConditionalClauseTests() {
  const test = checker('deadline-missing');
  for (const decorate of decorations) {
    for (const noun of ['とき', '時', '場合']) {
      for (const particle of ['', 'に', 'は', 'には']) {
        test.check(`担当者が申請手続きを${decorate('進める')}${noun}${particle}、必要な添付書類を一覧で確認できる。`, []);
      }
    }
    test.check(`担当者が申請手続きを進める${decorate('とき、')}必要な添付書類を一覧で確認できる。`, []);
    const mixed = `確認用😀\n申請手続きを${decorate('進める')}とき、事務局は受付体制を${decorate('整備する')}。`;
    const [finding] = test.check(mixed, ['整備する']);
    test.position(finding, mixed, '整備する');
  }

  test.check('窓口で担当者が問い合わせに対応する場合は、受付番号を尋ねる。', []);
  test.check('担当者が申請手続きを進めるとき, 必要な添付書類を一覧で確認できる。', []);
  test.check('担当者は利用者の要望を集め、申請手続きの改善を進める。', ['進める']);
  test.check('担当者は利用者の要望を集め、申請手続きの改善を進める予定です。', ['進める']);
  test.check('窓口に寄せられた問い合わせに、事務局の担当者が対応する。', ['対応する']);
  test.check('担当者は休憩を除く3時間の資料整理に取り組む。', ['取り組む']);
  for (const suffix of ['ときが来た', '時刻を決めた', '場合分けを説明した']) {
    test.check(`担当者は利用者の要望を集め、申請手続きを進める${suffix}。`, ['進める']);
  }
  test.check('担当者が申請手続きを進めるときに必要な添付書類を確認できる。', ['進める']);
  test.check('担当者は利用者の要望を集め、申請手続きの改善を進める。ときには写しが要る。', ['進める']);
  test.check('担当者が申請手続きを進めるとき、必要な添付書類を一覧で確認できる。', ['進める'], {
    actionSuffixExclusionPatterns: [],
  });
  for (const barrier of ['`注`', '<!-- 注 -->']) {
    test.check(`担当者が申請手続きを進める${barrier}とき、必要な添付書類を確認できる。`, ['進める']);
    test.check(`担当者が申請手続きを進めるとき${barrier}、必要な添付書類を確認できる。`, ['進める']);
  }
  const earlier = '事務局は受付体制を整備するが、申請手続きを進めるとき、書類の写しが要る。';
  const [finding] = test.check(earlier, ['整備する']);
  test.position(finding, earlier, '整備する');
  return test.count();
}
