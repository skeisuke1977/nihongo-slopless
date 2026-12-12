# nihongo-slopless v0.1.2 公開ベータ

`nihongo-slopless` は、日本語の Markdown やテキストで見直したい箇所を、行番号と修正のヒントを添えて返す散文リンターです。たとえば「期限までにご対応ください」という案内文で、読者が何をすればよいのかを確認できます。

同じ入力と設定には同じ指摘を返します。AI 利用の判定や著者の推定、文章の採点は行いません。

## v0.1.2 の変更点

同じ文に実績と予測があるとき、予測の根拠を確認しやすくしました。

> 検査した6件すべてが記録と一致したので、別の施設でも必ず再現できる。

`research` プロファイルでは、`absolute-claim` が後半の「必ず」だけを指摘します。6件の照合結果から別の施設での再現性まで言えるかを確認してください。

- 条件付きの手順や否定が、同じ文の別の主張への指摘まで消してしまう場合を減らしました。
- `100%`、`１００％`、`100％`、`１００%` の4通りを扱います。目盛りや表示倍率の指定、過去の照合結果、用語の初出や用法を説明する箇所で、不要な指摘を減らしました。
- `deadline-missing` は、担当名に太字やリンクがあっても作業ごとに期限を確認します。「支援室は週末までに名簿を配り、**調整課**は新入生の相談会を実施する。」では、「実施する」の時期を確認します。

概数、語そのものへの言及、過去の照合を除外する新しい設定は、それぞれ `ignoreApproximatePercentages`、`ignoreMentionedTerms`、`ignoreReportedComparisons` です。各設定を `false` にすると該当する除外を無効にできます。条件と限界は [ルール一覧](docs/rules.md) を参照してください。

ルール数、プロファイル、出力形式は従来どおりです。同じ原稿でも指摘の数や位置が変わることがあります。

## 主な内容

- 27 個のルールと、案内文、業務文書、研究文書などに合わせた 9 種類のプロファイル
- ファイル、フォルダ、標準入力の検査と JSON / SARIF 出力
- 依頼の対象が不明な箇所や、数値や出典を補いたい主張の指摘
- 部分否定、条件節、Markdown の強調やリンクを考慮した判定
- Codex で使える `examples/AGENTS.md` と Skill の例

## 使い方

Node.js 20 以上と npm を使用します。次の例はファイルを用意せずに実行できます。

```bash
echo "対象者は期限までにご対応ください。" | npx -y nihongo-slopless@0.1.2 - --profile public --pretty --fail-on off
```

手元の文書を確認するときは `draft.md` を実際のファイル名に置き換えてください。

```bash
npx -y nihongo-slopless@0.1.2 draft.md --profile general --pretty --fail-on off
```

GitHub からソースを取得した場合は、リポジトリのルートで `node bin/nihongo-slopless.mjs examples/sloppy.md --pretty --fail-on off` を実行できます。

## 注意

- 指摘数は品質点ではありません。
- `agent-output` はAI利用の推定ではありません。
- 自作の検証データ 303 件で回帰テストを行いました。実際の原稿での検出精度は文書の種類や設定によって変わります。
- globは簡易対応です。brace展開や文字クラスは対象外です。

## 謝辞

本プロジェクトは、英語Markdown向けの [Slopless](https://github.com/seochecks-ai/slopless) の「決定論的な散文リンター」という設計思想に影響を受け、日本語文書向けに独立実装したものです。

`nihongo-slopless` is a deterministic prose linter for Japanese text and Markdown. It does not infer authorship.

