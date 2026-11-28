# アプリ本体

iPhone のホーム画面に置いて使う Web アプリ（PWA）。

| ファイル | 中身 |
|---|---|
| index.html | 画面 |
| style.css | 見た目 |
| app.js | 動き（学ぶ・追加・一覧・データ） |
| sw.js | 電波がなくても開けるようにする仕組み。**app を直したら中の `CACHE` の番号を上げる** |
| manifest.webmanifest | ホーム画面に置いたときの名前・アイコン |
| icon-*.png | アイコン |

## PC で試す

```
cd app
python -m http.server 8765 --bind 127.0.0.1
```
→ ブラウザで http://127.0.0.1:8765/ を開く（index.html を直接開いても動くが、オフライン用の仕組みは働かない）

## 公開（GitHub Pages）

- 公開先：https://basseng117211-cloud.github.io/tango/ （リポジトリ basseng117211-cloud/tango・Public）
- 送るのは app/ の中身だけ。更新するときは、コミットしてから単語帳フォルダで：

```
git subtree split --prefix app -b pages
git push pages pages:main
```
（sw.js の `CACHE` の番号を上げておくと、iPhone 側も新しい版に切りかわる）

## カードの作り方（AI 代 0 円）

1. アプリの「追加 → 写真から」で頼み文をコピー
2. Claude・ChatGPT・Gemini などの AI アプリで教科書などの写真を付けて、頼み文を貼って送る
3. 返ってきた「表 | 裏 | メモ」の行をアプリに貼る → 読み取る → 追加
