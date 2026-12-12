// absolute-claim: 適用範囲・例外確認が要りそうな断定表現を検出する。
// 除外カテゴリ: 否定文/メタフレーズ/引用ブロック/見出し/量的単位/ヘッジ副詞/否定形断定/自己言及メタ。
// 各カテゴリの「なぜ除外するか」「副作用」は対応する配列の直前コメントを参照。

import { findAll, literalAlternationRegex, stringList } from '../utils.mjs';

const terms = [
  '必ず', '絶対に', '完全に', 'すべて', '全て', '誰でも', '一切', '唯一', '万能',
  '例外なく', '確実に', '100%', '１００％', '100％', '１００%',
];

// 既存: 「必ず/すべて」が否定で打ち消される文を除外する後方文脈パターン
const exclusionPatterns = [
  // 読点だけでは否定の範囲を切らず、「～するが、」などの節の切り替わりを使う。
  '^(?:必ず|すべて|全て)(?:(?!(?:[るいたすくだ]が|ものの|一方で?|ので|ため|ており|[一-龯]り)[、,])[^。！？\\n])*(?:ではない|ではなく|とは限らない|わけではない|必要はない|必要はありません|同じではない|同じではありません)',
  '^すべての(?:既存)?ルール',
];

// 既存: 周辺16-32文字に出現する自己言及的フレーズを除外
const contextExclusionPatterns = [
  'ルールIDはすべて',
];

// 新規: 引用ブロック (行頭 `>`) は他者主張のラベルなので除外。副作用: 引用形式の自著主張も拾わない。
const quoteContextExclusions = [
  '^\\s{0,3}>\\s?',
];

// 新規: 見出し行 (行頭 `#`〜`######`) は表現を題材化していることが多いので除外。副作用: 見出しに紛れた断定も拾わない。
const headingContextExclusions = [
  '^\\s{0,3}#{1,6}\\s+',
];

// 新規: 「100%(負担|...)」のように比率・分量を表す量的単位は断定ではないので除外。副作用: 量的表現の断定を見逃す。
const numericMeasureExclusions = [
  '^(?:100|１００)[%％](?:負担|担保|拠出|減税|削減|増加|減少|出資|還元|完成|消化|消費|達成|出典|気にしなく|気にしない|気にし|否定|気にしなくていい)',
  '^(?:100|１００)[%％]\\s*(?:手数料|出典|気)',
];

// 「100%達成した」は実績として残し、同じ割合に直結する肯定の保証だけを拾う。
const achievementGuarantee = /^達成(?:を|(?:する|できる)(?:と|ことを))保証(?:する|した|します|しました|いたします|いたしました|している|しています|できる|できます)/u;

function isGuaranteedAchievement(after) {
  const guarantee = achievementGuarantee.exec(after.text);
  if (!guarantee) return false;
  const tail = after.text.slice(guarantee[0].length);
  // 逆接か文末に限定し、否定の続き、引用の終わり、コードによる打ち切りを除く。
  return /^(?:が|ものの|一方で?)[、,]/u.test(tail) || (after.complete && /^[。！!]?$/u.test(tail));
}

// 表示の対象と値の使い方を、現在の「100%」の両側で確認する。
// 「この設定なら成功率は100%」や単なる「上限」は対象に含めない。
const zoomLabel = /(?:表示倍率|印刷倍率|ズーム(?:倍率|率)?|拡大縮小率|(?:画面|画像|表示|印刷|図版|写真)の(?:倍率|拡大率)|(?:画面で|(?:画像|図版|写真)を開(?:き|いてから))拡大率)$/u;
const axisAfterValue = /^を(?:[縦横XYxy]軸|目盛り?)の(?:上限値?|最大値|上端|右端)(?:と(?:する|し)|に(?:設定|指定|固定))/u;
const displayedValue = /^と表示され(?:た|ました|ていた|ていました)(?=が[、,]|[。！？!?、,]|$)/u;
const scaleLabel = /(?:[縦横XYxy]軸(?:の目盛り?)?|目盛り?)(?:の(?:上限値?|最大値|範囲|右端|左端|上端|下端)(?:にある数値)?)?$/u;
const scaleLimit = /(?:(?:グラフ|スライダー|ゲージ|表示欄)の|[縦横XYxy]軸[はの](?:下限値?|最小値)[をは] *[0-9]{1,3}%[、,] *)(?:上限値?|最大値)$/u;
const screenLabel = /(?:充電表示|残量表示|残量計|バッテリー残量|進捗表示|進捗バー|表示値|初期値)$/u;
const displayOperation = /^(?:に(?:設定|指定|変更|固定|戻(?:す|し|された|せば)|合わせ|する|します|した|して|すれば)|を(?:指定|選択|設定)|と(?:入力|表示))/u;
const displayState = /^(?:(?:です|だ|である|でした|だった)?(?:[。！？!?、,]|$)|(?:だが|ですが|で)[、,]|の(?:まま|とき|場合|画面|項目)|で(?:表示|印刷))/u;

function isDisplayPercentage(doc, match, start, end) {
  const before = doc.adjacency.before(match.index, { maxViewChars: 40, minSourceOffset: start });
  const after = doc.adjacency.after(match.index + match[0].length, { maxViewChars: 20, maxSourceOffset: end });
  let left = before.text.normalize('NFKC').trimEnd();
  // コードや読み取り範囲の端を文末とみなさない。
  let right = after.text.trimStart() + (after.complete ? '' : '\uE000');
  if (left.endsWith('「') && right.startsWith('」')) {
    left = left.slice(0, -1).trimEnd();
    right = right.slice(1).trimStart();
  }

  // 目盛りを0%から100%まで区切る。「まで」だけで成果の保証を消さない。
  const label = left.replace(/(?:には|[はがをに:])$/u, '').trimEnd();
  if (right.startsWith('まで')) {
    const axis = left.replace(/ *(?:(?:下限値?|最小値)の)?[0-9]{1,3}% *から$/u, '').replace(/[はがを]$/u, '').trimEnd();
    return scaleLabel.test(axis);
  }
  if (axisAfterValue.test(right)) return true;
  if (/(?:図|グラフ)(?:には?|では?)(?:上限値?|最大値)[をが]$/u.test(left) && /^(?:とする|の)目盛り?/u.test(right)) return true;
  if (/(?:画面|表示欄)には?$/u.test(left) && displayedValue.test(right)) return true;
  if (/表示欄に設定できる(?:上限値?|最大値)$/u.test(label) && displayState.test(right)) return true;
  if (/^に統一/u.test(right) && zoomLabel.test(label)) return true;
  if (right.startsWith('と入力') && /表示欄には?(?:[一-龯]{1,6}率の)?上限値?として$/u.test(left)) return true;
  if (!displayOperation.test(right) && !displayState.test(right)) return false;
  return zoomLabel.test(label) || scaleLabel.test(label) || scaleLimit.test(label) || screenLabel.test(label);
}

const boundedNumberPattern = '(?:[0-9０-９]+|[一二三四五六七八九十百]+)';
const boundedCounterPattern = '(?:つ|個|件|人|名|校|社|台|本|枚|冊|組|群|種類|項目|値|選択肢|回答|ケース)';
const boundedOperandPattern = `${boundedNumberPattern}${boundedCounterPattern}`;
const namedAggregationOperandPattern = `(?:${boundedOperandPattern}|各(?:項目|値|選択肢|回答|ケース))`;

// 100%との大小比較は、現在の100%へ直接つながる加算・集計の手掛かりと、
// 直後の比較表現がそろう場合だけ閉じた算術結果として除外する。
const closedArithmeticPercentageBeforeExclusions = [
  `(?:${boundedOperandPattern}\\s*を\\s*(?:足す(?:と|場合)?|(?:合計|合算)する(?:と|場合)?)|${namedAggregationOperandPattern}\\s*の\\s*(?:合計|合算))(?:が|は|も|で)?\\s*$`,
];

const percentageComparisonAfterExclusions = [
  '^\\s*(?:を|より)?(?:超える|上回る|下回る|未満|以上|以下|以内|以外)',
];

// 直前の内訳で分子・分母が同じ正の整数で、助数詞も一致するときだけ照合する。
// 数値と助数詞を後方参照し、別の集計や次の断定まで読み越さない。
const fullCount = new RegExp(
  '(?<![0-9.,+−-])([1-9][0-9]{0,8}) *(' + boundedCounterPattern + '|回|問) *(?:中|のうち) *\\1 *\\2',
  'gu',
);
// 「が基準を満たし、合格率は」「を回収し、回収率が」などの短いつながり。
const countResult = /^(?:で|に上り|が[一-龯]{1,6}で|[がを]?(?:の?[一-龯]{1,6}[をにと])?[一-龯]{1,6}(?:し|され|となり|に達し|たし))$/u;
const rateName = /^(?:今回の)?[一-龯ァ-ヶー]{1,8}率[はが]$/u;
const otherContext = /(?:目標|予定|予測|予想|見込|想定|保証|来年|次回|今後|将来|仮定|仮に)/u;
const pastRate = /^(?:だった|でした|であった|となった|となりました|になった|になりました|に達した|に達しました)(?=(?:が)?[、,]|[。！？!?]|$)/u;

function isObservedPercentage(doc, match, start, end) {
  const after = doc.adjacency.after(match.index + match[0].length, {
    maxViewChars: 16, maxSourceOffset: end,
  });
  // 途中にコードがある場合や表示範囲の端を、文末と取り違えない。
  if (!pastRate.test(after.text.trimStart() + (after.complete ? '' : '\uE000'))) return false;
  const before = doc.adjacency.before(match.index, { maxViewChars: 64, minSourceOffset: start });
  const text = before.text.normalize('NFKC').trimEnd();
  for (const count of text.matchAll(fullCount)) {
    if (count.index === 0 && !before.complete) continue;
    const prefix = text.slice(0, count.index);
    const link = text.slice(count.index + count[0].length);
    if (/(?:およそ|約|ほぼ)$/u.test(prefix) || /^(?:以上|以下|未満|程度|前後)/u.test(link)) continue;
    if (otherContext.test(prefix.slice(-16)) || otherContext.test(link)) continue;
    if (link === 'で' || (prefix.endsWith('率(') && /^\)[はが]$/u.test(link))) return true;
    const parts = link.split(/[、,]/u);
    if (parts.length === 2 && (!parts[0] || countResult.test(parts[0])) && rateName.test(parts[1])) return true;
  }
  return false;
}

// 新規: 「ほぼ必ず」「ほとんど必ず」のように強いヘッジ副詞を伴うと断定弱まる。副作用: 弱い断定を拾わない。
const hedgedAdverbExclusions = [
  '(?:ほぼ|ほとんど|概ね|おおむね|だいたい|大抵|たいてい|多くの場合|ほぼ確実に)\\s*(?:必ず|確実に|絶対に|例外なく)',
];

// 新規: 「万能ではない」「完全には〜ない」など、断定そのものを否定する句は除外。副作用: 否定後の主張は別途必要なら他ルールで拾う。
const negatedAbsoluteExclusions = [
  '^万能(?:では|でも|じゃ)?\\s*(?:ない|ありません|あり得ない|ありえない)',
  '^完全に(?:は|も)?\\s*(?:否定|消|消え|理解|把握|説明|解決|無視|排除)[^。！？\\n]{0,12}(?:できない|でき切れない|しきれない|ない|ありません)',
  '^完全には?[^。！？\\n]{0,16}(?:できない|でき切れない|しきれない|ない|ありません)',
];

// 新規: 自己言及で「100%と断言しない」のように表現を題材化しているフレーズは除外。副作用: メタ言及の断定形は拾わない。
const selfReferentialQuoteExclusions = [
  '「(?:100|１００)[%％]」(?:と|を|の|は)\\s*(?:断言|言って|言った|言う|言わ|主張)',
  '(?:100|１００)[%％][^「」\\n]{0,8}」\\s*(?:と|を)\\s*(?:言って|言った|言う|言わ|断言|主張|発言)',
  '(?:100|１００)[%％]\\s*(?:percent|made\\s*up|wrong)',
];

// 新規: 条件や前提を名詞句として述べる「誰でも〜こと」は除外。副作用: 条件定義の短文内にある弱い断定を拾わない。
const conditionNounPhraseExclusions = [
  '^誰でも[^。！？\\n]{1,30}こと(?:。[^。！？\\n]{0,40}条件|[、,]?[^。！？\\n]{0,20}(?:条件|前提))',
];

// 新規: 「完全に〜未来は期待できない」のような否定された見通しは除外。副作用: 否定形の見立てを拾わない。
const negatedOutlookExclusions = [
  '^完全に[^。！？\\n]{0,28}(?:未来|状態|形|こと|可能性)[^。！？\\n]{0,24}(?:期待できません|期待できない|見込めません|見込めない|考えにくい|難しい)',
];

// 未達の段階説明、保証を主張していないという限定、全量の作業は不要という条件。
// 読点・文境界・別の断定語・code等の障壁を越えて否定を流用しない。
const localNegatedClaimExclusions = [
  '^必ず[^、,。！？!?\\n「」]{1,24}とは(?:言|い)え(?:ない|ません|なかった|ませんでした)(?=が[、,]|[、,。！？!?]|$)',
  '^完全に(?:は|も)?(?:[一-龯々]{2,6}でき(?:なかった|ませんでした)|消えなかった)(?=が[、,]|[、,。！？!?]|$)',
  '^(?:100|１００)[%％](?:になる|に達する|を(?:達成|維持)できる)(?:という)?保証は(?:ない|ありません|なかった)(?=が[、,]|[、,。！？!?]|$)',
  // 「を」に続く単独の動作と読点を要求し、別の動作の否定を流用しない。
  '^(?:すべて|全て)を(?:最初から|一度に|一括で|まとめて)?(?:[一-龯々]{1,8}し|作り直さ|やり直さ|取り替え)なくても[、,]',
  '^完全に[^、,。！？!?\\n「」]{1,32}段階(?:に|へ)(?:は|も)?未達(?:としている|です|である|だ)?(?=が[、,]|[、,。！？!?]|$)',
  '^必ず[^、,。！？!?\\n「」]{1,32}と(?:も|は)して(?:いない|いません)(?=が[、,]|[、,。！？!?]|$)',
];

// 新規: カギ括弧内の概念名や問いは、本文の主張ではなく分析対象なので除外。副作用: 同形の引用内断定を一部拾わない。
const inlineQuotedConceptExclusions = [
  '「[^」。！？\\n]{0,20}(?:必ず|絶対に|完全に|すべて|全て|誰でも|一切|唯一|万能|例外なく|確実に|(?:100|１００)[%％])[^」。！？\\n]{0,20}(?:言葉|表現|概念|条件|前提|問い|問題|ラベル)」(?:が|は|を|と|の|に)',
  '「[^」。！？\\n]{0,24}(?:必ず|絶対に|完全に|すべて|全て|誰でも|一切|唯一|万能|例外なく|確実に|(?:100|１００)[%％])[^」。！？\\n]{0,24}か(?:どうか)?」(?:を|は|が|と|について)',
  '「[^\\n]{0,40}(?:必ず|絶対に|完全に|すべて|全て|誰でも|一切|唯一|万能|例外なく|確実に|(?:100|１００)[%％])[^\\n]{0,40}」(?:を|は|が|の|など)[^。！？\\n]{0,24}(?:緩め|見直|扱|例示|パターン|再利用)',
];

// 新規: 対象網羅の含意や問いの射程を述べる文は除外。副作用: 「影響する/突きつけられる」型の強い射程主張を拾わない。
const scopedAudienceExclusions = [
  '(?:だけでなく|のみならず)[^。！？\\n]{0,40}(?:すべて|全て)の[^。！？\\n]{1,16}に影響する',
  '(?:これらの|この|その)?(?:問い|課題|問題)[^。！？\\n]{0,48}(?:すべて|全て)の[^。！？\\n]{1,16}に(?:突きつけられる|問われる)',
];

// 場面と動作の両方が明示された本人確認。「行うことができる」「実施できる」
// などの能力の保証まで拾わないよう、指示の終わりや節の区切りを要求する。
const identityCheckProcedure = [
  '(?:時|とき|際|場合)(?:には|にも|では|は|に|も|なら|(?=[、,]))[、,]?\\s*',
  '(?:(?:係員|担当者|職員|受付係|試験監督者?)[はが]\\s*)?必ず\\s*本人確認を',
  '(?:(?:行い|実施し)(?=[、,])|(?:行って|実施して)から|',
  '(?:(?:行う|実施する)(?:こと(?:とする)?|決まりです|ように?してください)?|行います|実施します|行ってください|実施してください)',
  '(?=(?:が|ので|ため|一方で?)?[、,]|[。！!]|$))',
].join('');

// 具体的な運用条件内の必須表現は除外。副作用: 条件付き手順の「必ず」を拾わない。
const operationalRequirementExclusions = [
  identityCheckProcedure,
  '(?:場合|場面|とき|時)(?:は|なら|には|では|に)[^。！？\\n]{0,40}(?:必ず|絶対に|確実に)[^。！？\\n]{0,20}(?:付ける|付けて|添える|添えて|示す|示して|記載する|記載して|確認する|確認して|残す|残して)',
  '(?:変更後|改修後|実装後|編集後|作業後|各\\s*Agent|各Agent|Agent|エージェント)[^。！？\\n]{0,80}(?:必ず|絶対に|確実に)[^。！？\\n]{0,32}(?:テスト|評価|確認|残す|残して|通す|通して)',
  '(?:報告書|run\\s*record|run\\s*記録)[^。！？\\n]{0,80}(?:必ず|絶対に|確実に)[^。！？\\n]{0,16}(?:残す|残して|保存する|保存して)',
];

// 新規: 評価ログや仕様文書内の閉じた作業実績・入出力仕様は除外。副作用: 評価メモ内の強い短句を拾わない。
const boundedProjectStatusExclusions = [
  '(?:A\\d|seed\\s*goldset|goldset|baseline|ルール|件|文書|ケース)[^。！？\\n]{0,48}(?:すべて|全て|完全に)[^。！？\\n]{0,32}(?:維持|PASS|pass|一致|動作確認|確認)',
  '(?:manifest|マニフェスト)[^。！？\\n]{0,32}(?:唯一)[^。！？\\n]{0,24}(?:入力|ソース|対象)',
  '唯一[^。！？\\n]{0,24}(?:完走分|採用分|入力|ソース)',
];

// 「32行は完全に同じだった」のような過去の照合。件数と結果を
// 現在の語の両側に求め、自由な修飾節や将来の見込みには広げない。
const comparedCount = boundedNumberPattern + '(?:' + boundedCounterPattern + '|行|列|文字)';
const comparedItems = new RegExp(comparedCount + '(?:の(?:値|氏名|表記|項目))?(?:[はをが]|あり)?[、,]?\\s*$', 'u');
const comparedResult = /^(?:[がはを])?(?:(?:[一-龯々ぁ-んァ-ヶー]{1,12}と)?一致(?:した|しました|していた|していました)|同じ(?:だった|でした)|再現でき(?:た|ました))(?=が[、,]|[、,。！？!?]|$)/u;
const searchedItems = new RegExp(comparedCount + 'を(?:比較|照合)し[、,]\\s*(?:相違|差異?|違い|不一致|誤り)[はが]\\s*$', 'u');
const noDifference = /^見つか(?:らなかった|りませんでした)(?=が[、,]|[、,。！？!?]|$)/u;

function isReportedComparison(doc, match, start, end, claimRegex) {
  const term = match[0];
  if (!/^(?:すべて|全て|例外なく|完全に|一切)$/u.test(term)) return false;
  const before = doc.adjacency.before(match.index, { maxViewChars: 40, minSourceOffset: start });
  const search = term === '一切';
  if (!(search ? searchedItems : comparedItems).test(before.text)) return false;
  const after = doc.adjacency.after(match.index + term.length, { maxViewChars: 32, maxSourceOffset: end });
  const result = (search ? noDifference : comparedResult).exec(after.text.trimStart() + (after.complete ? '' : '\uE000'));
  return result !== null && findAll(result[0], claimRegex).length === 0;
}

// 個数が明示された有限集合の照合結果は、対象範囲が閉じているため成果保証や
// 一般化とは分ける。文境界内の短い距離に限定し、単に同じ文に数字や
// 「すべて」があるだけでは抑制しない。
const boundedQuantityBeforeExclusions = [
  `${boundedOperandPattern}(?:の(?:値|項目))?\\s*$`,
];

const boundedResultVerbPattern = '(?:する|した|している|します|しました|しています|できる|できた|できている|できます|できました|できています)';
const boundedQuantityAfterExclusions = [
  `^\\s*(?:が|は|を)?[^。！？\\n]{0,24}(?:(?:公表値|元データ|原資料|記録|計算結果|期待値|実測値)と)?(?:一致|再現|該当)${boundedResultVerbPattern}`,
];

// 幅などが一様になる仕様と、同じ成績になるという予測を分ける。
const uniformSpecification = '^(?:すべて|全て)\\s*(?:が\\s*)?(?:[*_]{1,3}\\s*)?(?:同じ|等しい|リアクティブ|反応的)[^。！？\\n]{0,32}(?:です|になる|なります|なっている|なっています|占めます|占める)';
const uniformSpecificationRegex = new RegExp(uniformSpecification, 'u');
const predictedEquality = /^(?:が\s*)?同じ(?<outcome>成績|得点|点数|順位|結果|評価|成果|結論)?にな(?:る|ります)(?:と(?:保証|断言)(?:する|します))?(?=(?:が|ので|ため)?[、,]|[。！!]|$)/u;
const futureItems = new RegExp('(?:次回|次の|来期|来年|来月|今後|将来|明日)[^、,。！？\\n]{0,16}' + boundedOperandPattern + '[がはも]?$', 'u');

function isUniformSpecification(doc, match, start, end, claimRegex) {
  const after = doc.adjacency.after(match.index + match[0].length, { maxSourceOffset: end, maxViewChars: 48 });
  if (!uniformSpecificationRegex.test(match[0] + after.text)) return false;
  const forecast = predictedEquality.exec(after.text.trimStart() + (after.complete ? '' : '\uE000'));
  if (!forecast) return true;

  const before = doc.adjacency.before(match.index, { minSourceOffset: start, maxViewChars: 40 });
  const previous = findAll(before.text, claimRegex).at(-1);
  const prefix = previous ? before.text.slice(previous.index + previous[0].length) : before.text;
  const left = prefix.trimEnd().replace(/[、,]$/u, '').trimEnd();
  if (/(?:仕様|定義|規格|規則|設定|固定|既定|計算結果|処理結果)/u.test(left)) return true;
  if (forecast.groups.outcome || /(?:結果|成績|得点|点数|順位|評価|成果|結論|判定|理解度|回答)[はがも]$/u.test(left)) return false;
  return !futureItems.test(left);
}

// 新規: 技術仕様・定義文脈の対象全称は除外。副作用: 技術語を含む短い保証文の一部を拾わない。
const technicalSpecificationExclusions = [
  '^(?:すべて|全て)の\\s*(?:APIレスポンス|HTTPレスポンス|レスポンス|CSV行|CSVレコード|リクエスト本文|フィールド|レコード|オブジェクト|配列要素?|ノード|Pod|ポッド|コンテナ|フレックスアイテム|グリッドアイテム|アイテム|子|段|列|イベント|大文字|todo|(?:ブログ)?投稿|データ|パケット|メッセージ|ヘッダー|HTTPヘッダー|Cookie|クッキー|エンドポイント)[^。！？\\n]{0,72}(?:保存|実行|維持|アクセス|割り当て|配置|整列|折り返|引き伸ば|伸縮|拡大|縮小|適用|継承|計算|評価|解釈|描画|レンダリング|定義|指定|設定|使用|送信|受信|返|処理|変換|渡|含|持|チェック|制御|等し|同じ)(?:する|します|される|されます|され|できる|できます|しようとする|しようとします|くする|くします|になる|なります|です|ます|つ|ちます|む|みます|し|して)',
  '^(?:すべて|全て)の\\s*(?:フレックスアイテム|グリッドアイテム|アイテム|子|段|列|ノード|Pod|ポッド|コンテナ|フィールド|レコード|CSV行)[^。！？\\n]{0,72}(?:値|幅|高さ|最小幅|列|行|型|形式)[^。！？\\n]{0,32}(?:です|で|になる|なります|同じ|等しい)',
  '^(?:すべて|全て)の\\s*(?:フレックスアイテム|グリッドアイテム|アイテム|段|列|子)[^。！？\\n]{0,56}(?:同じ|等しい)[^。！？\\n]{0,20}(?:長さ|幅|高さ|量)[^。！？\\n]{0,20}(?:です|になる|なります|占めます|占める)',
  uniformSpecification,
  '^(?:すべて|全て)の\\s*古いPod[^。！？\\n]{0,48}新しいPod[^。！？\\n]{0,24}(?:置き換え|置換)(?:られる|られて|られ、|られます|る|ます)',
  '^(?:すべて|全て)の\\s*(?:材料|アセット|資産)[^。！？\\n]{0,40}(?:集合的な名前|総称|と呼ばれ)',
  '(?:この記事|本記事|このガイド|本ガイド|このチュートリアル|本チュートリアル|このページ|本ページ|この節|本節|この章|本章)[^。！？\\n]{0,16}(?:では|は)[^。！？\\n]{0,48}(?:すべて|全て)の(?:基本事項|基礎|内容|項目|手順|例|概念|使い方)[^。！？\\n]{0,32}(?:説明|解説|紹介|扱)(?:し|する|します|してい|しています|います)',
  '(?:[A-Za-z0-9一-龯ぁ-んァ-ンー・]+の)?(?:すべて|全て)を[^。！？\\n]{0,32}(?:説明|解説|紹介)した(?:記事|ガイド|ページ|チュートリアル)',
  '(?:このガイド|本ガイド|このチュートリアル|本チュートリアル)[^。！？\\n]{0,40}(?:残り|以降)[^。！？\\n]{0,64}(?:すべて|全て)に目を通す',
  '(?:準備ができたら|入力し|選択し|まとめて)[^。！？\\n]{0,48}(?:すべて|全て)を実行することができます',
  '(?:この|その|次の)[^。！？\\n]{0,12}宣言[^。！？\\n]{0,24}必要なもの(?:すべて|全て)を(?:与え|提供|用意)(?:てくれ|る|ます|する|します)',
  '(?:ほぼ|ほとんど)\\s*(?:すべて|全て)の',
  '(?:DOM|操作|処理|データ)[^。！？\\n]{0,32}(?:すべて|全て)[^。！？\\n]{0,32}(?:Vue|サーバー|クライアント|API|TCP/IP|HTTP|HTTPS|JSON|ブラウザ|ブラウザー)[^。！？\\n]{0,32}(?:によって)?[^。！？\\n]{0,24}(?:処理|送信|保存|解釈|制御)(?:される|されます|する|します)',
  '(?:場合|とき|時)(?:は|なら|には|では|に|、|,)[^。！？\\n]{0,48}(?:(?:サーバー|クライアント|API|エンドポイント)[^。！？\\n]{0,24})?(?:必ず|確実に)[^。！？\\n]{0,16}(?:[1-5][0-9]{2}|HTTP|JSON|レスポンス|エラー)[^。！？\\n]{0,16}(?:返す|返します|返される|返されます)',
];

// 新規: 否定・限界を示すMarkdownリスト内の「すべて/全て」だけを除外。
// 副作用: 非目標・非保証・回避対象の列挙に見える項目では、全称語単体の確認を求めない。
const negativeListContextExclusions = [
  '(?:何を)?目指さない(?:か|こと)?',
  '(?:目指しません|目指さない)',
  '(?:保証しない|保証しません|保証できない|保証できません)(?:こと)?',
  '(?:避けたい|避けます|避ける)(?:作業単位|こと|項目)?',
];

const negativeListItemExclusions = [
  '(?:すべて|全て)[^。！？\\n]{0,48}検出(?:すること)?\\s*$',
  '(?:すべて|全て)[^。！？\\n]{0,48}(?:同時に作る|一気に改善する|代替すること|評価すること)\\s*$',
];

function buildRegexList(patterns) {
  return stringList(patterns).map(pattern => new RegExp(pattern, 'u'));
}

// 「成績は必ず上がり、教材を買う必要はない」の否定は教材の購入に掛かる。
// 「必ず階段を上がり、受付を済ませる必要はない」のような手順は分けない。
const outcomeBeforeComma = /^(?<subject>[一-龯々ァ-ヶー]{1,12}[はがも])?(?:上がり|下がり|高まり|深まり|広がり|縮まり|強まり|弱まり|伸び|増え|良くなり|短くなり|安くなり)[、,]\s*/u;
const followingNegation = /^([^、,。！？!?\n「」『』]{1,40}?)(必要は(?:ない|ありません)|とは限らない|わけではない|ではな[いく]|同じではありません)/u;

function negatesOtherClause(doc, match, start, end) {
  const after = doc.adjacency.after(match.index + match[0].length, {
    maxViewChars: 72, maxSourceOffset: end,
  });
  const outcome = outcomeBeforeComma.exec(after.text);
  if (!outcome) return false;
  if (!outcome.groups.subject) {
    const before = doc.adjacency.before(match.index, { minSourceOffset: start, maxViewChars: 8 });
    if (!/[はがも]\s*$/u.test(before.text)) return false;
  }
  const negation = followingNegation.exec(after.text.slice(outcome[0].length));
  if (!negation) return false;
  const [, action, ending] = negation;
  // 「上がり、合格すると保証する必要はない」では二つの結果をまとめている。
  if (/という|と(?:は|も|まで)?(?:保証|約束|断言|断定|主張|説明|考え|言|述べ)/u.test(action)) return false;
  // 「理解も深まるとは限らない」の「も」だけでは、別の話題とは決めない。
  return ending.startsWith('必要') || action.includes('必ず') || /^[一-龯々ァ-ヶー]{1,12}は/u.test(action);
}

function lineContextStartAt(text, index) {
  return text.lastIndexOf('\n', Math.max(0, index - 1)) + 1;
}

function lineContextAt(text, index) {
  const start = lineContextStartAt(text, index);
  const nextNewline = text.indexOf('\n', index);
  const end = nextNewline === -1 ? text.length : nextNewline;
  return text.slice(start, end);
}

function isLineExcluded(line, lineRegexes) {
  if (!line) return false;
  return lineRegexes.some(re => re.test(line));
}

function matchesAfter(afterText, regexes) {
  return regexes.some(re => re.test(afterText));
}

function matchesAround(aroundText, regexes) {
  return regexes.some(re => re.test(aroundText));
}

// 実績や手順の例外を、同じ文の別の断定に流用しない。隣の断定語・
// コード・文境界を越えず、実際にこの語を含む一致だけを対象にする。
function matchesOwnContext(doc, match, start, end, claimRegex, patterns) {
  if (patterns.length === 0) return false;
  const before = doc.adjacency.before(match.index, { minSourceOffset: start, maxViewChars: 96 });
  const after = doc.adjacency.after(match.index + match[0].length, { maxSourceOffset: end, maxViewChars: 64 });
  const previous = findAll(before.text, claimRegex).at(-1);
  const next = findAll(after.text, claimRegex)[0];
  const left = previous ? before.text.slice(previous.index + previous[0].length) : before.text;
  const right = next ? after.text.slice(0, next.index) : after.text;
  // 別の断定語やコードで切り取った位置は、手順の文末として扱わない。
  const text = left + match[0] + right + (next || !after.complete ? '\uE000' : '');
  return patterns.some(re => {
    const hit = re.exec(text);
    return hit && hit.index <= left.length && hit.index + hit[0].length >= left.length + match[0].length;
  });
}

function matchesLocalNegation(doc, match, sourceEnd, claimRegex, exclusions) {
  if (exclusions.length === 0) return false;
  const after = doc.adjacency.after(match.index + match[0].length, {
    maxViewChars: 64,
    maxSourceOffset: sourceEnd,
  });
  const nextClaim = findAll(after.text, claimRegex)[0];
  const suffix = nextClaim ? after.text.slice(0, nextClaim.index) : after.text;
  // 打ち切り位置を文末と誤認して、未達ではない等を途中で除外しない。
  const boundary = nextClaim || !after.complete ? '\uE000' : '';
  return matchesAfter(match[0] + suffix + boundary, exclusions);
}

function matchesAtCurrentPosition(
  doc,
  matchIndex,
  matchLength,
  sourceBounds,
  beforeRegexes,
  afterRegexes,
  { beforeChars = 32, afterChars = 32 } = {},
) {
  const before = doc.adjacency.before(matchIndex, {
    maxViewChars: beforeChars,
    minSourceOffset: sourceBounds.start,
  });
  const after = doc.adjacency.after(matchIndex + matchLength, {
    maxViewChars: afterChars,
    maxSourceOffset: sourceBounds.end,
  });
  return matchesAfter(before.text, beforeRegexes) && matchesAfter(after.text, afterRegexes);
}

// 「必ず」という副詞の用法など、語そのものが編集・調査対象のときだけ。
// 例として引用した短い断定や「必ず勝つ」のような発話全体には広げない。
const termOpening = [/「$/u];
const termReference = [
  /^」(?:という(?:表現|副詞|言葉|語))?の(?:初出|用例|用法|使い方)/u,
  /^」という(?:表現|副詞|言葉|語)を(?:削|消|直|修正|書き換え|取り除|取り消|別の語に)/u,
];

function isMarkdownListLine(line) {
  return /^\s{0,3}(?:[-*+]|\d+[.)])\s+/.test(line);
}

function listItemBody(line) {
  return line.replace(/^\s{0,3}(?:[-*+]|\d+[.)])\s+/, '');
}

function isNegativeListCue(line, regexes) {
  const normalized = line.replace(/^\s{0,3}#{1,6}\s+/, '').trim();
  return regexes.some(re => re.test(normalized));
}

function hasNegativeListCueBefore(text, lineStart, cueRegexes) {
  const before = text.slice(Math.max(0, lineStart - 1200), lineStart);
  const lines = before.split('\n').reverse();
  let scannedChars = 0;
  for (const rawLine of lines) {
    scannedChars += rawLine.length + 1;
    if (scannedChars > 1200) break;

    const line = rawLine.trim();
    if (!line) continue;
    if (isMarkdownListLine(rawLine)) continue;
    if (isNegativeListCue(rawLine, cueRegexes)) return true;
    return false;
  }
  return false;
}

function isNegativeListItemExcluded(text, matchIndex, matchText, line, cueRegexes, itemRegexes) {
  if (matchText !== 'すべて' && matchText !== '全て') return false;
  if (!isMarkdownListLine(line)) return false;
  if (!matchesAfter(listItemBody(line), itemRegexes)) return false;

  const lineStart = lineContextStartAt(text, matchIndex);
  return hasNegativeListCueBefore(text, lineStart, cueRegexes);
}

export const rule = {
  id: 'absolute-claim',
  defaultSeverity: 'warning',
  description: '適用範囲や例外条件の確認が必要になりやすい断定表現を検出します。',
  defaultOptions: {
    terms,
    exclusionPatterns,
    contextExclusionPatterns,
    quoteContextExclusions,
    headingContextExclusions,
    numericMeasureExclusions,
    closedArithmeticPercentageBeforeExclusions,
    percentageComparisonAfterExclusions,
    ignoreObservedPercentages: true,
    ignoreApproximatePercentages: true,
    ignoreDisplayPercentages: true,
    hedgedAdverbExclusions,
    negatedAbsoluteExclusions,
    selfReferentialQuoteExclusions,
    conditionNounPhraseExclusions,
    negatedOutlookExclusions,
    localNegatedClaimExclusions,
    inlineQuotedConceptExclusions,
    ignoreMentionedTerms: true,
    scopedAudienceExclusions,
    operationalRequirementExclusions,
    boundedProjectStatusExclusions,
    boundedQuantityBeforeExclusions,
    ignoreReportedComparisons: true,
    boundedQuantityAfterExclusions,
    technicalSpecificationExclusions,
    negativeListContextExclusions,
    negativeListItemExclusions,
  },
  suggestion: '適用範囲、例外、根拠を示すか、断定の強さを調整してください。',
  run({ doc, options }) {
    const regex = literalAlternationRegex(options.terms);
    if (!regex) return [];
    const exclusions = buildRegexList(options.exclusionPatterns);
    const contextExclusions = buildRegexList(options.contextExclusionPatterns);
    const quoteLineRegexes = buildRegexList(options.quoteContextExclusions);
    const headingLineRegexes = buildRegexList(options.headingContextExclusions);
    const numericMeasureRegexes = buildRegexList(options.numericMeasureExclusions);
    const closedArithmeticPercentageBeforeRegexes = buildRegexList(
      options.closedArithmeticPercentageBeforeExclusions,
    );
    const percentageComparisonAfterRegexes = buildRegexList(options.percentageComparisonAfterExclusions);
    const hedgedAdverbRegexes = buildRegexList(options.hedgedAdverbExclusions);
    const negatedAbsoluteRegexes = buildRegexList(options.negatedAbsoluteExclusions);
    const selfReferentialRegexes = buildRegexList(options.selfReferentialQuoteExclusions);
    const conditionNounPhraseRegexes = buildRegexList(options.conditionNounPhraseExclusions);
    const negatedOutlookRegexes = buildRegexList(options.negatedOutlookExclusions);
    const localNegatedClaimRegexes = buildRegexList(options.localNegatedClaimExclusions);
    const inlineQuotedConceptRegexes = buildRegexList(options.inlineQuotedConceptExclusions);
    const scopedAudienceRegexes = buildRegexList(options.scopedAudienceExclusions);
    const operationalRequirementRegexes = buildRegexList(options.operationalRequirementExclusions);
    const boundedProjectStatusRegexes = buildRegexList(options.boundedProjectStatusExclusions);
    const boundedQuantityBeforeRegexes = buildRegexList(options.boundedQuantityBeforeExclusions);
    const boundedQuantityAfterRegexes = buildRegexList(options.boundedQuantityAfterExclusions);
    // 既定の「すべて同じ…」は出現ごとに照合する。文頭の仕様で後続の予測を消さない。
    const useUniformCheck = options.technicalSpecificationExclusions === technicalSpecificationExclusions;
    const technicalSpecificationRegexes = buildRegexList(useUniformCheck
      ? technicalSpecificationExclusions.filter(pattern => pattern !== uniformSpecification)
      : options.technicalSpecificationExclusions);
    const negativeListContextRegexes = buildRegexList(options.negativeListContextExclusions);
    const negativeListItemRegexes = buildRegexList(options.negativeListItemExclusions);

    return findAll(doc.maskedText, regex).filter(match => {
      const matchText = match[0];
      if (!matchText) return false;

      const sentence = doc.sentences.find(item => match.index >= item.start && match.index < item.end);
      const context = sentence?.text ?? lineContextAt(doc.maskedText, match.index);
      const contextStart = sentence?.start ?? lineContextStartAt(doc.maskedText, match.index);
      const relativeIndex = Math.max(0, match.index - contextStart);

      const nearby = context.slice(Math.max(0, relativeIndex - 16), relativeIndex + matchText.length + 32);
      if (matchesAround(nearby, contextExclusions)) return false;
      if (matchesAfter(context.slice(relativeIndex), exclusions)) {
        if (options.exclusionPatterns !== exclusionPatterns || matchText !== '必ず' ||
            !negatesOtherClause(doc, match, contextStart, contextStart + context.length)) return false;
      }

      if (matchesLocalNegation(doc, match, contextStart + context.length, regex, localNegatedClaimRegexes)) return false;

      // 行コンテキスト判定: 行頭が引用ブロック or 見出しなら除外
      const line = lineContextAt(doc.maskedText, match.index);
      if (isLineExcluded(line, quoteLineRegexes)) return false;
      if (isLineExcluded(line, headingLineRegexes)) return false;
      if (isNegativeListItemExcluded(
        doc.maskedText,
        match.index,
        matchText,
        line,
        negativeListContextRegexes,
        negativeListItemRegexes,
      )) return false;

      // 自己言及的なメタ言及: 例「『100%』と断言しない」
      const around = doc.maskedText.slice(
        Math.max(0, match.index - 8),
        Math.min(doc.maskedText.length, match.index + matchText.length + 32),
      );
      if (matchesAround(around, selfReferentialRegexes)) return false;
      if (matchesAround(around, inlineQuotedConceptRegexes)) return false;
      if (options.ignoreMentionedTerms && matchesAtCurrentPosition(
        doc, match.index, matchText.length, { start: contextStart, end: contextStart + context.length },
        termOpening, termReference, { beforeChars: 1, afterChars: 24 },
      )) return false;

      if (matchesAround(context, scopedAudienceRegexes)) return false;
      if (options.operationalRequirementExclusions === operationalRequirementExclusions
        ? matchesOwnContext(doc, match, contextStart, contextStart + context.length, regex, operationalRequirementRegexes)
        : matchesAround(context, operationalRequirementRegexes)) return false;
      if (options.boundedProjectStatusExclusions === boundedProjectStatusExclusions
        ? matchesOwnContext(doc, match, contextStart, contextStart + context.length, regex, boundedProjectStatusRegexes)
        : matchesAround(context, boundedProjectStatusRegexes)) return false;
      if (options.ignoreReportedComparisons &&
          isReportedComparison(doc, match, contextStart, contextStart + context.length, regex)) return false;
      if (useUniformCheck && (matchText === 'すべて' || matchText === '全て') &&
          isUniformSpecification(doc, match, contextStart, contextStart + context.length, regex)) return false;
      if ((matchText === 'すべて' || matchText === '全て') && matchesAtCurrentPosition(
        doc,
        match.index,
        matchText.length,
        { start: contextStart, end: contextStart + context.length },
        boundedQuantityBeforeRegexes,
        boundedQuantityAfterRegexes,
      )) return false;
      if (matchesAround(context, technicalSpecificationRegexes)) return false;

      let afterRate = null;
      if (/^(?:100|１００)[%％]$/u.test(matchText)) {
        // 「1100％」「0.100%」などの末尾を別の割合として拾わない。
        const beforeRate = doc.adjacency.before(match.index, { minSourceOffset: contextStart, maxViewChars: 12 });
        if (/[0-9０-９][.,．，]?$/u.test(beforeRate.text)) return false;
        if (options.ignoreApproximatePercentages && /(?:ほぼ|およそ|(?<![契規予節特制要])約)\s*$/u.test(beforeRate.text)) return false;
        const end = contextStart + context.length;
        if (options.ignoreDisplayPercentages && isDisplayPercentage(doc, match, contextStart, end)) return false;
        if (options.ignoreObservedPercentages && isObservedPercentage(doc, match, contextStart, end)) return false;
        // 強調やリンクで分かれた比率と単位も、同じ数値として照合する。
        afterRate = doc.adjacency.after(match.index + matchText.length, { maxSourceOffset: end, maxViewChars: 24 });
        if (/合計[はがも]?\s*$/u.test(beforeRate.text) && /^\s*未満/u.test(afterRate.text)) return false;
        if (matchesAtCurrentPosition(
          doc,
          match.index,
          matchText.length,
          { start: contextStart, end },
          closedArithmeticPercentageBeforeRegexes,
          percentageComparisonAfterRegexes,
        )) return false;
      }

      // 可視文字と原文の両方で数量表現を照合する。独自の除外条件はそのまま尊重する。
      const afterMatchFull = doc.maskedText.slice(match.index, match.index + matchText.length + 24);
      const guaranteed = afterRate && options.numericMeasureExclusions === numericMeasureExclusions &&
        isGuaranteedAchievement(afterRate);
      if (!guaranteed && (matchesAfter(afterMatchFull, numericMeasureRegexes) ||
          (afterRate && matchesAfter(matchText + afterRate.text, numericMeasureRegexes)))) return false;

      // 強いヘッジ副詞: 直前16文字に「ほぼ」「ほとんど」など
      const beforeMatch = doc.maskedText.slice(Math.max(0, match.index - 16), match.index + matchText.length);
      if (matchesAfter(beforeMatch, hedgedAdverbRegexes)) return false;

      // 断定の否定形: 「万能ではない」「完全には〜できない」
      if (matchesAfter(afterMatchFull, negatedAbsoluteRegexes)) return false;

      const afterMatchExtended = doc.maskedText.slice(match.index, match.index + matchText.length + 96);
      if (matchesAfter(afterMatchExtended, conditionNounPhraseRegexes)) return false;
      if (matchesAfter(afterMatchExtended, negatedOutlookRegexes)) return false;
      if (matchesAfter(afterMatchExtended, technicalSpecificationRegexes)) return false;

      return true;
    }).map(match => ({
      index: match.index,
      length: match[0].length,
      message: '適用範囲や例外条件の確認が必要になりやすい断定表現です。根拠、対象範囲、前提を補えるか確認してください。',
    }));
  },
};
