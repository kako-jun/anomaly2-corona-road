# ドキュメントの索引

文書は3つの区分に分かれる。**1つの事実の正本は1か所だけ**で、他の文書は参照する。コードを変えたら、同じ PR で該当の文書を直す。

## エンジン仕様（`docs/engine/`）

どの舞台にも当てはまる。

| 文書                                              | 正本であること                                                                                                                                                              |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`game-spec.md`](engine/game-spec.md)             | ゲームの仕様（時間・異変の出現と報告・カテゴリ・字幕と台詞の進行・アクセシビリティ）、技術構成（スタック・PWA・ファイル構成）、調整値の既定、開発規約（テスト・コード規約） |
| [`anomaly-ledger.md`](engine/anomaly-ledger.md)   | 異変の台帳の書式・用語・カテゴリ・排他グループ・制作手順                                                                                                                    |
| [`dialogue-ledger.md`](engine/dialogue-ledger.md) | 台詞台帳の書式と書き方                                                                                                                                                      |
| [`audio.md`](engine/audio.md)                     | 音の基盤と、音の異変の調達方針                                                                                                                                              |
| [`save-data.md`](engine/save-data.md)             | セーブデータの保存先・スキーマ・規則                                                                                                                                        |
| [`cabinet-design.md`](engine/cabinet-design.md)   | 筐体とUIのデザインシステム（トークン・部品・画面遷移・捜査メモ・タイトル画面。コロナロードの画面の例を含む）                                                                |

## 舞台パック制作（`docs/stage-pack/`）

新しい舞台を作る。

| 文書                                                                  | 正本であること                                                                                          |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| [`stage-pack.md`](stage-pack/stage-pack.md)                           | 新しい舞台の作り方（`STAGE_DIR`・`starter/`・`starter-story/`・手順・物語・検査・完成のチェックリスト） |
| [`stage-config.md`](stage-pack/stage-config.md)                       | `stage.config.ts` の各項目、捜査メモの文面、台詞ルール、パックの構成、非画像異変の足し方                |
| [`anomaly-prompt-template.md`](stage-pack/anomaly-prompt-template.md) | 異変画像を作る共通プロンプトの定型                                                                      |

## コロナロード固有（`docs/corona-road/`）

| 文書                                     | 正本であること                                             |
| ---------------------------------------- | ---------------------------------------------------------- |
| [`story.md`](corona-road/story.md)       | 世界・事件・登場人物・結末（ストーリーと設定の唯一の正本） |
| [`overview.md`](corona-road/overview.md) | コンセプト・空気・実装状況・コロナロードの調整値・公開先   |

## その他

- ルートの [`README.md`](../README.md): プロジェクトの顔（遊び方・開発の入口）
- 作業規律と不変条件: 下の節

## 作業規律と不変条件

### コマンド

- 開発: `npm run dev`、ビルド: `npm run build`、テスト: `npm test`（1回）／`npm run test:watch`
- **全検査は `npm run check`**（CI もこれだけを呼ぶ。一覧の正本は `src/utils/checkSteps.ts`）。別の舞台パックは `STAGE_DIR=<フォルダ> npm run check`（`stage/` を別の舞台に置き換えたときは `STAGE_TESTS=engine npm run check`。[`stage-pack.md`](stage-pack/stage-pack.md)）
- Python は `uv run`（`uv run --script scripts/…`）。件数の要約は `npm run ledger:summary`（台帳が真実。文書に件数を書かない）
- Node >= 22.18（`engines`。スクリプトが TypeScript の型を Node の type stripping で読む）

### 完了の判断

- **実機（実ブラウザ）で確認してから完了とする**。jsdom は `inert` の実効・タッチ・動くノイズ・CSS の見た目を確かめられない。UI の変更は本番ビルドを静的配信して実ブラウザで見る。可視判定は `getComputedStyle` で取る。
- テストが通った・型が通ったは完了の根拠にならない。

### コード・テスト・コミット

- ESLint / Prettier に従う（pre-commit は Husky + lint-staged）。TypeScript は strict。フックを使い、クラスコンポーネントは使わない。部品は小さく。複雑なゲームロジックにはコメント。
- 機能を足すとき: 先に文書を直す → ブランチを切る → TypeScript で実装 → テストを足す → README を直す。詳細: [`game-spec.md`](engine/game-spec.md) の「開発規約」。
- テストは実装の隣に `*.test.ts(x)`。純関数は node 環境、フック・部品は先頭に `// @vitest-environment jsdom`。
- コミットメッセージは日本語の Conventional Commits、末尾に Issue 番号（例: `docs: … (#501)`）。

### 守る不変条件

- **台帳は唯一の正本**。異変は台帳（`stage/anomalies.yaml` とエンジンの `src/engine/anomalies.yaml`）だけに書き、コードに ID の表を持たない。件数・進捗は台帳から出す。書式: [`anomaly-ledger.md`](engine/anomaly-ledger.md)。台詞も台帳（`stage/dialogue/`）が唯一の正本: [`dialogue-ledger.md`](engine/dialogue-ledger.md)。
- **エンジンは舞台の名前を知らない**。舞台のもの（名前・セーブのキー・カメラ・物語・文面）は舞台パックの設定（`stage.config.ts`・`notes.ts`・`effects.ts`）に書く。`src/` に舞台固有の名前・ID・フラグ名・グループ名を書かない。台帳の中のパスはフォルダ名によらず論理名 `stage/`。パックは環境変数 `STAGE_DIR` で選ぶ。境界: [`stage-pack.md`](stage-pack/stage-pack.md)・[`stage-config.md`](stage-pack/stage-config.md)。
- **文書はコードと同じ PR で直す**。コードを変えたら該当の文書を確かめ、事実の正本は1か所に置いて他は参照にする（文書を足したらこの索引とルートの README に載せる）。
- **セーブの形は1か所**: [`save-data.md`](engine/save-data.md)。
