# 異変差分アセット

ゲームは台帳 `stage/anomalies.yaml` を直接読み、この透過 WebP を基準写真に重ねて異変として出す（仕組みは `docs/engine/game-spec.md` の Anomaly System）。ここに置いた画像は台帳に登録して初めてゲームに出る。

共通のカメラ画像に、小さく切り抜いた透過 WebP を重ねる。座標は元画像の左上を原点とするピクセルで、表示時は画像全体と一緒に同率で拡大縮小する。合成済み全画面はゲーム配布用として保存しない。コミットするのはこの透過 WebP だけで、制作時の生成元・マスク・比較画像は残さない(制作手順は `docs/engine/anomaly-ledger.md` の「ワークフロー」)。

各差分の配置・寸法・要素ID・制作状態は台帳 `stage/anomalies.yaml` が正本で、ここには一覧を複製しない（件数は `npm run ledger:summary`）。
