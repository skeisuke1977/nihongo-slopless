import assert from 'node:assert/strict';
import { allRules, lintText } from '../src/index.mjs';

export function runEvidenceContextTests() {
  let assertions = 0;
  function check(rule, text, terms, options = {}) {
    const config = { rules: Object.fromEntries(allRules.map(({ id }) => [
      id, id === rule ? ['warning', options] : false,
    ])) };
    const { messages } = lintText(text, { filePath: 'example.md', config });
    assert.deepEqual(messages.map(m => text.slice(m.index, m.index + m.length)), terms, text);
    assertions++;
    return messages;
  }

  const request = (text, terms = [], options) => check('reader-action-missing', text, terms, options);
  const basic = '参加者は期限までにご対応ください。';
  request(basic, ['ご対応ください']);
  request(basic, [], { concreteContextPatterns: ['参加'] });
  request('参加者は期限までにご対応ください。氏名を用紙に記入してください。');
  request('事前に申請書を提出してください。' + basic);
  request('事前に申請書を提出してください。\n\n' + basic, ['ご対応ください']);
  request('事前に申請書を提出してください。' + basic, ['ご対応ください'], { contextWindowChars: 0 });
  request('参加者の氏名をご確認ください。');
  request('参加方法をご確認ください。');
  request('研修の参加者をご確認ください。');
  request('参加者名簿をご確認ください。');
  request('参加者各位\r\n本日中にご対応ください。', ['ご対応ください']);
  request('参加者と申請者は早めにご対応ください。', ['ご対応ください']);
  request('参加者各位の氏名をご確認ください。');
  request('参加者への連絡をお願いします。');
  request('「参加者はご対応ください」と書いた。');
  request('> 参加者はご対応ください。');
  for (const role of ['参加者', '申請者', '予約者', '担当者', '受付担当者', '参加希望者']) {
    const s = `案内😀\r\n**[${role}](https://example.invalid/info)**の皆様はご確認ください。`;
    const [hit] = request(s, ['ご確認ください']);
    assert.equal(hit.index, s.indexOf('ご確認'));
    assert.equal(hit.line, 2);
    assert.equal(hit.column, hit.index - s.indexOf('\n'));
    assert.doesNotMatch(hit.excerpt, /example\.invalid/u);
    assertions += 4;
    request(`${role}は参加方法をご確認ください。`);
  }
  const quantity = (text, terms = [], options) => check('no-numerics-claim', text, terms, options);
  const wait = '受付の待ち時間が大幅に減少した。';
  const people = '説明会には80人が参加した。';
  for (const gap of ['', '\n', '\n\n', '\r\n\r\n', '\n## 受付\n']) {
    const s = people + gap + wait;
    const [hit] = quantity(s, ['大幅に減少']);
    assert.equal(hit.index, s.indexOf('大幅に'));
    assert.equal(hit.line, s.split('\n').length);
    assert.equal(hit.column, hit.index - s.lastIndexOf('\n'));
    assertions += 3;
  }
  quantity(wait + '平均30分から10分になった。');
  quantity(wait + '\n平均で３０秒短くなった。');
  quantity('処理時間が前年比で大幅に改善した。');
  quantity('経費が大幅に減少した。年間で３万円減った。');
  for (const amount of ['500円', '8千円', '３．５千円', '2万円', '1億円', '1万5千円']) {
    quantity('会場費が著しく低下した。差額は' + amount + 'だった。');
    quantity(wait + '参加費は' + amount + 'だ。', ['大幅に減少']);
    quantity(wait + '参加費は' + amount + 'で、平均10分短くなった。');
  }
  quantity('保管費用が劇的に低下した。月額で8千円節約した。');
  quantity('料金を大幅に削減した。手続きは30分かかる。', ['大幅に削減']);
  quantity('料金が劇的に低下した。待ち時間は20分で、料金の差は4千円だ。');
  quantity('費用は大幅に減少した。以前の4分の1になった。');
  quantity('検査費が顕著に増加した。対象は5千人だった。', ['顕著に増加']);
  quantity(wait + '参加費は8千円だ。', [], { numericPatterns: ['8千円'] });
  quantity('会場費が著しく低下した。差額は4千円だった。', ['著しく低下'], { numericPatterns: ['[0-9]+%'] });
  quantity(wait + '平均30分から10分になった。', ['大幅に減少'], { evidenceWindowChars: 0 });
  quantity(wait + '出典：窓口記録。');
  quantity(wait + '\n\n出典：窓口記録。', ['大幅に減少']);
  quantity('受講者は80人に大幅に増加した。');
  quantity('事例が80件に大幅に増加した。');
  quantity('申請時間を記録した。受付件数が80件に大幅に増加した。');
  quantity('前月の売上は20万円だった。\n\n生産性が劇的に向上した。', ['劇的に向上']);
  quantity('- ' + wait + '\n- 参加者は80人だった。', ['大幅に減少']);
  quantity('参加者が80名の会場で、**待ち時間**が大幅に減少した。', ['大幅に減少']);
  quantity('「受付の待ち時間が大幅に減少した」と説明した。');
  quantity(people + wait, [], { numericPatterns: ['80人'] });
  quantity(wait + '平均30分から10分になった。', ['大幅に減少'], { suppressIfNumericInWindow: false });

  const citation = (text, terms = [], options) => check('citation-needed', text, terms, options);
  const national = '近年は全国で読書時間が短くなっている。';
  const local = '館内の調査では利用者が増えた[1]。';
  for (const phrase of ['一方、', 'これに対して、', '他方、', 'これとは別に、']) {
    citation(local + phrase + national, ['近年']);
    citation(national + phrase + local, ['近年']);
    citation(phrase + '近年は全国で読書時間が短くなっている[1]。');
  }
  citation(local + '一方、同じ調査では近年の貸出数は減っている。');
  citation('- ' + local + '\n- ' + national, ['近年']);
  citation(local + '窓口の位置も変わった。' + national, ['近年']);
  citation(national + '出典：全国調査。');
  citation(national + ' [1]');
  citation(national + '\n\n出典：全国調査。', ['近年']);
  citation(national + ' <!-- 出典：メモ -->', ['近年']);
  citation(national + ' `[1]`', ['近年']);
  citation('投稿方法は[こちら](https://example.invalid)。' + national, ['近年']);
  citation(national + '[申込フォーム](https://example.invalid)から申し込めます。', ['近年']);
  citation('近年、利用率が伸びている（[調査結果](https://example.invalid)）。');
  citation('実験では時間が短縮した（Smith, 2024）。さらに、精度が高まったと報告されている。');
  citation('「近年」という表現を使う。');
  citation('近年という言葉の用例を紹介する。');
  citation('「国内初」の製品を販売する。', ['国内初']);
  citation('この商品は独創的だ。', ['独創的'], { claimPatterns: ['独創的'] });
  const quoted = '注😀\r\n「**近年**」の使い方を確認し、近年の利用率を調べた。';
  const [current] = citation(quoted, ['近年']);
  assert.equal(current.index, quoted.lastIndexOf('近年'));
  assert.equal(current.line, 2);
  assert.equal(current.column, current.index - quoted.indexOf('\n'));
  assertions += 3;
  return assertions;
}
