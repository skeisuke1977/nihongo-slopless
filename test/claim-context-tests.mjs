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
  return assertions;
}
