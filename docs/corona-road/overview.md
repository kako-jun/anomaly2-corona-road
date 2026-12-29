# コロナロード固有の概要

このリポジトリが今出している舞台「Anomaly²: Corona Road」の、コンセプト・空気・実装の経緯・調整値。エンジンの仕様は [`../engine/game-spec.md`](../engine/game-spec.md)、物語・設定の正本は [`story.md`](story.md)。ここに書いたものは、別の舞台では置き換わる。

ホーム画面（インストール後）に出る名前は「Anomaly²」（`stage/stage.config.ts` の `title.short`）。作品名の表記は「Anomaly²: <副題>」（上付き数字、半角コロンと半角スペース）で、`Anomaly2`・ハイフン区切りは使わない。

## ゲームコンセプト

**Anomaly²: Corona Road** is an anomaly detection horror game set in an underground shopping corridor in Japan. The core concept is a meta-horror experience where the rules of anomaly detection themselves break down in later stages.

### Tagline

"Monitor the cameras. Report the anomalies. Trust your eyes... or don't."

> **Setting and story:** the single master is [`story.md`](story.md) (era, case, characters, the twist, open questions).

> **Direction:** the rules in the engine spec are the _current implementation_ and are provisional. Corona Road is meant to be much harder and more analog than typical anomaly games (target ~300 anomalies, retro display and knobs; see `docs/engine/cabinet-design.md` §11 and `docs/engine/anomaly-ledger.md`). It will **not** use the standard rule of being attacked when time runs out and losing life. Direction so far: each wrong report (お手つき) gives the player a small hint, and the number of wrong reports allowed is kept strict (low) so that spam-reporting is not a viable strategy. The other rules (timing, any other way to lose) are undecided.

## Design Philosophy（この舞台の空気）

### Atmosphere

- **Retro Horror**: Inspired by analog horror and surveillance footage aesthetics
- **English-only UI (HUD and equipment labels)**: Creates alienation and professional surveillance system feel. Subtitles, the title notes and the other words to read follow the game's language, Japanese or English (the browser's, or the one chosen on the title, #37; docs/engine/cabinet-design.md §7)
- **Minimalist**: Focus on tension, not jump scares
- **Showa Era Aesthetics**: 1960s-80s Japanese underground corridor design

## 公開先

- **Deployment**: Cloudflare Pages (Git integration): a push to `main` builds and publishes to https://anomaly2.llll-ll.com/. GitHub Actions CI only verifies (lint, seven checks, tests, build; the list is in "Testing" below) and does not deploy

## 調整値（コロナロード）

エンジンの既定は [`../engine/game-spec.md`](../engine/game-spec.md) の「6. 調整値」。

- **出現間隔**: 最終人物（子供）を見つけた後は 15 秒（#273。`stage/stage.config.ts` の `story.final.pacing`）
- **同時出現の上限**: 最終人物を見つけた後は 8（`story.final.pacing`）。4 / 8 の数字は決定済み（#344）、「終わり」を「子供を見つけた後」と読むことは確認済み（#325/#344）

## 実装状況（チェックリスト）

### ✅ Completed Features

### Core Systems

- [x] Game state management (idle/playing/win/lose)
- [x] 8-minute game loop with real-time conversion
- [x] Anomaly spawning system (first at 12 s, then every 30 s; see Anomaly System)
- [x] Win/lose condition checking

### UI Components

- [x] Start screen with instructions
- [x] Display windows (shift time, reports, strike lamps)
- [x] Camera view (frame-tap / button / key controls; the swipe was removed in #409)
- [x] REPORT key and type-picker dialog
- [x] REPORT lamp blinks while 3+ anomalies are unreported (`ALERT_UNREPORTED_MIN` in `gameConfig.ts`, `shouldAlert`; steady lit under reduced motion; no caption by decision; #344)
- [x] Game over screens (win/lose)
- [x] Share what was found (#455): a key at the bottom-left of the result (the paper's size is untouched) opens a sheet with thumbnails of the picture anomalies found that night, one chosen, one button that opens the OS share sheet with a picture of the monitor (details: `docs/engine/cabinet-design.md` "Sharing a found anomaly", `docs/engine/save-data.md` `lastShift.foundIds`)

### Camera System

- [x] 8 camera feeds defined (with provisional WebP imagery)
- [x] Multi-input navigation (keyboard / numbered buttons / frame tap; swipe and drag removed in #409)
- [x] Numbered camera buttons with a green selected lamp (no anomaly indicator)
- [x] Anomalies shown as transparent overlay images on the base photo, with the same brightness / contrast filter as the photo
- [x] Monitor OSD (`CAM n`, REC)

### Anomaly System

- [x] 5 anomaly categories implemented
- [x] Ledger-driven anomaly selection (`stage/anomalies.yaml`)

### Reporting System

- [x] Category-based reporting (5 types, text labels)
- [x] Correct/incorrect detection
- [x] Strike counter (3 max)
- [x] Report button **always enabled** — false reports cost a strike (intentional risk/reward; the player decides when to act)
- [x] OSD result message on the monitor for every report

### Visual Polish

- [x] Unified design-token system (see docs/engine/cabinet-design.md)
- [x] Retro CRT cabinet UI: scanlines, moving noise, knobs (brightness / contrast / VOL), movie-style subtitles (see docs/engine/cabinet-design.md §8, §11; lines come from the dialogue ledger, sample text only until it is written)
- [x] Monospace JetBrains Mono styling
- [x] Material 3-style semantic palette
- [x] Mobile-optimized layout, centered on desktop
