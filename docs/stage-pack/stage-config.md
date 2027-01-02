# 舞台設定（stage.config.ts）と舞台パック（stage/）

このゲームは、エンジン（画面・進行・検査）と舞台（作品ごとの名前・写真・異変・文面）に分けていく途中にある（#501）。
舞台のものは **`stage/`（舞台パック）** に置く。構成は下の「舞台パックのディレクトリ構成」。
舞台ごとに変わる値のうち、台帳・台詞・捜査メモの文面・画像ファイル以外のものは **`stage/stage.config.ts` だけ**に書く。捜査メモの文面は **`stage/notes.ts`**（下の「メモ文面」）。
エンジン（`src/`）、ビルド（`vite.config.ts`）、制作スクリプト（`scripts/`）は、この設定を読むだけにする。

新しい舞台を作る手順の全体（`starter/` から始める・`STAGE_DIR`・検査・完成のチェックリスト）は [`stage-pack.md`](stage-pack.md)。この文書は設定の項目と舞台パックの各部のリファレンス。

Python の確認スクリプト（`scripts/check-*.py`）は Node 経由で設定を読むため、**Node >= 22.18 が PATH に必要**。

型（項目の定義）は `src/types/stage.ts`。検査は `src/stage/stage.config.test.ts`（設定）と `src/stage/stagePack.test.ts`（舞台パックの必須構成）（`npm test`、CI で実行）。

## 項目一覧

| 項目                                  | 内容                                                                                                                                                                 | 読む場所                                                                                                |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `slug`                                | 舞台の短い名前（半角英小文字・数字・ハイフン）                                                                                                                       | `scripts/build-prompt-queue.mjs`（生成ページの見出し）                                                  |
| `title.full`                          | ページのタイトル、PWA の名前                                                                                                                                         | `vite.config.ts`（`index.html` の `%STAGE_TITLE%`、manifest の `name`）                                 |
| `title.short`                         | ホーム画面の短い名前（PWA・iOS）                                                                                                                                     | `vite.config.ts`（manifest の `short_name`、`index.html` の `%STAGE_SHORT_TITLE%`）                     |
| `title.heading`                       | タイトル画面の見出し（読み上げ用。見える題字はロゴ画像）                                                                                                             | `StartScreen.tsx`                                                                                       |
| `title.logo`                          | タイトル画面の写真（`stage/public/` からのパス）                                                                                                                     | `StartScreen.tsx`、`vite.config.ts`（オフライン用の事前キャッシュ）                                     |
| `title.openingMovie`（任意）          | 初回の START で流すオープニング動画（`stage/public/` からのパス。下の「オープニング動画」）                                                                          | `App.tsx`、`OpeningMovie.tsx`                                                                           |
| `title.openingSubtitles`（任意）      | 動画に重ねる字幕（開始・終了の秒と本文）                                                                                                                             | `OpeningMovie.tsx`                                                                                      |
| `site.url`                            | 公開 URL（共有文の末尾）                                                                                                                                             | `shareImage.ts`                                                                                         |
| `site.visitCounter`                   | タイトルの訪問数カウンターの ID と、数える対象のホスト名                                                                                                             | `StartScreen.tsx`                                                                                       |
| `save.key` / `brokenKey` / `probeKey` | セーブの localStorage キー（本体・壊れたデータの退避・書き込み確認）                                                                                                 | `saveData.ts`、`scripts/check-*.py`                                                                     |
| `share.text.ja` / `en`                | 共有する一文                                                                                                                                                         | `shareImage.ts`                                                                                         |
| `share.hashtags.ja` / `en`            | 共有文のハッシュタグ行（一文と URL の間に入る）                                                                                                                      | `shareImage.ts`                                                                                         |
| `share.fileName`                      | 共有する画像のファイル名                                                                                                                                             | `shareImage.ts`                                                                                         |
| `icons`                               | 作品のアイコン5枚のパス（`stage/public/` からのパス）。favicon 32px・16px（PNG）、iOS 用 180px（PNG）、PWA 用 192px・512px（WebP）。大きさと形式はエンジン側が決める | `vite.config.ts`（`index.html` の `%STAGE_ICON_*%`、manifest の `icons`、オフライン用の事前キャッシュ） |
| `modelPlate`                          | 型番プレートの画像、代替テキストの前半、印字の番号、入れ替わった番号（RT-UI-14）                                                                                     | `modelPlate.ts`、`CabinetFoot.tsx`                                                                      |
| `cameras`（8件）                      | カメラの番号・名前・場所・基準写真のパス・写真の実寸（px）                                                                                                           | `gameConfig.ts`（`CAMERAS`）、`feedSprites.ts`（写真の寸法）                                            |
| `story`                               | 物語の進行（人物の順・最終人物・解放グループ・エンディング）。`null` で物語なし                                                                                      | `story.ts`（下の「物語（story）」）、`vite.config.ts`（検査）                                           |
| `dialogue`                            | 台詞の話者（`who` に書ける値）と、条件ごとの通り数の下限・出現ヒントの下限                                                                                           | `dialogueLedger.ts`、`vite.config.ts`、`scripts/check-*.mjs`（下の「台詞ルール」）                      |

## 新しい舞台で埋めるもの

1. `slug`・`title`・`site`・`share` を新しい作品のものにする。
2. `save` の3つのキーを新しい作品用の値にする（他の作品と同じ値にしない。同じ配信元で進行が混ざる）。
3. `cameras` の8件に、名前・場所・写真のパス・写真の実寸を書く。写真は `stage/public/` に置く（`/images/cam1.webp` は `stage/public/images/cam1.webp`）。
4. `story` に物語の進行を書く（下の「物語（story）」）。物語を持たない舞台は `story: null`（下の「物語なしの舞台」）。
5. `modelPlate` に、プレートの画像と番号を書く。
6. `icons` の5枚を作品のアイコンにする（同じ大きさ・形式で `stage/public/` に置く）。
7. `index.html` は変えない（タイトルは `%STAGE_TITLE%`、アイコンは `%STAGE_ICON_*%` から入る）。
8. `dialogue` に話者と通り数の下限を書く（下の「台詞ルール」）。
9. `stage/notes.ts` に捜査メモの文面を書き（下の「メモ文面」）、フォントの文字一覧とサブセットを作り直す（下の「フォント」）。

`npm test` が、必須項目の空欄、カメラが8台で番号が 1〜8 であること、写真の実在と実寸の一致、エンディングの絵・ロゴ・プレートの実在、アイコン5枚の実在と大きさ・形式を検査する。

## 物語（story）

エンジンは人物・フラグ・グループの名前を知らない。物語の進み方は `story` に書いた定義だけで決まる（#501 P5）。エンジンが読む窓口は `src/utils/story.ts`、台帳との整合の検査は `src/utils/storyConfig.ts` の `checkStory`（ビルドで実行）。

```ts
story: {
  steps: [{ flag: 'elder1', sketch: '/note/elder1.svg' }, …], // 最終人物より前に見つかる人物。見つかる順
  final: {
    flag: 'child',                 // 最終人物のフラグ
    sketch: '/note/child.svg',
    pacing: { anomalyIntervalMs: 15_000, maxConcurrentAnomalies: 8 },
    endingCamera: { id: 9, name: 'CAM 09', osdNumber: '09', location: 'Bar', image: '/images/ending-bar.webp' },
    endingFade: { outMs: 3000, holdMs: 1200, inMs: 3000 },
  },
  gated: { flag: 'elder3', group: 'reiwa', share: 0.06 }, // 無ければ null
}
```

| 項目                 | 内容                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `steps[].flag`       | 人物のフラグ名（`stage/dialogue/flags.yaml` に定義し、台帳 `stage/anomalies.yaml` に同じ名前の `story_flag` を持つ人物異変を1件置く）。出現の条件と順序は `flags.yaml` の条件と `requires` で書く |
| `steps[].sketch`     | 捜査メモの枠に入る似顔絵（見つけた後）。見つける前の枠はエンジンの絵（`/note/unknown.svg`、最後の枠は `/note/unknown-last.svg`）                                                                  |
| `final.flag`         | 最終人物のフラグ。保存された後は、以下が切り替わる（その勤務の残りと、以後の勤務）                                                                                                                |
| `final.sketch`       | 最終人物の似顔絵（捜査メモの最後の枠）                                                                                                                                                            |
| `final.pacing`       | 最終人物の発見後の出現間隔と同時数の上限（既定は `gameConfig.ts` の `DEFAULT_CONFIG`）                                                                                                            |
| `final.endingCamera` | エンディングで切り替わる仮想カメラ（番号は 1〜8 以外・表示・絵）                                                                                                                                  |
| `final.endingFade`   | エンディングの絵へ切り替える暗転の時間（暗くなる・黒のまま・明るくなる、ms）                                                                                                                      |
| `gated.flag`         | このフラグが保存されるまで、解放グループの異変は抽選に入らない                                                                                                                                    |
| `gated.group`        | 解放グループの名前。台帳の `group: <名前>` と同じ値（台帳に他の名前は書けない）                                                                                                                   |
| `gated.share`        | 解放後、出現全体のうちグループに回す割合（0〜1）                                                                                                                                                  |

最終人物のフラグが保存された後にエンジンが変えること（どの舞台でも同じ仕組み）:

- 出現が `final.pacing` になる。
- 終わりの会話は `final: true` の袋だけから引く。出現ヒント・ノルマ到達・`hot` / `tenth`・`rejoice: true` の中間コメントを出さない（`docs/engine/dialogue-ledger.md`）。
- 最終人物の発見後に出た異変を1件も報告せずに時間切れになると、夜明けの代わりにエンディングになる。画面は暗転して `final.endingCamera` の絵に替わり、`closing.yaml` の `result: ending` の会話が流れ、セーブに `endingReached` が付く（以後は「最初から」だけ）。
- 型番プレートの異変 RT-UI-28 が、最終人物のフラグの `foundUnique` の数を表示する。

`flags.yaml` で物語に関わる書き方: 条件 `gatedFound: N`（解放グループの異変を重複なしで N 件見つけた）、出来事 `trigger: gatedAppeared`（解放グループの異変が初めて出た）と `trigger: finalDue`（最終人物の出現条件を満たした。最終人物はこのフラグの会話が終わってから出る）。

**ビルドが落ちる不整合**: `steps` / `final` のフラグが `flags.yaml` に無い・重複している・台帳に人物がいない、`gated.flag` が未定義、`gated.share` が 0〜1 の外、`pacing` が正の整数でない、`endingFade` が負、台帳の `group` が `gated.group` と違う。

捜査メモの文面は段階（`start`・`none`・人物のフラグ）ごとに `stage/notes.ts` の `stages` に書く（下の「メモ文面」）。検査スクリプト（`scripts/check-note-wrap.py`・`check-scroll.py`・`note-frames.py`）も段階の名前を設定から読む（`scripts/stage_config.py` の `STEP_FLAGS`・`FINAL_FLAG`・`PERSON_FLAGS`）。

## 物語なしの舞台（`story: null`）

人物もエンディングも持たない舞台は `story: null` と書く。公式にサポートする形で、次のようになる。

- 勤務は必ず夜明け（時間切れ）か撤収（お手つき超過）で終わる。エンディングは無く、`endingReached` は付かない。
- 出現の間隔と上限は最後まで既定のまま。
- `closing.yaml` に `final: true` の袋は要らない（通り数の検査も求めない）。`result: ending` の会話も要らない。
- 型番プレートの節目（RT-UI-28）は出現しない（抽選から外す）。
- 捜査メモに人物の枠は出ない。段階は `start` と `none` だけ。メモ文面は `stages` の `start` / `none` だけで足り、`finalFound` と `ending` は `null`。エンジンの最小テンプレート（`src/data/defaultStageNotes.ts`）をそのまま使える（下の「メモ文面」）。
- `flags.yaml` はフラグが1つあればよい（人物や節目のフラグは要らない。例: `veteran: { foundTotal: 1 }`）。
- 台帳に `story_flag` の人物を置かなくてよい。

物語なしの舞台で書くとビルドが落ちるもの（使われないまま残るのを防ぐ）: `closing.yaml` の `final: true`、`flags.yaml` の `trigger: finalDue` / `trigger: gatedAppeared` / `gatedFound`、台帳の `group`。`story` はあるが `gated: null` の舞台では、後ろの3つ（`gatedAppeared`・`gatedFound`・`group`）が落ちる。

検査: `src/hooks/useGameState.noStory.test.tsx`（`story: null` で1勤務が夜明けで終わる・エンディングにならない・出現が既定のまま・RT-UI-28 が出ない・捜査メモに枠が無く、最小テンプレートの文面で書ける）、`src/utils/dialogueLedgerPlugin.test.ts`（`story: null` の台詞台帳がビルドを通る・物語用の書き方を拒む・最小テンプレートの文面がビルドの検査を通り、物語用の文面と `memo_flag` を拒む）、`src/utils/stageNotes.test.ts`（文面の検査）。

## メモ文面（stage/notes.ts）

捜査メモ（勤務の前と結果の紙、#297）に書く文のうち、**舞台のもの**は `stage/notes.ts` に書く（#501 P6）。型は `src/types/notes.ts`（`StageNotes`）。エンジン（`src/data/investigationNotes.ts`）は紙・配置・行数の上限（#520 の6行ルールを含む）・`knownFrom` の段階判定・夜の結果の定型文（「今夜も異変を報告。」など）・ノルマ達成の一言・前回の一言・ラベル（「捜査メモ」「１夜目」など）を持ち、舞台の文面を読むだけにする。

| 項目         | 内容                                                                                                                                                                                                                                                            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stages`     | 段階ごとのあらすじ（`lines`）・結果の紙に残す末尾の行数（`tail`、1か2）・刑事の走り書き（`scrib`、3行まで）。キーは `start`（最初の夜）・`none`（人物を見つける前）・`story` の人物のフラグ（見つかる順）**ちょうど**。足りない段階・余分な段階はビルドが落ちる |
| `memoFlags`  | 仮説メモ（#325）の名前と、結果の紙に足す1行。名前は台帳の `memo_flag` に書ける値（ここに無い名前を台帳に書くとビルドが落ちる）。`group: <名前>` の異変は同じ名前の仮説メモがあればそれも立てる。無ければ `{}`                                                   |
| `finalFound` | 最終人物を見つけた勤務の結果に出る進展の1行。物語なしの舞台は `null`                                                                                                                                                                                            |
| `ending`     | 真エンディングの結果の行（`lines`）と走り書き（`scrib`、省略可）。物語なしの舞台は `null`                                                                                                                                                                       |
| `fontKeep`   | 文面に無いがフォントに残す文字（下の「フォント」）。新しい舞台は `''`                                                                                                                                                                                           |

1行は `{ ja, en, knownFrom }`。日本語が主、英語が副（英語は空でもよいが、あらすじと仮説メモは両方書く）。`knownFrom` はその文を出してよい最も早い段階で、**その段階より前の紙には出ない**（ネタバレ防止。根拠は舞台の物語の文書、コロナロードは `docs/corona-road/story.md`）。仮説メモは段階に届くまで待ち、届いた最初の結果に出る。

**ビルドが落ちる不整合**（`src/utils/stageNotes.ts` の `checkStageNotes`、`vite.config.ts` の `stage-notes` プラグインが起動のたびに1回。`stage/notes.ts` は `vite.config.ts` が読み込むので、開発サーバー起動中に編集すると Vite がサーバーを再起動して再検査し、不整合ならエラーを出して直すまで応答しない）: 段階の不足・余り、`knownFrom` が段階でない、段階の文がその段階より後の `knownFrom`、あらすじが0行、`tail` が1〜2でないか行数を超える、走り書きが4行以上、日本語が空、物語があるのに `finalFound` / `ending` が無い、物語なしなのにある。台帳の `memo_flag` の名前は `anomalyLedger.ts` の `checkMemoFlags`。

**`npm test` が落ちるもの**（`src/data/investigationNotes.test.ts`）: 1行の長さ（日本語20字・英語40字）、紙に入る行数（あらすじ7行、最初の夜6行、走り書きのある結果は6行）、行頭の禁則、日本語の半角数字・`!?`、フォントに無い文字。コロナロード固有のネタバレの網（老人・子供の語の段階）もこのテストにある。実際の幅は `npm run check:note-wrap`（開発サーバーで実測。手動）。

**新しい舞台で書くもの**: 物語なし（`story: null`）なら、エンジンの最小テンプレートで始められる。

```ts
// stage/notes.ts
export { DEFAULT_STAGE_NOTES as notes } from '../src/data/defaultStageNotes'
```

テンプレートは `start` と `none` の1行ずつ・仮説メモなし・`finalFound` と `ending` は `null`（文字はこのリポジトリのフォントにある字だけなので、そのままならフォントの作り直しは要らない）。物語がある舞台は、`stages` に人物の段階を足し、`finalFound` と `ending` を書く（見本は物語ありの最小パック `starter-story/notes.ts`。コロナロードの `stage/notes.ts` も例）。最小テンプレートは `starter/notes.ts` がそのまま使っている。

## 台詞ルール（dialogue）

台詞台帳（`stage/dialogue/*.yaml`、書式は `docs/engine/dialogue-ledger.md`）の**条件の種類はエンジン**が持ち、**誰が話すか・何通り要るかは舞台**が `stage.config.ts` の `dialogue` に書く（#501 P6）。エンジン（`src/utils/dialogueLedger.ts`）は読んで検査するだけ。

```ts
dialogue: {
  speakers: ['A', 'M'],          // 行の who に書ける値（コロナロード: A＝刑事、M＝警備員）
  minCounts: {
    closingDawn: 10,             // 夜明けの終わりの会話（ノルマ達成・未達それぞれ）
    closingAfterFinal: 6,        // 最終人物の発見後の終わりの会話（夜明け・撤収 × 達成・未達の4袋それぞれ。物語なしは求めない）
    openingAfterFinal: 4,        // 最終人物の発見後の開始の会話（1袋。物語なしは求めない）
    closingWithdrawQuotaMet: 5,  // 撤収（ノルマ達成）
    falseReportQuotaMet: 8,      // ノルマ達成後の誤報
    quotaReached: 5,             // ノルマ到達の瞬間
    situation: 5,                // 特殊条件 hot / cold / brink / tenth それぞれ
    midpointNotRejoicing: 3,     // 中間コメント（rejoice でないもの）few / mid / many それぞれ
  },
  minSpawnHints: 3,              // 制作済みの画像異変1件あたりの出現ヒント
}
```

- 話者は字幕に表示しない（台本と声の制作のための印）。表示名・色の設定はエンジンに無い。`speakers` に無い `who` はビルドが落ちる。
- 下限を下回ると**ビルドと `npm run check:dialogue-counts`**（出現ヒントは `npm run check:spawn-hints`）が落ちる。0 は「求めない」。
- 設定そのもの（話者が空・重複、下限が負や小数、未知のキー）は `checkDialogueRules` がビルドで落とす。

## フォント（捜査メモの手書き文字）

フォントの**書体はエンジン**（日本語: Zen Kurenaido・Yomogi、英語: Caveat。`@font-face` は `investigationNote.css`・`retro.css`、先読みは `index.html`、ライセンス文は `public/fonts/OFL-*.txt`）。日本語の2書体は文面の字だけのサブセットで、**字の一覧とサブセットは舞台**のもの（#501 P6）。

| ファイル                                                           | 内容                                                                                                                                                                                |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stage/fonts/note-chars.txt`                                       | **生成物**。文面（`stage/notes.ts`・エンジンの定型文とラベル・台帳の一言メモ `memo`）の日本語の字、実行時に書く数字と記号、`fontKeep` を1字ずつ符号位置順に並べたもの。手で書かない |
| `stage/public/fonts/note-zen-kurenaido.woff2`・`note-yomogi.woff2` | 上の一覧のサブセット。`/fonts/` で配信（URL は以前と同じ）                                                                                                                          |
| `public/fonts/caveat-latin.woff2`・`note-chars-en.txt`             | エンジンの英字（ASCII と ’ …）。舞台によらない                                                                                                                                      |

文面を変えたら:

1. **先に** `STAGE_DIR=<フォルダ> npm run build:note-chars`（`src/data/noteFontChars.test.ts` のファイルスナップショットを書き直す）。一覧が古いままだと `npm test` と `npm run check:stage-pack` が落ちる（メモの文面・台帳の `memo` の字が一覧に無いとき）。
2. **次に** `STAGE_DIR=<フォルダ> uv run --script scripts/build-note-fonts.py build <ZenKurenaido-Regular.ttf のパス> <Yomogi-Regular.ttf のパス>`（英字の Caveat も作り直すときは `'Caveat[wght].ttf'` も）。元の TTF（SIL OFL）の取得先は google/fonts の `ofl/zenkurenaido`・`ofl/yomogi`・`ofl/caveat`（`https://raw.githubusercontent.com/google/fonts/main/ofl/zenkurenaido/ZenKurenaido-Regular.ttf` など。リポジトリの外に置く。手順は [`stage-pack.md`](stage-pack.md) 手順7）。同じ元と同じ一覧からは同じバイト列ができる（一覧の並び順は結果に影響しない）。
3. `npm run check:note-fonts`（一覧の字がすべてフォントにあるか。CI でも実行する）。フォントが一覧より古いときは `npm run check:stage-pack` も同じことを言う。

`fontKeep`（コロナロード）: 文面には無いがフォントに残している字。#297 の手作りの一覧にあった英字・記号（日本語の書体が英字の代わりに描く場面がある）と、以前の文面の漢字。P6 でフォントをバイト一致のまま移すために残した。空にするとフォントが小さくなる（見た目の判断が要るので未実施）。

## 舞台パックのディレクトリ構成

舞台のファイルは1つのフォルダ（舞台パック）に集める（#501 P3）。エンジン（`src/`・`public/`・`scripts/`・`docs/engine/`）は舞台を替えても残り、パックを差し替える。ゲームが読むパックは環境変数 `STAGE_DIR` で選ぶ（既定は `stage/`、コロナロード。`STAGE_DIR=starter` で最小の完成パック `starter/`、`STAGE_DIR=starter-story` で物語ありの見本 `starter-story/`。詳細は [`stage-pack.md`](stage-pack.md)）。台帳の中のパスはフォルダ名によらず論理名 `stage/` で書く。下の図は既定の `stage/`（コロナロード）の構成で、`starter/` は必須部分と任意項目の最小版（声・歩く影・照明の切り抜き・オープニング動画・落書き・`production/` は無い。無いものに頼る異変は自動で抽選から外れ、`npm run check:stage-pack` が一覧する）。

```
stage/
├── stage.config.ts        [必須] 舞台設定（上の項目一覧）
├── notes.ts               [必須] 捜査メモの文面（上の「メモ文面」）
├── fonts/note-chars.txt   [派生物] フォントの字の一覧（`npm run build:note-chars`）
├── anomalies.yaml         [必須] 舞台の異変の台帳（画像異変と舞台独自の非画像異変、エンジンの RT-* への engine_overrides、
│                                 エンジンの項目の間に並べる engine_insertions）。
│                                 エンジン同梱の src/engine/anomalies.yaml とビルド時にマージ。書式は docs/engine/anomaly-ledger.md
├── effects.ts             [必須] 非画像異変の効果の登録（舞台独自の音・画面効果、歩く影・照明の素材。下の「非画像異変の足し方」）
├── effects.css            [必須] 舞台独自の効果の CSS（歩く影の見た目の調整を含む。中身は空でもよい）
├── dialogue/              [必須] 台詞台帳。flags.yaml と会話10ファイル。書式は docs/engine/dialogue-ledger.md
├── overlays/camNN/*.webp  [必須] 画像異変の透過 WebP（台帳の `overlay` が指す。ビルドがハッシュ付き URL にする）
├── public/                [必須] そのまま配信する舞台のファイル。URL は public/ と同じ根（下記）
│   ├── images/            基準写真 cam1〜8.webp、エンディングの絵、タイトルの写真、歩く影・照明の切り抜き（feed-*。effects.ts が指す）
│   ├── note-sketches/     一言メモの落書き（台帳の `memo_image`）
│   ├── audio/             舞台の声素材（声はすべて舞台のもの。ogg と m4a の2本）
│   ├── video/             オープニング動画（任意。`title.openingMovie`。下の「オープニング動画」）
│   ├── ui/                型番プレート（`modelPlate.image`）
│   ├── fonts/             捜査メモの日本語フォントのサブセット（下の「フォント」。`/fonts/` で配信）
│   └── icon-*.webp・favicon-*.png・apple-touch-icon.png  作品のアイコン（`icons`）
└── production/            [任意] 制作資料（ゲームは読まない。`starter/` には無い）
    ├── camera-element-inventory.md  [正本] 写真の写り込み要素・固定ID・座標（テストとスクリプトが読む）
    ├── atlas/             [派生物] `npm run build:camera-atlas`
    └── queue/index.html   [派生物] `npm run build:prompts`
```

- **`stage/public/` の URL**: `stage/public/<パス>` は `/<パス>` で配信される（エンジンの `public/` と同じ根に重ねる）。開発サーバーは `vite.config.ts` の `stage-public` プラグインが配信し、ビルドは出力先へコピーする（オフライン用の一覧を作る前）。**同じパスが `public/` と `stage/public/` の両方にあるとビルドが失敗する**。この確認は起動時に1回だけ行う（ビルド・開発サーバー・vitest の開始時）。開発サーバーの起動後に重複するファイルを足しても、次に起動するまで検出されない（その間は `stage/public/` の側が配信される）。開発サーバーでは、どちらにも無いパスは Vite の既定の動作に任せる（ページとして要求すると `index.html` が返る。`Accept` が `*/*` の `fetch` も同じ。画像として要求した場合だけ 404）。本番も配信元が全パスを `index.html` に書き換える（`public/_redirects`）ので、無いファイルは 404 にならない。
- **台帳の中のパス**はリポジトリの根からの相対（`overlay: stage/overlays/cam01/….webp`、`base_photo: stage/public/images/cam1.webp`）。`memo_image` はファイル名だけ（`stage/public/note-sketches/` の中）。
- **書式の文書はエンジン側**（`docs/engine/anomaly-ledger.md`・`docs/engine/dialogue-ledger.md`・`docs/stage-pack/anomaly-prompt-template.md`）。舞台パックには中身だけを置く。
- **必須構成の検査**: `npm run check:stage-pack`（`scripts/check-stage-pack.mjs`、`src/utils/stagePackCheck.ts`）は、足りない必須部分（足すものを添えて、失敗）と、無くてもよい任意部分（無いときゲームがどうなるか）を1回で一覧する。ビルドとテストは最初の1件で止まるので、新しい舞台はまずこれを見る。`vite build` も同じ検査を先頭で1回走らせ、必須部分が足りなければ全件を並べて失敗する（写真が無いまま通って画面が壊れる、を防ぐ）。テスト側は `src/stage/stagePack.test.ts`: 設定・台帳・効果の登録・台詞の全ファイル、捜査メモの文面・フォントの字の一覧・日本語フォント2本、写真8枚・エンディングの絵・タイトルの写真・型番プレート、カメラごとに制作済みの画像異変が1件以上、声素材の2形式、写り込み台帳があること。加えて、`stage/dialogue/` に台帳以外が無い、`stage/overlays/` の画像がすべて台帳に載っている、`stage/` の直下が上の構成どおり、`public/` と重複が無い、`stage/public/` に使われていないファイルが無いこと（下記）。中身の検査（書式・件数・寸法）は各台帳のテストとビルドが行う。

- **`stage/public/` の未使用ファイルの検査**: 次のどれにも当たらないファイルは検査が落ちる。舞台設定に書いたパス、`stage/effects.ts` に書いたパス（歩く影・照明の切り抜き）、台帳の `memo_image`、声の id（登録表の `{ voice: true }`、`voiceSounds.ts` の `VOICE_IDS`）の ogg / m4a、`index.html` か `src/` のコード（テスト以外）にそのまま書かれた URL。URL を実行時に組み立てて読むファイルを足すときは、検査（`stagePack.test.ts`）にその規則を足す。`stage/overlays/` は台帳との突き合わせ、`stage/production/` は制作資料なので対象外。

### まだ `stage/` に入っていない舞台固有のファイル

エンジンのコードが名前を直接書いている、または舞台の文面と一緒に動かすもの。後続の作業で扱う。

- `public/note/elder*.svg`・`child.svg`（捜査メモの人物の似顔絵。パスは舞台設定の `story.steps[].sketch` / `story.final.sketch` に書いてあるが、ファイルはまだ `public/note/` にあり、`index.html` の先読みがファイル名を直接書く。`unknown*.svg` はエンジンの絵）
- `public/title-notes/`・`public/report-notes/`（タイトルと報告パネルの付箋の画像。文言は遊び方・カテゴリの説明で舞台によらないため、エンジン側に残している）

## 非画像異変の足し方（効果の登録口、#501 P4）

非画像異変（`kind: non_image`。映像の乱れ・音・筐体や操作の異変）は、**台帳の項目**と**効果の登録**の2つで1件になる。台帳は「その異変がある」、登録は「どう見せる・鳴らすか」。

- **エンジン同梱**: 台帳 `src/engine/anomalies.yaml`（RT-\*）と登録表 `src/engine/effects.ts`。舞台に依存しない筐体・映像・音・操作の異変。舞台は書き換えず、文言・カテゴリ・出現条件だけを舞台の台帳の `engine_overrides` で上書きする（書式は docs/engine/anomaly-ledger.md）。
- **舞台独自**: 台帳 `stage/anomalies.yaml`（`anomalies` は RT- 以外の ID で、コロナロードは CR-\*。エンジンの項目の間に並べるものは `engine_insertions`）と登録 `stage/effects.ts`。
- 二つの登録表は `src/utils/effectRegistry.ts` がマージする。**同じ ID・同じ種類名（kind）を両方が登録するとビルドが失敗する**。ゲームはマージ後の登録表だけを読む。

### 舞台独自の異変を1件足す手順

1. `stage/anomalies.yaml` の `anomalies` に `kind: non_image` の項目を足す（ID は RT- 以外。`anomaly_type` は `sound` / `feed_glitch` / `ui_corruption` / `rule_break`、`category`・`detail`・`memo` は画像異変と同じ規則）。最初は `status: planned` でよい。
2. `stage/effects.ts` に同じ ID で登録する。`anomaly_type` と登録の種類が合っていないとビルドが失敗する。
   - **音**（`sound`）: `sound: { 'CR-XX-01': { synth: '<レシピ名>' } }`（エンジンの WebAudio レシピ `src/utils/synthSounds.ts` の `SynthName`）、`{ hum: 'off' | 'loud' | 'wobble' }`（常に鳴るハムを変える）、または `{ voice: true }`（録音・生成した声。下の「声素材」）。新しい合成音のレシピはエンジン側（`synthSounds.ts`）に足す。
   - **画面全体の効果**（`ui_corruption` / `rule_break`）: `monitor: { 'CR-XX-01': { what: '<見えるもの>' } }`。走っている間 `.retro` に `data-fx="CR-XX-01"` が付くので、`stage/effects.css` に `.retro[data-fx~='CR-XX-01'] … {}` を書く（CSS だけで描ける効果に限る。マウスでしか見えないなら `needsFinePointer: true`、動きでしか見えないなら `needsMotion: true` を付けると、その環境では抽選から外れる）。どのカメラからでも報告できる。
   - **映像の乱れ**（`feed_glitch`）: `feed: { 'CR-XX-01': { kinds: ['<種類名>'] } }`。そのカメラを映している間、画面に `data-glitch="<種類名>"` が付くので、`stage/effects.css` に `.glass[data-glitch='<種類名>'] .pic {}` などを書く。種類名は英小文字・数字・ハイフンで、エンジンの種類名（`ENGINE_FEED_KINDS`）と重ねない。そのカメラから Camera で報告する。
3. `status: produced` にする。**登録の無い produced の非画像異変はビルドが失敗する**（見えない異変を出さないため）。登録だけあって台帳に無い ID もビルドが失敗する。
4. 台詞（`stage/dialogue/anomaly-lines.yaml` の誤報会話など）を足す。出現ヒントは画像異変だけが必須。
5. `memo` / `detail` に新しい字が増えたら、**フォントの再生成が要る**（[`stage-pack.md`](stage-pack.md) §4 手順7。先に `build:note-chars`、次にフォント）。怠ると `check:stage-pack` / `check:note-fonts` が落ちる。

書き方の参考例は、コロナロードの `CR-SH-05`（`stage/anomalies.yaml` と `stage/effects.ts`）。`starter/` には非画像異変を入れていない（キットを最小に保つため。登録と素材とフォントが絡み、最小例が最小でなくなる）。

CSS の注意: `stage/effects.css` はエンジンの `feedGlitch.css` の直後に読み込まれる（`CameraView.tsx`）。同じ詳細度ならこちらが勝つ。Tailwind はリポジトリ内のテキスト（コード・docs）にある単語からユーティリティを生成するので、Tailwind のクラス名と同じ単語（色調や配置を表す英単語1語など）を種類名・文字列・文書に書くと CSS が増える。

### エンジンの異変が求める舞台の素材（無ければ自動で抽選外）

エンジンの台帳にある次の異変は、舞台の素材を登録しない舞台では台帳に残ったまま抽選に出ない（ビルドは通る）。登録したのに指すファイルが無いと、ビルドは失敗する（下の「検査」）。

| 異変                                       | 素材（`stage/effects.ts`）                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RT-FEED-09 / 30〜36（歩く影、各カメラ1枠） | `figures: { '<ID>': { kind, camera, url, ratio, footY, height } }`。`url` は4コマの歩行シート（背景透過 webp、`stage/public/`）、`camera` は台帳のその ID の `camera_id` と一致。何が歩くか（人なら person、動物なら object）は台帳の `engine_overrides` の `category` で足す。見た目の調整は `stage/effects.css` の `.fig--<kind>` |
| RT-FEED-10（天井の照明の明滅）             | `flicker: { 1: { element, url, x, y, w, h }, …, 8: … }`。元写真の灯の明るい部分だけを切り抜いた透過 webp と元写真上の位置。**8台すべてか、無しか**（一部だけはビルドが失敗する）                                                                                                                                                    |

- 舞台独自の歩く影も同じ `figures` で足せる（台帳に `camera_id` 付きの `feed_glitch` を足し、その ID で登録）。
- RT-UI-28（型番が物語の節目の数になる）は物語の無い舞台では抽選に出ない。出す時期（`unlock`）は舞台が `engine_overrides` で決める。

### 声素材

声はすべて舞台の素材で、エンジンは同梱しない（#501）。声の異変は、舞台独自の異変と同じく**台帳の項目**・**登録**（`stage/effects.ts` の `{ voice: true }`）・**ファイル**で1件になる。

- 声の定義（項目と登録）を持たない舞台では、その異変はゲームに無く（抽選に出ない）、ビルドは通る。エンジン側に声の ID やファイルの参照は無い。
- 登録した ID は `stage/public/audio/<ID を小文字>.ogg` と `.m4a` の2本が要る（配信 URL は `/audio/…`）。60秒以上でループ再生する（`src/utils/voiceSounds.ts`、docs/engine/audio.md）。**どちらかが無いとビルドが失敗する**。ビルド後の実行時にファイルが応答しなければ抽選に出ず、読み込めなければ取り下げる（`voiceReady` / `withdrawAnomaly`）。
- 項目だけ・登録だけが残った状態もビルドが失敗する（produced の場合。`planned` の項目は登録が無くてよい）。
- ファイルを取りに行く順は `stage/effects.ts` に書いた順。台帳での並びは、`anomalies` ならその位置、エンジンの項目の間に置くなら `engine_insertions`（docs/engine/anomaly-ledger.md）。

### 検査

- ビルド（`vite.config.ts` の非画像台帳プラグイン）: 登録 ID が台帳の非画像項目で種類が合う、歩く影が台帳のカメラに立つ、舞台の produced の非画像異変に登録がある、登録が指すファイル（歩行シート・切り抜き・声2本）がある。台帳のマージ（ID 衝突・RT- の取り合い・未知の上書きや差し込み先）は `src/utils/ledgerFiles.ts`。物語の `gatedFound` が求める件数は、ゲームが抽選できる項目（produced で、非画像は効果と素材がある）だけを数える（台詞台帳のプラグイン）。
- テスト: `src/utils/effectRegistry.test.ts`（エンジンの登録表とエンジン台帳の双方向一致、素材の無い枠の除外、舞台独自の登録と衝突）、`src/utils/stageEffectFixture.test.ts`（舞台独自の異変を1件足したフィクスチャで、ビルド→抽選→画面効果→報告で消えるまでと、登録漏れでビルドが失敗すること）、`src/utils/ledgerFiles.test.ts`（マージと差し込み）、`src/utils/effectBuild.test.ts`（声を持たない舞台がビルドでき、その異変が出ないこと。登録が指すファイルが無いとビルドが失敗すること。エンジン側に声の参照が無いこと）、`src/utils/nonImageEffectTable.test.ts`（コロナロードの非画像異変すべての ID と効果の対応と順序を、登録表にする前の実装から作った値で固定）。

## エンジン側の前提（設定にしないもの）

- **カメラは8台**。台数は設定ではなくエンジンの前提（#501 決定済み）。
- **写真は 3:4**（現在は 675〜676×900）。画面の枠、`retro.css` の `--ratio`、歩く人影の `FRAME_ASPECT` がこの比を前提にしている。**許容**は `幅 / 高さ` が 0.75 から 0.002 未満のずれ（`src/utils/webpSize.ts` の `PHOTO_ASPECT_TOLERANCE`。675×900・676×900 は可、640×480・900×676・680×900 は不可）。`npm run check:stage-pack` が、写真の実寸と `cameras[].width` / `height` の一致と、この比を、overlay の位置・寸法が写真の範囲内にあることと併せて検査する（`src/stage/stage.config.test.ts` も同じ比を見る）。
- PWA の色（`vite.config.ts`、`index.html` の `theme-color`）は筐体の見た目に合わせた値で、舞台設定に入れていない。アイコンの大きさ・形式・用途（`any` のみ）もエンジン側が決め、絵だけが舞台のもの（`icons`）。

## まだ舞台設定に入っていない舞台固有のもの

後続の作業（#501）で扱う。

- 捜査メモのエンジン側の定型文とラベル（「捜査メモ」「人目」「似顔」など刑事もの寄りの語。既定値として残す。舞台ごとに変えられる形にするのは未定）
- `scripts/` の画像加工が持つカメラごとの値
- `index.html` の先読み一覧（捜査メモの人物スケッチ、ロゴ、プレート）
- 文書中の作品名

### オープニング動画

`title.openingMovie` は任意の舞台固有動画の URL。コロナロードは `/video/opening.mp4`（720×1280、約31.54秒、音声なし、約4.8MB・平均約1.2Mbps）を指定する。未視聴の保存データではタイトル表示中に動画全体を取得する。

- 動画の取得は `fetch` の `priority: 'high'` で行い、ほかの低優先の先読み（紙の音・レポートの付箋・カメラ写真）は、動画の取得が済む（成功も失敗も）まで始めない。既視聴で動画を取らないときと、ゲームが先へ進んだとき（捜査メモ・シフト）は待たない。UI 部品とフォントの先読みは待たせない。
- START を押すとすぐ警告字幕（フィクションの注記）を出し、取得は警告の表示中も続ける（取得の進捗の％はどの場面でも出さない）。
- 警告が終わった時点で動画の準備ができていなければ、再生が始まるまでノイズ模様だけを出して待つ（文字・％なし、30 秒までボタンもなし）。
- 取得に失敗した場合は 1 秒後と 2 秒後に自動で取り直し、それでも失敗した場合は、警告を最後まで見せたあとに再試行か捜査メモへの移動を選べる二択を出す。
- 取得の失敗が確定した状態で START したときは、その場で新しく取り直して（同じ自動の取り直しを含む）警告の下で待ち、それも失敗した場合に二択を出す。
- 取得に失敗して未視聴のままタイトルに戻ったときも、START を待たずに取り直す。
- どちらも取得中・取得済みのものは取り直さない。
- 取得にタイムアウトはなく、失敗にならずに止まった場合は、ノイズ待ちが 30 秒（`WAIT_SKIP_MS`）続いたところで、再生中のスキップと同じ見た目・同じ右下の位置のボタンを出す。
- 押すと再生中のスキップと同じく視聴済みを保存して先へ進み、あとから届いた動画は捨てる。
- 30 秒未満は出さない。
- スキップできるのは、再生中の動画の右下のボタンと、この 30 秒後のボタンだけで、画面のほかの場所のタップ・クリックやキー操作ではスキップしない。
- 警告中とノイズ待ち（30 秒未満）の間はスキップできない。
- ブラウザが自動再生を拒否した場合（`play()` が `NotAllowedError`）は、読み直しの回数にも二択にも回さず、案内文と「再生」ボタン（英語は Play）を出し、ボタンのタップの処理の中で `play()` する。
- この間もスキップでき、アプリを離れて戻っても自分では再生し直さない。
- 拒否も下の失敗記録に残す（iOS の低電力モードで起きるかは実機未確認）。
- それ以外の理由で、再生中に video 要素がエラーになるか `play()` が拒否された場合は、すぐには二択にせず、映像と字幕をノイズで覆って同じ Blob を読み直し、止まった位置から再生する。
- 読み直しは 1 回の再生につき合計 2 回まで、1 回の待ちは 5 秒まで。
- それでも再生できない場合に同じ二択を出す。
- ノイズの間もスキップできる。
- アプリを離れている間の失敗や、離れて中断した読み直しは回数に数えず、戻ったときに読み直す。
- 取得・再生の失敗内容（経路、例外名または MediaError の code と message、再生位置、readyState、アプリの版（ビルド日）、ブラウザの UA）は console と localStorage の `opening-movie-errors`（直近 8 件。
- セーブデータとは別）に残し、画面には出さず、外へも送らない。

取得後は回想形式のフィクション免責文を黒背景に中央表示する。2文を別々の折り返さない行にして、幅が足りない時は文字サイズを縮める。監視カメラ字幕と同じ傾き・白字・影にし、9:16映像幅に合わせる。背景は黒のまま、文字のフェードイン・完全表示・フェードアウトを各3000 ms行ってから動画を再生する（この時間は注意書き専用で、画面遷移のフェードとは別の定数）。アプリを離れている間は時間が進まず、戻ると残りから続く（画面は止めないので、フェードの途中で離れた場合、見た目のフェードだけは先に終わる）。英語は "The people, groups, and events here are fictional. / Unrelated to real people, groups, or events."。横向きで高さ 500px 以下の画面では、9:16 の幅では字が6〜8pxになるので、幅を最大 36rem まで広げる。同じ条件の動画字幕は 1rem（16px）固定で、幅 20rem まで映像の左右の黒地にはみ出してよい（下からの位置と見た目は監視画面の字幕と同じ）。

免責文の表示中は、その下に同じ video 要素をすでに置き、読み込みと再生の準備を進める（再生はしない。準備完了の通知は待たず、免責文が終わった時点で再生を始める）。準備中に要素がエラーになった場合は画面に出さず、同じ Blob を 1 回読み直す。

アプリを離れている間は動画を一時停止し、同じページに戻ると続きから再生する。離れている間に動画が最後まで進んでいた場合は、視聴済みにはせず、末尾の2秒だけをもう一度再生して、表示したまま終わらせる（最初からは流さない）。画面に表示したまま最後まで再生するか、明示的にスキップ（再生中の右下のボタン、またはノイズ待ち 30 秒後の同じボタン）すると `opening_movie_seen` フラグを保存し、以後は動画を取得しない。再生途中でアプリを閉じて開き直した場合は、警告字幕と動画を最初から表示する。START OVER はフラグを消す。動画は service worker の事前キャッシュには含めない。

字幕は任意の `title.openingSubtitles`（舞台データ。コロナロードは出河の心の声5行）に置く。形は `{ start, end, text }` の配列で、`start` / `end` は動画の先頭からの秒。再生時刻が `start` 以上 `end` 未満の最初の1件を重ね、どれにも当たらない間は何も出さない。`text` は `{ ja, en }` で、ゲームの言語の方を出す。`ja` の全角スペースは文節の区切りで、折り返しはそこでだけ起きる。`en` は単語で折り返す。音のない動画で内容を伝えるのはこの字幕だけなので、監視画面の字幕と違って読み上げ対象（`aria-live="polite"`）にする。

保存データのフラグと、動画ができる前のセーブの扱いは `docs/engine/save-data.md`。
