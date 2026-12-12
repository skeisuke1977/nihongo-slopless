# nihongo-slopless v0.2.0

同じ文に「100%」が二度出てきたら、どちらを見直しますか。

> 今期は目標を100%達成したので、来期も目標を100%達成できると保証する。

`research` でこの文を検査すると、[v0.1.2](https://github.com/skeisuke1977/nihongo-slopless/releases/tag/v0.1.2) では指摘がありませんでした。v0.2.0 の `absolute-claim` は、来期の達成を保証する**二つ目の「100%」**を指します。今期の実績だけで来期の達成まで約束できるか、書き手が確かめられます。

Node.js 20 以上と npm があれば、次のコマンドで試せます。

```bash
echo "今期は目標を100%達成したので、来期も目標を100%達成できると保証する。" | npx -y nihongo-slopless@0.2.0 - --profile research --pretty --fail-on off
```

指摘は1件で、1行24列目から始まります。`index` は23、`length` は4です。

## 6ルールで変わったこと

| ルール | 変更点 |
| --- | --- |
| `absolute-claim` | 実績の報告と将来の保証が同じ文にあっても、保証に当たる箇所を探します。本人確認の手順や、予測を打ち消す表現も考慮します。 |
| `deadline-missing` | 「支援室は週末までに会場を決め、広報課は新入生の相談会を実施する。」では、広報課の「実施する」に期限を求めます。 |
| `reader-action-missing` | 「参加者は期限までにご対応ください。」では、参加者が何をすればよいかを尋ねます。 |
| `no-numerics-claim` | 「説明会には80人が参加した。受付の待ち時間が大幅に減少した。」では、待ち時間の変化を示す数値を求めます。 |
| `citation-needed` | 同じ段落やリスト項目の中で、主張を含む文と前後各1文から出典を探します。別の調査に話が移る箇所や、申し込み用のリンクも区別します。 |
| `long-sentence` | 箇条書きの先頭の記号を文の長さから除きます。指摘の位置は原文に合わせます。 |

27ルールと9プロファイルを引き続き使えます。出典が2文以上離れていると、以前より指摘が増えることがあります。設定で `operationalRequirementExclusions`、`deadlinePatterns`、`numericPatterns` を独自に指定している場合は、[追加した既定値](https://github.com/skeisuke1977/nihongo-slopless/blob/v0.2.0/docs/roadmap/revisions.md)も確認してください。

## 検証と開発用の見本

[評価スクリプト](https://github.com/skeisuke1977/nihongo-slopless/blob/v0.2.0/docs/validation-plan.md)の `expectedFindings` に、開始位置 `index` と長さ `length` を指定できるようになりました。同じ語が何度も出てくるときに、意図した箇所を指したか確認できます。

[自作の回帰テスト](https://github.com/skeisuke1977/nihongo-slopless/blob/v0.2.0/validation/goldset.example.jsonl)を303件から369件に増やしました。指摘の種類を全件で、件数を117件で、個別の指摘を76件79か所で照合し、期待値と一致しました。実際の原稿での検出精度は用途や書き方によって変わります。

GitHub のソースには、[改訂案を読み比べる練習用の画面](https://github.com/skeisuke1977/nihongo-slopless/blob/v0.2.0/docs/roadmap/when-to-stop.md#trial)もあります。二案とも妥当で、片方の書き方を好む場合に、その両方を記録できます。

[ルールごとの検出条件と誤検出例](https://github.com/skeisuke1977/nihongo-slopless/blob/v0.2.0/docs/rules.md) · [v0.1.2 からの変更一覧](https://github.com/skeisuke1977/nihongo-slopless/compare/v0.1.2...v0.2.0)

## 謝辞

英語 Markdown 向けの [Slopless](https://github.com/seochecks-ai/slopless) の設計思想を参考に、日本語の散文向けに独立して実装しました。
