# Switch ソフト管理

Nintendo Switch / Switch 2 のパッケージ版ソフトを一覧で管理するページです。

- 検索・「持っている／持っていない／購入日なし」の絞り込み・機種別表示
- リスト／小／大の表示切替、発売日・タイトル・購入日での並び替え
- タップで「持っている」に登録（購入日は今日が自動で入り、あとから変更可）
- 一覧にないソフトの手動追加、バックアップの保存と読み込み

## しくみ

- `index.html` … ページ本体。所持データはブラウザ（localStorage）に保存
- `data/games.json` … ソフト一覧。GitHub Actions が毎週月曜の朝に任天堂公式サイトから取得して更新
- `data/debug.json` … 取得結果の確認用
- `scripts/fetch_games.py` … 取得スクリプト（Python 標準ライブラリのみ）

手動で更新したいときは、GitHub の「Actions」→「ソフト一覧の自動更新」→「Run workflow」。
