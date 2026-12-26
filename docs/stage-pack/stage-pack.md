# 新しい舞台の作り方（舞台パック）

エンジンはそのままに、**写真（カメラ画像8枚）と異変を足すだけ**で別のゲームを作れるようにする（#501）。この文書は作り方の通し手順と完成のチェックリスト。各項目の細部は次の文書が正本で、ここからは参照する。

| 知りたいこと                                                                             | 文書                                                                                           |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `stage.config.ts` の各項目・捜査メモの文面・台詞ルール・パックの構成・非画像異変の足し方 | [`stage-config.md`](stage-config.md)                                                           |
| 台帳（異変）の書式・用語・カテゴリ                                                       | [`../engine/anomaly-ledger.md`](../engine/anomaly-ledger.md)                                   |
| 台詞台帳の書式                                                                           | [`../engine/dialogue-ledger.md`](../engine/dialogue-ledger.md)                                 |
| 異変の画像を作るプロンプトの定型                                                         | [`anomaly-prompt-template.md`](anomaly-prompt-template.md)                                     |
| セーブ・音                                                                               | [`../engine/save-data.md`](../engine/save-data.md)・[`../engine/audio.md`](../engine/audio.md) |

## 1. 考え方

- **エンジン**は `src/`・`public/`・`scripts/`・`docs/engine/`。**舞台パック**は1つのフォルダ（データだけ）。新しいゲームは、リポジトリをコピーして舞台パックを替えて作る。
- **カメラは8台**。台数は設定ではなくエンジンの前提（#501 決定済み）。写真は 3:4。許容は `幅 / 高さ` が 0.75 から **0.002 未満**のずれ（675×900・676×900 は可、640×480・900×676 は不可。`stage-config.md`「エンジン側の前提」、実装は `src/utils/webpSize.ts` の `isPhotoAspect`）。`npm run check:stage-pack` が検査する。
- エンジンのコード（`src/`）は舞台の名前・フラグ・グループを書かない。舞台のものはすべてパックに置き、エンジンは設定と台帳を読むだけにする。

## 2. パックの切り替え（`STAGE_DIR`）

- 環境変数 **`STAGE_DIR`** が、ゲームが読むパックのフォルダ名（リポジトリの根の直下の1フォルダ。既定は `stage`）。実装は `src/utils/stageDir.ts`（Node 側）と `scripts/stage_dir.py`（Python 側）。
- ゲーム（ブラウザ側）は `@stage/` の別名でパックを読む。別名の先は `vite.config.ts` の `resolve.alias` が `STAGE_DIR` に向ける。`tsconfig.json` の `paths` は `stage/` 固定で環境変数に追従できないため、`npm run typecheck`（`scripts/typecheck.mjs`。`npm run build` の先頭でもある）が、`STAGE_DIR` が既定以外のときだけ使い捨ての設定（`@stage/*` をそのパックに向け、コロナロードのデータを読むテスト `src/test/stageBoundTests.ts` を除く）で `tsc -p` を走らせ、エンジンの型に対してそのパックを検査する。素の `tsc` は `stage/` 基準。
- **台帳の中のパスは、フォルダ名によらず論理名 `stage/`**（例: `overlay: stage/overlays/cam01/x.webp`、`base_photo: stage/public/images/cam1.webp`）。実際に読むときだけ `STAGE_DIR` のフォルダに読み替える。**ビルド・検査のエラー文は、パックのファイルを実際のフォルダ名で言う**（`my-game/dialogue/spawn-hints.yaml`。論理名 `stage/` ではない。台帳に書く `stage/overlays/...` などはそのまま）。

```bash
STAGE_DIR=starter npm run build   # starter/ をビルド
STAGE_DIR=starter npm run dev     # starter/ で開発サーバー（起動して画面を見る）
STAGE_DIR=starter npm run check   # starter/ の全検査
```

## 3. `starter/`・`starter-story/`（最小の完成パック）

`starter/` は、ビルドが通り1周遊べる最小のパック（物語なし）。**`starter-story/`** はそれに物語（人物・最終人物・エンディング・解放グループ）を足した、**物語ありの見本パック**（§5）。どちらもコロナロードのものは何も入っていない。物語のある舞台は `starter-story/`、無い舞台は `starter/` から始める。

| 部分                   | 中身                                                                                                      |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| `stage.config.ts`      | 名前・セーブのキー・URL・アイコン・型番プレート・カメラ8台・台詞ルール。`story: null`                     |
| `notes.ts`             | エンジンの最小テンプレート `DEFAULT_STAGE_NOTES` をそのまま再エクスポート                                 |
| `effects.ts`           | 空の登録 `{}`                                                                                             |
| `effects.css`          | 舞台独自の効果の CSS（空）                                                                                |
| `anomalies.yaml`       | 画像異変の仮置き8件（カメラごとに1件）                                                                    |
| `overlays/`            | 仮置きの正方形などの透過 WebP                                                                             |
| `dialogue/`            | 最小の台詞（全行に `en` あり。設定の `minCounts` は書いてある数と同じ）                                   |
| `fonts/note-chars.txt` | 捜査メモのフォントの字の一覧（**生成物**）                                                                |
| `public/`              | 仮置きのカメラ写真8枚（676×900）・ロゴ・型番プレート・アイコン5枚・日本語フォント2本のサブセット（woff2） |

`starter-story/` は上の表と同じ構成に、物語の部分（§5 の表）が入っている。

**無い任意の素材**: 声（音声ファイル）、歩く影、天井灯の切り抜き、オープニング動画、捜査メモの落書き、`production/`。これらを必要とするエンジンの異変（RT-FEED-09 / 10 / 30〜36、声の異変）は、素材を登録しない舞台では**自動で抽選から外れる**（ビルドは通る）。`npm run check:stage-pack` が一覧する。

## 4. 新しい舞台を作る手順

1. **リポジトリをコピー**し（新しいリポジトリにする）、`npm ci` で依存を入れる。`npm ci` の終わりに `npm audit` の警告（例: 20 vulnerabilities）が出るが、**気にしなくてよく、`npm audit fix --force` は実行しない**（依存が壊れる）。警告は開発時のツール（vite・vitest・eslint など）の依存だけで、ゲームとして配る部分（`react`・`react-dom`）は `npm audit --omit=dev` が 0 件。
2. **パックを用意する**。次のどちらか。
   - `stage/`（コロナロード）を別の名前に退避して（消してもよい）、`starter/`（物語があれば `starter-story/`）を `stage/` として置き換える。既定の `STAGE_DIR` のまま動く。**`mv` と `cp -r` は必ず続けて実行する**（`mv` を忘れると `stage/` が残っているので `cp -r` は `stage/starter/` に入れ子で入り、何も置き換わらない）。

     ```bash
     mv stage stage-corona
     cp -r starter stage          # 物語ありなら: cp -r starter-story stage
     STAGE_TESTS=engine npm run check
     ```

     コロナロードのデータを読むテストは、この舞台では通らない（`src/test/stageBoundTests.ts` が一覧の正本）。**検査は `STAGE_TESTS=engine npm run check`**（テストは `test:engine`、型検査もそのテストを除く）。付けずに `npm run check` を走らせると、コロナロードのデータを前提にしたテストと型検査が落ちる（そのテストファイルを消すなら付けなくてよい）。この手順（`starter` も `starter-story` も、`cp -r` ＋ `STAGE_TESTS=engine npm run check`）で全検査が通ることを #501 P10・P11 で確かめた。`npm run check` は `stage/` 以外のパックか `STAGE_TESTS=engine` のとき、全テストの代わりに `test:engine` を走らせる。

   - `starter/` をコピーして自分のフォルダ名にし、いつも `STAGE_DIR=<フォルダ>` を付ける。

3. **写真を替える**。カメラ8枚を `<パック>/public/images/cam1.webp`〜`cam8.webp` に置き、`stage.config.ts` の `cameras[].width` / `height` に実寸（px）を書く。**形は 3:4（`幅 / 高さ` が 0.75 から 0.002 未満。675×900・676×900 は可、640×480 は不可）**。写真の実寸と設定の `width` / `height` の食い違い、3:4 でないことは `npm run check:stage-pack` が写真ごとに名指しする。
4. **異変を足す**。透過 WebP を `<パック>/overlays/camNN/` に置き、`<パック>/anomalies.yaml` に台帳の項目を書く（`id`・`camera_id`・`category`・`anomaly_type`・`overlay`・`overlay_origin`・`dimensions`・`memo` など。書式は [`../engine/anomaly-ledger.md`](../engine/anomaly-ledger.md)、画像を作るプロンプトは [`anomaly-prompt-template.md`](anomaly-prompt-template.md)）。**カメラごとに制作済みの画像異変が1件以上**要る。`overlay_origin`（左上の位置）と `dimensions` は**そのカメラの写真の範囲内**に収める（`x ≥ 0`・`y ≥ 0`・`x + 幅 ≤ 写真の幅`・`y + 高さ ≤ 写真の高さ`。はみ出すと `npm run check:stage-pack` が異変の ID を挙げて落ちる）。カテゴリ（Camera / Object / Environment / Person / Surreal）は正しく付け、見つけやすさ（難しさ）を考えて足す。コードの変更は要らない（ゲームは台帳をそのまま読む）。**`starter/` の異変（`ST-01-sample-box` など）を作り直したら、その ID を指す台詞も作り直す**（次の手順）。
5. **台詞を書く**。`<パック>/dialogue/`（書式は [`../engine/dialogue-ledger.md`](../engine/dialogue-ledger.md)）。**`starter/` の異変 ID を指す台詞が2ファイルある: `spawn-hints.yaml`（出現ヒント）と `anomaly-lines.yaml`（異変ごとの専用の会話）。手順4で異変を作り直したら、この2つも自分の ID で作り直す**（残すと、`when.anomaly` の ID が台帳に無いとしてビルドが落ちる。`check:stage-pack` はその旨を添えて指摘する）。出現ヒントは制作済みの画像異変ごとに **`dialogue.minSpawnHints` 件以上**（ID は `spawn-hint-<異変ID>-NN`。場所だけを言い、何が起きているかは言わない）。条件ごとの通り数は `dialogue.minCounts` 以上。日本語字幕の書式（読点・句点なし、全角数字、文節の区切り）と、全行に `en` を付けることは台詞台帳の文書に従う。
6. **設定を書き換える**。`stage.config.ts` の名前・セーブのキー（他の作品と同じにしない）・URL・共有文・アイコン・型番プレート・タイトル・台詞の話者を新しい作品のものにする（項目は [`stage-config.md`](stage-config.md)）。`index.html` は変えない（下の「`index.html` の穴埋め」）。
7. **フォントを作り直す**。捜査メモの文面（`notes.ts`）・台帳の `memo` を変えたら、字の一覧とサブセットを作り直す。**順序は「先に `build:note-chars`（一覧）、次にフォント」**。一覧より先にフォントを作ると、新しい字のグリフが無いフォントができる。

   ```bash
   # 元のフォント（SIL OFL）を、リポジトリの外のフォルダに一度だけ取得する
   mkdir -p ~/fonts && cd ~/fonts
   curl -LO https://raw.githubusercontent.com/google/fonts/main/ofl/zenkurenaido/ZenKurenaido-Regular.ttf
   curl -LO https://raw.githubusercontent.com/google/fonts/main/ofl/yomogi/Yomogi-Regular.ttf
   cd <リポジトリ>
   # すでに TTF を取得済みなら、それをそのまま使える（置き場所はどこでもよい。次の手順で絶対パスにする）

   # 1. 先に一覧を作り直す（<パック>/fonts/note-chars.txt。生成物なので手で直さない）
   STAGE_DIR=<フォルダ> npm run build:note-chars
   # 2. 次にフォントを作り直す（元の TTF は「パスで」渡す。ファイル名が書体を決めるので ZenKurenaido-Regular / Yomogi-Regular のまま）
   STAGE_DIR=<フォルダ> uv run --script scripts/build-note-fonts.py build "$HOME/fonts/ZenKurenaido-Regular.ttf" "$HOME/fonts/Yomogi-Regular.ttf"
   # 3. 確かめる
   STAGE_DIR=<フォルダ> npm run check:note-fonts
   ```

   **TTF は絶対パスで渡す**（相対パスだと `FileNotFoundError` になる）。プロキシ環境などで `curl` が失敗する（証明書エラーなど）ときは、`curl` の証明書の設定（`--cacert` や `CURL_CA_BUNDLE`）を直すか、別の経路で TTF をブラウザなどから取得して `~/fonts/` に置けばよい。

   別の舞台の woff2 サブセットを元にしても作れるが、一覧の字がそのサブセットに全部あることが条件（足りなければ元の TTF から）。**古い一覧・古いフォントは検査が落とす**: 一覧がメモの文面・台帳の `memo` の字を欠くと `npm run check:stage-pack` が「`note-chars.txt` is out of date」、フォントが一覧の字を欠くと `check:stage-pack` と `check:note-fonts` が「no glyph for …」と言い、どちらも「先に `build:note-chars`」と添える（`stage-config.md`「フォント」）。

8. **検査する**。`npm run check:stage-pack`（足りない必須部分があれば失敗し、足すものを言う。任意部分は一覧だけ）、続けて `npm run check`。

### `index.html` の穴埋め

`index.html` は舞台によらず1つで、タイトルとアイコンは設定から入る（`src/utils/stageHtml.ts`）: `%STAGE_TITLE%`、`%STAGE_SHORT_TITLE%`（iOS のホーム画面の名前）、`%STAGE_ICON_*%`（favicon 32 / 16・iOS 用）、`%STAGE_LOGO%`、`%STAGE_MODEL_PLATE%`、`%STAGE_STORY_SKETCHES%`（物語の人物の似顔絵の先読みリンク。`story` の人物ごとに1本。`story: null` の舞台では出ない）。

## 5. 物語を足す（`story` が `null` でないとき）

`starter/` は `story: null`（人物もエンディングも無い）。物語を持たせるときは **`starter-story/`**（物語ありの見本パック。コピーすればビルドが通り、1周遊べる）から始める。`starter/` に物語を足していくより、`starter-story/` を元にして自分の人物・文面に替える方が早い。

### `starter-story/` の使い方

- **そのまま動かす**: `STAGE_DIR=starter-story npm run build` / `npm run dev` / `npm run check`（全検査。`STAGE_TESTS=engine` は不要）。コロナロードの文言・素材は入っていない。
- **新しい物語の舞台にする**: `cp -r starter-story stage`（コロナロードの `stage/` は退避）して `STAGE_TESTS=engine npm run check`、または `starter-story` をコピーして自分のフォルダ名にし `STAGE_DIR=<フォルダ>` を付ける（§4 の手順2）。以降の手順3〜8は `starter/` と同じ。
- **中身**（仮置きなので、自分のものに替える）:
  - `stage.config.ts` の `story`: `steps`（人物 `first`・`second`。見つかる順）、`final`（最終人物 `last`。`pacing`・`endingCamera`＝エンディングの絵 `/images/ending.webp`・`endingFade`）、`gated`（解放グループ `late`。`second` を見つけると解放）。`dialogue.minCounts.closingAfterFinal: 1`。
  - `dialogue/flags.yaml`（人物3人のフラグと前触れ2つ）・`dialogue/story.yaml`（フラグごとの会話）・`dialogue/closing.yaml`（最終人物の発見後の `final: true` 4袋と `result: ending`）・`dialogue/spawn-hints.yaml`（人物・解放グループの異変の分を含む）。
  - `anomalies.yaml`: 人物3件（`story_flag`・カテゴリ `person`・別々のカメラ）と、解放グループ（`group: late`）2件。
  - `notes.ts`: 人物ごとの段階（`start`・`none`・`first`・`second`・`last`）・`finalFound`・`ending` のメモ文面。
  - 絵: 人物の似顔絵 `public/note/person-*.svg`（捜査メモの枠）と、エンディングの絵 `public/images/ending.webp`（仮置き。カメラ写真と同じ大きさ・3:4。設定に大きさを書く欄は無く、`npm run check:stage-pack` が実寸の 3:4 だけを検査する。タイトルのロゴなど他の絵は 3:4 でなくてよい）。人物の似顔絵はこのパックの `public/` に置ける（エンジンの `public/note/` にある絵と同じ名前は使えない）。`index.html` の先読みは `story` から入る。
  - フォント: `fonts/note-chars.txt` と woff2 は `starter-story` のメモ文面・台帳の `memo` から作ってある（文面を替えたら手順7）。
- **腐らない保証**: `src/stage/starterStory.test.ts` が `starter-story/` を直接読み、ビルドと同じ物語の検査（`checkStory`・メモ文面・最小の会話数・必須部分の一覧）を通す。`STAGE_DIR=starter-story npm run check` は、それをビルドして1周遊ぶ（`src/stage/stageLap.test.tsx`）ところまで含む。

検査の本体は `src/utils/storyConfig.ts` の `checkStory`、項目の意味は [`stage-config.md`](stage-config.md)「物語（story）」。

物語が求めるもの:

| 部分                    | 求めること                                                                                                                                                                  |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `story` の設定          | `steps`（最終人物より前に見つかる人物。見つかる順）・`final`（最終人物のフラグ・似顔絵・`pacing`・`endingCamera`・`endingFade`）・`gated`（解放グループ。無ければ `null`）  |
| `dialogue/flags.yaml`   | 人物のフラグ（出現条件と、前の人物を求める `requires`）。出来事の `trigger: gatedAppeared` / `finalDue`（解放グループの前触れ、最終人物の前触れ）                           |
| 台帳                    | 人物ごとに `story_flag: <フラグ>` の画像異変を1件（カテゴリは `person` のみ、カメラごとに1件）。解放グループの異変は `group: <名前>`（`gated.group` と同じ）                |
| `dialogue/story.yaml`   | フラグごとの会話                                                                                                                                                            |
| `dialogue/closing.yaml` | 最終人物の発見後の終わりの会話（夜明け・撤収 × ノルマ達成・未達の4袋に `final: true`、それぞれ `dialogue.minCounts.closingAfterFinal` 通り以上）と、`result: ending` の会話 |
| `notes.ts`              | 人物ごとに段階を1つ（`start`・`none`・人物のフラグ）、`finalFound`、`ending`                                                                                                |
| 絵                      | 人物の似顔絵（捜査メモの枠）と、エンディングの絵（`endingCamera.image`。9台目の仮想カメラ）                                                                                 |

物語のある舞台が足りないものは、`npm run check:stage-pack` とビルドが一覧・指摘する。物語が無いのに物語用の書き方をするとビルドが落ちる（`stage-config.md`「物語なしの舞台」）。

## 6. 非画像異変

エンジンには筐体・映像・音・操作の異変（RT-\*）が同梱で、素材が要らないものはそのまま抽選に出る。舞台独自の非画像異変は、台帳の項目と `<パック>/effects.ts` の登録の2つで1件になる。足し方・素材（歩く影・照明の切り抜き・声）・検査は [`stage-config.md`](stage-config.md)「非画像異変の足し方」が正本。声などの素材は任意で、無ければ該当する異変が抽選から外れるだけ。

## 7. 検査

`npm run check`（`scripts/check.mjs`）が全検査を順に実行する。一覧の正本は `src/utils/checkSteps.ts` の `CHECK_STEPS`。**失敗しても最後まで全部走り**、最後に要約と終了コードを返す。CI（`.github/workflows/ci.yml`）は `npm ci` と `npm run check` だけを呼ぶ。

| 段階（`id`）         | 内容（`label`）                                                                    | 走る条件                                   |
| -------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------ |
| `stage-pack`         | The stage pack has every required part (optional ones are listed)                  | いつも                                     |
| `lint`               | Lint                                                                               | いつも                                     |
| `fullwidth`          | Fullwidth digits in Japanese dialogue                                              | いつも                                     |
| `spawn-hints`        | Spawn hints (the stage settings say how many per anomaly)                          | いつも                                     |
| `dialogue-counts`    | Dialogue counts per condition (quota / situation)                                  | いつも                                     |
| `test`               | Tests (all of them)                                                                | 既定のパック（`stage/`、コロナロード）のみ |
| `test-starter`       | Tests of the starter pack (the starter builds and plays one lap)                   | 既定のパックのみ                           |
| `test-starter-story` | Tests of the starter pack with a story (it builds and plays one lap)               | 既定のパックのみ                           |
| `test-engine`        | Tests that do not read the default pack (stage/) (the engine's and the pack's own) | 別のパック、または `STAGE_TESTS=engine`    |
| `composite-selftest` | Selftest of composite-polygon.py                                                   | いつも                                     |
| `bezel`              | Monitor frame picture vs CSS opening and clip-path                                 | いつも                                     |
| `bezel-overlays`     | No image anomaly under the area the monitor frame hides (#457)                     | いつも                                     |
| `note-fonts`         | Note fonts have every listed character                                             | いつも                                     |
| `build`              | Type check & build                                                                 | いつも                                     |

テストの種類:

- `npm test`: すべて（コロナロード自身のパック用）。
- `npm run test:engine`（`STAGE_TESTS=engine`）: `src/test/stageBoundTests.ts` に挙げた、コロナロードのデータを読むテストを除く。
- `npm run test:starter` / `npm run test:starter-story`（`STAGE_DIR=starter` / `starter-story` とエンジンのテスト）。
- **1周テスト** `src/stage/stageLap.test.tsx`: 選んだパック（`STAGE_DIR`）が何であれ、パックが満たすべきこと（カメラ8台に画像異変・overlay・会話の種類・出現ヒントの件数・物語があれば最終人物の後の終わりの会話とエンディング・メモ文面）と、1周（START → 正しい報告 → 夜明け）を実際に遊ぶ。物語あり／なしの両方に使え、パック固有の断言（名前・件数）を持たない。`npm run check` は、どのパックでも（コロナロード自身・`starter`・`starter-story`・フォークの舞台）これを走らせる。

実ブラウザが要る検査（`check:title`・`check:foot`・`check:scroll`・`check:note-wrap` など）は `npm run check` に入っていない。UI の変更は実ブラウザで確認する（`../engine/game-spec.md` の Testing）。

### 完成のチェックリスト

`npm run check:stage-pack`（`src/utils/stagePackCheck.ts`）の出力と同じ区分。必須が足りなければ失敗し、1件ごとに足すものを言う。任意は一覧され、無いときのゲームの動きが書いてある。

| 区分 | 項目                                                                                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 必須 | `stage.config.ts`・`anomalies.yaml`・`notes.ts`・`effects.ts`・`effects.css`・`fonts/note-chars.txt`・日本語フォント2本（`public/fonts/note-zen-kurenaido.woff2`・`note-yomogi.woff2`）    |
| 必須 | `dialogue/flags.yaml`（フラグが1つ以上）と台詞の全ファイル（会話の無いものは `dialogues: []`）                                                                                             |
| 必須 | 設定が指す画像: カメラ写真8枚・タイトルのロゴ・型番プレート・アイコン5枚（物語があればエンディングの絵と人物の似顔絵、設定したオープニング動画）                                           |
| 必須 | 写真: 実寸が設定の `width` / `height` と一致し、3:4（0.75 から 0.002 未満）。overlay の位置と寸法が、そのカメラの写真の範囲内、かつ台帳の `dimensions` が overlay 画像（WebP）の実寸と一致 |
| 必須 | フォント: `fonts/note-chars.txt` がメモの文面・台帳の `memo` の字を全部含み、2本の woff2 が一覧の字を全部持つ（古ければ「先に `build:note-chars`」と言って落ちる）                         |
| 必須 | 台帳: 全カメラに制作済みの画像異変が1件以上、`overlay` と `memo_image` のファイルが実在する                                                                                                |
| 必須 | 台詞: 条件ごとの通り数が `dialogue.minCounts` 以上、制作済みの画像異変ごとの出現ヒントが `dialogue.minSpawnHints` 件以上                                                                   |
| 必須 | 捜査メモの文面がビルドの検査（段階・行数・`knownFrom`）を通る                                                                                                                              |
| 必須 | `effects.ts` の登録が台帳と合い、登録が指すファイル（歩く影・切り抜き）が実在する                                                                                                          |
| 任意 | オープニング動画（無ければタイトルからそのままゲームへ）                                                                                                                                   |
| 任意 | 台詞の `en`（無い行は英語環境でも日本語のまま。`npm run check:subtitle-en`）                                                                                                               |
| 任意 | 画像異変ごとの専用の会話 `anomaly-lines.yaml`（無ければ共通の誤報の会話）                                                                                                                  |
| 任意 | 捜査メモの文面を自分のものにする（最小テンプレートのままだと、メモに書くことが少ない）                                                                                                     |
| 任意 | 物語（`story: null` なら、人物もエンディングも無い）                                                                                                                                       |
| 任意 | エンジンの異変が求める素材（歩く影・天井灯の切り抜き）と声（無ければ該当の異変が抽選から外れる）                                                                                           |
| 任意 | `production/camera-element-inventory.md`（制作スクリプトと歩く影のテストだけが読む）                                                                                                       |

## 8. エンジンの中にまだ残っている舞台固有のもの

正直に書く（#501 の残り。`stage-config.md`「まだ `stage/` に入っていない舞台固有のファイル」が正本）。

- `public/note/*.svg`（コロナロードの人物の似顔絵）。パスは設定に書き、`index.html` の先読みも `story` から入る（#501 P10 で、物語のある別の舞台はこのフォルダの絵を使わなくてよく、自分のパックの `public/` に似顔絵を置ける）。ファイルそのものはまだエンジンの `public/note/` にある。
- `public/title-notes/`・`public/report-notes/`（タイトルと報告パネルの付箋の画像。文言は遊び方・カテゴリの説明で、舞台によらないためエンジン側に残している）。
- コロナロードのデータを読むテスト（`src/test/stageBoundTests.ts`）。

## 9. 関連

- 設定の項目・パックの構成: [`stage-config.md`](stage-config.md)
- エンジンの仕様: [`../engine/game-spec.md`](../engine/game-spec.md)
- コロナロードの資料: [`../corona-road/overview.md`](../corona-road/overview.md)
