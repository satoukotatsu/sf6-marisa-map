# スト6 マリーザ 立ち回りマップ

ストリートファイター6のマリーザについて、置き技、差し込み技、対空・守りから始まる展開をまとめたページです。コンボ、起き攻め、ガードされた後の択を、技ごとに枝を開きながら確認できます。キャラ対策として、ケン戦の立ち回りとガード後の反撃候補も載せています。

https://satoukotatsu.github.io/sf6-marisa-map/

[マリーザテスト](https://satoukotatsu.github.io/sf6-marisa-map/quiz.html)では、技が当たった後に何を入れるかを、方向とボタンで答えられます。問題は25問あり、1回に10問が出ます。

## 数値の出典

フレームの数値と主なコンボは、[SuperCombo Wiki](https://wiki.supercombo.gg/w/Street_Fighter_6/Marisa) と [dood](https://dood.gg/en/street-fighter-6/marisa/) を参考にしています。動画のリンク先は、[レイ / Ray さんのマリーザ解説](https://www.youtube.com/watch?v=cCZ1Mi5uUCk)です。

対ケンの数値は、公式フレーム表（[ケン](https://www.streetfighter.com/6/ja-jp/character/ken/frame)、[マリーザ](https://www.streetfighter.com/6/ja-jp/character/marisa/frame)）の2026年12月24日時点の値です。考え方は、[シュート選手](https://www.youtube.com/watch?v=SLgesYfM37A)、[ナウマン選手](https://www.youtube.com/watch?v=YHWgYA9b2b4)、[スト6初心者応援チャンネル](https://www.youtube.com/watch?v=-kRnG71NyHY)、[おらりん選手](https://www.youtube.com/watch?v=CDKb8rC7JSs)の動画を参考にしています。4本とも2023年から2025年の公開で、その後の調整は反映されていません。

起き攻めなどの一部はフレームの計算で求めた値で、実機では未検証です。

## 編集

マップは `index.html`、テストは `quiz.html` です。テストの問題と答えは `quiz.html` の `QUIZ` にあり、マップを直してもテストには反映されません。技のフレームとダメージの数値は `combo.js` にあります。`main` にプッシュすると、GitHub Pages に反映されます。

### コンボのLinter

```
node lint-combos.mjs
```

マップのコンボ表記を読み、発生と有利フレームの計算でつながらない行を一覧にします。`--all` を付けると、計算できない行と対象外の行も出ます。つながらない行があるときの終了コードは1です。

距離は計算に含みません。吹き飛んだ後の追撃は「計算できない」に分類されます。

非公式のファンサイトです。Street Fighter 6 © CAPCOM
