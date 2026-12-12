# nihongo-slopless v0.1.1 公開ベータ

`nihongo-slopless` は、日本語の Markdown やテキストで見直したい箇所を、行番号と修正のヒントを添えて返す散文リンターです。たとえば「期限までにご対応ください」という案内文で、読者が何をすればよいのかを確認できます。

同じ入力と設定には同じ指摘を返します。AI 利用の判定や著者の推定、文章の採点は行いません。

## v0.1.1 の変更点

期限と「100%」の判定を見直しました。ルール数、プロファイル、出力形式は従来どおりです。同じ原稿を再検査すると、指摘の数や位置が変わることがあります。

- `deadline-missing` は「午前9時までに」「14:30から」などの時刻や実施日を考慮します。「総務課は月末までに資料を配り、研修課は説明会を実施する。」では「実施する」の時期を確認します。
- `absolute-claim` は「出席者は8人中8人で、出席率は100%だった。」のように、分母と分子を明記した過去の実績を指摘から外します。
- 「表示倍率を100%に戻せば、写真の文字を100%判読できる。」では、後半の「100%」だけを指摘します。

実績や表示値も指摘したいときは、`absolute-claim` の `ignoreObservedPercentages` または `ignoreDisplayPercentages` をそれぞれ `false` にしてください。適用条件と限界は [ルール一覧](docs/rules.md) にまとめています。

## 主な内容

- 27 個のルールと、案内文、業務文書、研究文書などに合わせた 9 種類のプロファイル
- ファイル、フォルダ、標準入力の検査と JSON / SARIF 出力
- 依頼の対象が不明な箇所や、数値や出典を補いたい主張の指摘
- 部分否定、条件節、Markdown の強調やリンクを考慮した判定
- Codex で使える `examples/AGENTS.md` と Skill の例

## 使い方

Node.js 20 以上と npm を使用します。次の例はファイルを用意せずに実行できます。

```bash
echo "対象者は期限までにご対応ください。" | npx -y nihongo-slopless@0.1.1 - --profile public --pretty --fail-on off
```

手元の文書を確認するときは `draft.md` を実際のファイル名に置き換えてください。

```bash
npx -y nihongo-slopless@0.1.1 draft.md --profile general --pretty --fail-on off
```

GitHub からソースを取得した場合は、リポジトリのルートで `node bin/nihongo-slopless.mjs examples/sloppy.md --pretty --fail-on off` を実行できます。

## 注意

- 指摘数は品質点ではありません。
- `agent-output` はAI利用の推定ではありません。
- 自作の検証データ 277 件で回帰テストを行いました。実際の原稿での検出精度は文書の種類や設定によって変わります。
- globは簡易対応です。brace展開や文字クラスは対象外です。

## 謝辞

本プロジェクトは、英語Markdown向けの [Slopless](https://github.com/seochecks-ai/slopless) の「決定論的な散文リンター」という設計思想に影響を受け、日本語文書向けに独立実装したものです。

English summary: `nihongo-slopless` is a deterministic prose linter for Japanese text and Markdown; it is not an AI detector.

