import { patternAlternationRegex, stringList } from '../utils.mjs';

const readerRequestPatterns = [
  '(?:ご)?(?:確認|対応|注意|協力|理解)(?:ください|してください)',
  '(?:ご)?(?:確認|対応|注意|協力|理解)(?:を)?(?:お願い(?:します|いたします|申し上げます)|よろしくお願い(?:します|いたします|申し上げます))',
  '(?:ご)?(?:確認|対応|注意|協力|理解)のほど(?:よろしく)?お願い(?:します|いたします|申し上げます)',
];

const concreteContextPatterns = [
  '提出',
  '申請',
  '登録',
  '予約',
  '連絡',
  '参加',
  '支払(?:い)?',
  '記入',
  '入力',
  '添付',
  '送信',
  '送付',
  '返信',
  '回答',
  'フォーム',
  'リポジトリ',
  'Issue(?:ページ)?',
  'issue(?:ページ)?',
  '窓口',
  '問い合わせ(?:先)?',
  '問合せ(?:先)?',
  '場所',
  '会場',
  'URL',
  'リンク',
  '別紙',
  '別添',
  '上記',
  '一覧',
  '手順',
  '項目',
  '資料',
  '書類',
  '持ち物',
  '担当',
  'メール',
  '電話',
  '受付',
  '方法',
  '氏名',
  '所属',
  '日時',
  '日程',
  '時間',
  '時刻',
  '注文番号',
  '購入日',
  'ファイル',
  'チェックリスト',
  '表(?:を|[0-9０-９一二三四五六七八九十])',
  '図(?:を|[0-9０-９一二三四五六七八九十])',
  '足元',
  '段差',
  '車両',
  '通路',
  '階段',
  '火気',
  '高温',
  '低温',
  '休館',
];

function buildRegex(values, flags = 'u') {
  const source = stringList(values).join('|');
  return source ? new RegExp(source, flags) : null;
}

function isInsideJapaneseInlineQuote(text, matchIndex) {
  const before = text.slice(0, matchIndex);
  const openSingle = (before.match(/「/gu) || []).length;
  const closeSingle = (before.match(/」/gu) || []).length;
  const openDouble = (before.match(/『/gu) || []).length;
  const closeDouble = (before.match(/』/gu) || []).length;
  return openSingle > closeSingle || openDouble > closeDouble;
}

function isSameSection(a, b) {
  return a && b && a.structureSectionIndex === b.structureSectionIndex;
}

// 「参加者は」の「参加」は宛先。「参加方法」「参加者名簿」「参加者を」は
// 確認対象になり得るので残す。宛先を除くのは依頼のある文の照合時だけ。
const readerRole = /(?:参加|提出|申請|登録|予約|回答|送信|受付|記入|入力|連絡|支払)(?:希望|予定|担当)?者|担当者/gu;
const addressTitle = /^(?:の(?:方々?|皆様|皆さま|皆さん|みなさま)|各位|様)/u;
const addressParticle = /^(?:は|も|には|へ(?!の)|におかれましては|と(?=[一-龯]{1,6}者は))/u;

function nearbyContext(doc, sentence, sentenceIndex, windowChars, skipAddressees) {
  let start = sentence.start;
  let end = sentence.end;

  const previous = doc.sentences[sentenceIndex - 1];
  if (isSameSection(previous, sentence) && sentence.start - previous.end <= windowChars) {
    start = Math.max(previous.start, sentence.start - windowChars);
  }

  const next = doc.sentences[sentenceIndex + 1];
  if (isSameSection(sentence, next) && next.start - sentence.end <= windowChars) {
    end = Math.min(next.end, sentence.end + windowChars);
  }

  if (!skipAddressees) return doc.maskedText.slice(start, end);
  const body = sentence.text.replace(readerRole, (role, offset) => {
    const after = doc.adjacency.after(sentence.start + offset + role.length, {
      maxSourceOffset: sentence.end, maxViewChars: 18,
    });
    const suffix = after.text.trimStart();
    const rest = suffix.replace(addressTitle, '');
    const salutation = rest !== suffix && /^[ \t]*[、,：:\r\n]/u.test(rest);
    return salutation || addressParticle.test(rest.trimStart()) ? ' ' : role;
  });
  return doc.maskedText.slice(start, sentence.start) + body + doc.maskedText.slice(sentence.end, end);
}

function hasConcreteContext(text, concreteRegex) {
  if (concreteRegex && concreteRegex.test(text)) return true;
  return /(https?:\/\/|doi:|DOI:|出典[:：]|参考文献|引用|表\s*[0-9０-９]+|図\s*[0-9０-９]+)/u.test(text);
}

export const rule = {
  id: 'reader-action-missing',
  defaultSeverity: 'warning',
  description: '読者への依頼で、確認対象や次の行動が見えにくい表現を検出します。',
  defaultOptions: {
    readerRequestPatterns,
    concreteContextPatterns,
    contextWindowChars: 80,
  },
  suggestion: '対象や具体的な行動に加えて、必要なら期限、連絡先、手順を補えるか確認してください。',
  run({ doc, options }) {
    const requestRegex = patternAlternationRegex(options.readerRequestPatterns);
    if (!requestRegex) return [];

    const concreteRegex = buildRegex(options.concreteContextPatterns);
    const contextWindowChars = Number.isFinite(options.contextWindowChars)
      ? options.contextWindowChars
      : 80;

    const findings = [];

    for (let sentenceIndex = 0; sentenceIndex < doc.sentences.length; sentenceIndex += 1) {
      const sentence = doc.sentences[sentenceIndex];
      if (sentence.structureKind === 'quote') continue;

      const requests = [...sentence.text.matchAll(requestRegex)];
      if (requests.length === 0) continue;
      const contextText = nearbyContext(doc, sentence, sentenceIndex, contextWindowChars,
        options.concreteContextPatterns === concreteContextPatterns);
      if (hasConcreteContext(contextText, concreteRegex)) continue;

      for (const match of requests) {
        if (isInsideJapaneseInlineQuote(sentence.text, match.index)) continue;

        findings.push({
          index: sentence.start + match.index,
          length: match[0].length,
          message: '読者への依頼ですが、確認対象や次の行動が本文だけでは見えにくい表現です。対象や具体的な行動に加えて、必要なら期限、連絡先、手順を補えるか確認してください。',
        });
      }
    }

    return findings;
  },
};
