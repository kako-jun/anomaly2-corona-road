# Anomaly²: Corona Road

[![CI](https://github.com/kako-jun/anomaly2-corona-road/actions/workflows/ci.yml/badge.svg)](https://github.com/kako-jun/anomaly2-corona-road/actions/workflows/ci.yml) [![License: All rights reserved](https://img.shields.io/badge/License-All%20rights%20reserved-lightgrey.svg)](LICENSE)

<p>
  <a href="https://nostalgic.llll-ll.com"><img src="https://api.nostalgic.llll-ll.com/visit?action=increment&id=github-de0d64c3&format=image&theme=github" alt="Visitors" align="middle"></a>
  <a href="https://nostalgic.llll-ll.com/yokoso"><img src="https://api.nostalgic.llll-ll.com/yokoso?action=get&id=github-de0d64c3&format=image" alt="Welcome" align="middle"></a>
</p>

> **異変を見つけろ。報告しろ。目を信じろ… それとも信じるな。**

昭和の地下街「コロナロード」を監視する異変検知ホラーゲーム。

**https://anomaly2.llll-ll.com/**

## 🎮 ゲーム概要

監視カメラで地下街を見守り、異変を発見して報告する8分間のサバイバルゲーム。
しかし後半、異変検知のルール自体が崩壊し始める…

### 遊び方

1. **番号ボタン**・画面の枠タップ・キー（← → / A D）でカメラを切り替える
2. 異変を見つけたら**REPORT**ボタンを押す
3. 正しいカテゴリを選択して報告
4. 午前06:00まで生き残れ

### ゲーム仕様

- **プレイ時間**: 8分（ゲーム内時間 22:00 - 06:00）
- **異変カテゴリ**: 5種類（Camera / Object / Environment / Person / Surreal）
- **勝利条件**: 06:00まで生存 & 4つ以上の異変を正しく報告
- **敗北条件**: 誤報3回 or 検知不足

### 特徴

- 📱 スマホ縦画面に最適化
- 🎬 レトロな監視カメラ映像風
- 🇬🇧 英語UI（監視システム風）。字幕・捜査メモ・付箋・案内は日本語/英語（最初はブラウザの言語から判定し、タイトル画面右上の地球マークで English / 日本語 を切り替えられる）
- 👁️ メタホラー要素（後半でルールが崩壊）
- ♿ アクセシビリティ対応（色覚サポート、シンプル操作）

## 🚀 プレイ方法

### オンラインでプレイ（推奨）

**https://anomaly2.llll-ll.com/**

### ローカルで開発

```bash
npm install
npm run dev
```

## 📋 現在の実装状況

### ✅ 実装済み

- ゲームループ（8分間）
- カメラ切り替えシステム
- 異変の出現（台帳 `stage/anomalies.yaml` から透過画像を重ねる）・報告システム
- 勝敗判定
- レトロUI演出
- カメラ8台の映像と、画像の異変・画面の乱れ／音／UI／ルールの異変（件数は `npm run ledger:summary`）
- 音（操作音・異変の音・声。`docs/engine/audio.md`）
- 字幕の会話と周回をまたぐ進行の保存（`docs/corona-road/story.md`・`docs/engine/save-data.md`）
- PWA（インストール・オフライン起動）

仕様の詳細は **[docs/engine/game-spec.md](./docs/engine/game-spec.md)** を参照（文書の全体は下の「ドキュメント」）。作品ごとに変わる値（作品名・セーブのキー・カメラ8台など）は `stage/stage.config.ts` にまとめてある（[docs/stage-pack/stage-config.md](./docs/stage-pack/stage-config.md)）

## 🛠️ 技術スタック

- React 18 + TypeScript
- Vite
- Tailwind CSS
- Cloudflare Pages（Git 連携で自動デプロイ）／GitHub Actions（CI: `npm run check`）

## 💻 開発

### セットアップ

```bash
npm install
npm run dev
```

### ビルド

```bash
npm run build
npm run preview
```

### テスト

```bash
npm run check       # 全検査（lint・各種検査・テスト・ビルド。CI と同じ）
npm test            # Vitest（1回実行）
npm run test:watch  # Vitest（監視）
npm run check:bezel # モニター枠画像の透明開口と retro.css の数値群・clip-path の一致検査（要 uv）
npm run check:bezel-overlays # 画像異変の overlay がモニター枠に 50% を超えて隠れていないかの検査（要 uv。#457）
npm run check:note-fonts # 捜査メモのフォントが字の一覧の全字を持つかの検査（要 uv）
npm run check:scroll # 画面下端より先へスクロールできないことの検査（vh を使うと失敗。要 uv と Chromium、CI 未接続）
```

全検査は `npm run check`（一覧は `src/utils/checkSteps.ts`）。詳細は [新しい舞台の作り方](./docs/stage-pack/stage-pack.md) の「検査」を参照。

### コード整形

```bash
npm run lint      # ESLintチェック
npm run format    # Prettierフォーマット
```

## 🚀 デプロイ

`main`ブランチにpushすると、Cloudflare Pages（Git 連携）が自動でビルド・公開します（https://anomaly2.llll-ll.com/）。GitHub Actions の CI（`.github/workflows/ci.yml`）は `npm run check`（lint・各種検査・テスト・ビルド）を呼ぶだけで、デプロイはしません。

## 📄 ドキュメント

索引は **[docs/README.md](./docs/README.md)**。どの文書にもここから辿れる。

### エンジン仕様（どの舞台にも共通）

- **[ゲーム仕様](./docs/engine/game-spec.md)** - 時間・異変の出現と報告・カテゴリ・字幕と台詞・技術構成・調整値・開発規約
- **[異変の台帳の書式](./docs/engine/anomaly-ledger.md)** - 用語・カテゴリ・排他グループ・制作手順（落書き `memo_image` の追加手順を含む）
- **[台詞台帳の書式](./docs/engine/dialogue-ledger.md)**
- **[音](./docs/engine/audio.md)** - 音の基盤と音の異変の調達方針
- **[セーブデータ](./docs/engine/save-data.md)** - 保存先・スキーマ・規則
- **[筐体とUIのデザイン](./docs/engine/cabinet-design.md)** - デザイントークン・部品・画面遷移・捜査メモ・タイトル画面

### 舞台パック制作（新しい舞台を作る）

- **[新しい舞台の作り方](./docs/stage-pack/stage-pack.md)** - `STAGE_DIR`・`starter/`・`starter-story/`・手順・物語・検査・完成のチェックリスト
- **[舞台設定と舞台パックの構成](./docs/stage-pack/stage-config.md)** - `stage.config.ts` の項目、捜査メモの文面、台詞ルール、非画像異変の足し方
- **[異変画像のプロンプト定型](./docs/stage-pack/anomaly-prompt-template.md)**

### コロナロード固有

- **[ストーリーと設定](./docs/corona-road/story.md)** - 世界・事件・登場人物・結末の正本
- **[コロナロードの概要](./docs/corona-road/overview.md)** - コンセプト・空気・実装状況・調整値・公開先

### 開発者向け

- **[作業規律と不変条件](./docs/README.md#作業規律と不変条件)** - コマンド・完了の判断・守る不変条件

## コントリビューション

バグ報告とバグ修正の Pull Request を歓迎します。送っていただいた場合は、kako-jun がその内容を利用・改変・再配布することに同意したものとします。

## 作者

kako-jun

- https://llll-ll.com
- https://github.com/kako-jun

## ライセンス

Copyright (c) 2026 kako-jun. All rights reserved.（[LICENSE](LICENSE)）

第三者の素材（コード・フォント・画像・データ）には、それぞれのライセンスが適用されます。過去に別のライセンスで公開した版は、引き続きそのライセンスで利用できます。

### フォントの出典

- Caveat（英語の手書き）: SIL OFL 1.1、`public/fonts/OFL-Caveat.txt`
- Zen Kurenaido・Yomogi（捜査メモの日本語の手書き風。必要な文字だけのサブセット `stage/public/fonts/note-*.woff2`。字の一覧 `stage/fonts/note-chars.txt` は文面から生成）: SIL OFL 1.1、`public/fonts/OFL-ZenKurenaido.txt`・`OFL-Yomogi.txt`。元は https://github.com/google/fonts （`ofl/zenkurenaido`・`ofl/yomogi`）。作り直しは `scripts/build-note-fonts.py`
