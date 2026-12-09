# Abyss Crew v2 (طاقم الهاوية) — Full Project Progress Report

**Status:** All 6 Phases Complete, Tested & Verified Live  
**Workspace:** `/home/faris/Documents/GAME`  
**Stack:** Phaser 3 + TypeScript + Vite (client), Node.js + Express + Socket.IO (server), Vitest (testing), HTML/CSS RTL (`Cairo` font), 100% Free & Open-Source.

---

## 0. Planning, Skills & Environment Setup

- **Plan Review & Enhancement ([abyss-crew-v2-gemini-prompts.md](abyss-crew-v2-gemini-prompts.md)):**
  - Clarified Saboteur's 5-sabotage win condition as **5 active unrepaired sabotages at once** (plus 3-player 1v1 Saboteur majority check).
  - Specified **HTML/CSS RTL Overlays** for Lobby, HUD, Task Modals, Chat, and Voting while keeping **Phaser 3** focused on the 2D ship world.
  - Added `?dev=1` solo/bot test mode starting in Phase 1 and a lightweight `SoundManager` stub starting in Phase 2.
  - Clarified Phase 2 (Octopus) **full crew revival** (spectators + ejected Saboteur rejoin as one team) and dynamic pin scaling for 3–6 players.
- **Workspace Skills Installed (`.agents/skills/`):** Copied 13 relevant skills from `agentic-awesome-skills` (`web-games`, `2d-games`, `multiplayer`, `game-design`, `game-art`, `game-audio`, `mobile-games`, `mobile-native`, `sfxmint`, `vitest-skill`, `typescript-expert`, `nodejs-backend-patterns`, `i18n-localization`).
- **Runtime:** Installed Node.js `v22.14.0` + npm `10.9.2` into `~/.local/bin`.
- **Visual Assets (Nano Banana `image-generator`):** Generated, processed, and logged in [CREDITS.md](CREDITS.md):
  - `client/public/assets/ocean-bg.png` — stormy deep-sea 2D pixel-art parallax backdrop
  - `client/public/assets/logo.png` — Abyss Crew brass ship wheel & tentacle emblem
  - `client/public/assets/sailor.png` — chroma-keyed transparent sailor sprite (color-tinted per player)
  - `client/public/assets/octopus.png` — chroma-keyed transparent Giant Abyssal Octopus boss sprite
- **Free LLM Worker Pool (`free-llm-workers`):** Used throughout Phases 1–6 for Arabic i18n drafts, 25-task layout & flavor generation, `SoundManager` drafting, `README.md` drafting, and parallel static code reviews that caught real edge cases.

---

## Phase 1 — الأساس: المشروع واللوبي والخريطة والحركة

**Delivered:**
- **Monorepo Workspace:** Root `package.json`, `tsconfig.base.json`, `vitest.config.ts`, `.gitignore`, and workspaces `shared/`, `server/`, `client/`.
- **Shared Layer (`shared/src/`):**
  - `types.ts` — `GamePhase`, `PlayerState`, `RoomState`, `WorldSnapshot`, `InputState`, constants & error codes.
  - `protocol.ts` — strict typed Socket.IO `ClientToServerEvents` & `ServerToClientEvents`.
  - `stateMachine.ts` — pure `GamePhase` lifecycle transition validator.
  - `map.ts` — 3-deck side-view ship cutaway JSON (`walls`, `ladders`, all 25 `task_spots`, `vents`, `flood_zone`, `spawns`, Arabic room labels).
  - `physics.ts` — deterministic AABB wall collision, deck gravity, ladder center-snapping, one-way ladder hatches, and flood slowdown.
- **Server (`server/src/`):**
  - `index.ts` — Express + Socket.IO server listening on `0.0.0.0:3001`, `/api/lan-info` endpoint, prints LAN & Dev URLs.
  - `roomManager.ts` — 4-letter room codes, 3–6 player limits, host transfer, mid-game reconnect by name (with 30s grace period), and `?dev=1` bots / solo start.
  - `gameLoop.ts` — 20 tick/sec authoritative simulation loop + bot wandering.
- **Client (`client/src/`):**
  - `ui/lobby.ts` — Arabic RTL lobby with create/join code, color picker, player list, live LAN QR code (`qrcode`), and `?dev=1` bot/solo controls.
  - `ui/hud.ts` & `ui/touchControls.ts` — RTL HUD + mobile virtual joystick & Interact button (with `mobile-native` viewport, safe areas, 16px inputs).
  - `game/ShipScene.ts` — Phaser 3 world with parallax ocean, 3 decks, ladders, 25 task consoles, vents, flood water, color-tinted interpolated sailors, smooth follow camera, and live minimap.

**Bugs Caught & Fixed During Verification:**
- Fixed `shared/package.json` `exports.default` to `./dist/index.js` for direct Node production execution.
- Fixed ladder-exit vertical velocity (`vy = 0`) and extended one-way hatch support to all intermediate deck floors crossed by multi-deck ladders.
- Added 30s reconnect grace period for active rooms when the sole human reloads the page.

---

## Phase 2 — قلب اللعبة: الأدوار والمهمات والسلامة

**Delivered:**
- **Roles & Private Data (`server/src/taskEngine.ts`):** Random Saboteur assignment, 3 unique tasks per Crew player, 3 fake tasks for Saboteur (`isFake: true`) showing the same `⚙️ يعمل...` overhead status, emitted privately via `player:private`.
- **6 Interactive Task Templates (`client/src/tasks/templates.ts` & `taskModal.ts`):**
  1. `timing_bar` (شريط التوقيت)
  2. `memory_sequence` (حفظ التسلسل)
  3. `wire_connect` (توصيل الأسلاك)
  4. `rhythm_tap` (ضغط سريع بإيقاع)
  5. `slider_balance` (توازن بالسلايدر)
  6. `scrub_clean` (مسح وتنظيف)
- **Game Loop Systems:** 3-second Role Reveal (`ROLE_REVEAL`), 8-minute timer (`480s`), Ship Integrity meter (`0–100%`), global 70% Crew task progress bar, dynamic flood water level + rising water bubbles, Phase 1 win/loss evaluation, and Game Over screen (`client/src/ui/overlays.ts`).
- **Audio Stub (`client/src/audio/soundManager.ts`):** Web Audio API synth SFX with mute toggle persisted in `localStorage`.

**Bugs Caught & Fixed During Verification:**
- Worker review caught & fixed Memory Sequence retry lock, Wire Connect post-cleanup timer guard, and re-entrant modal cleanup ordering.
- Live browser check caught & fixed `.my-tasks-card` top offset so wrapped HUD buttons never tuck behind it on narrower screens.

---

## Phase 3 — الـ25 مهمة + النسخ المتخربة + `/debug`

**Delivered:**
- **All 25 Tasks ([shared/src/tasks.config.ts](shared/src/tasks.config.ts)):** Complete configuration for tasks `#1`–`#25` across 5 categories (`engines`, `water`, `navigation`, `deck`, `support`), each with unique icon, accent color, Arabic flavor text, action label, reward/penalty, and **1.5× harder sabotaged variant** (`getEffectiveTask`).
- **Special Task Hooks ([server/src/specialTasks.ts](server/src/specialTasks.ts)):**
  - **Task #23 (`طبخ وجبة`):** Grants everyone a **20-second `1.35×` speed boost**.
  - **Task #25 (`فحص الخرائط`):** Reveals which deck(s) currently have active sabotages.
- **Standalone `/debug` Page ([client/src/debug/debugPage.ts](client/src/debug/debugPage.ts)):** Accessible at `/debug` with category filters, Normal vs. Sabotaged (`1.5x`) toggle, individual task launcher, 3-second timeout tester, and live result badges.

---

## Phase 4 — المخرّب والاجتماعات

**Delivered:**
- **Saboteur Abilities (`roomManager.ts`, `gameLoop.ts`, `hud.ts`, `ShipScene.ts`):**
  - **Sabotage Task:** 4-second channel (interrupted on movement), 30s cooldown, max 5 active unrepaired sabotages (= Saboteur win), pulsing crimson beacons on ship & minimap, repairable by any Crew member.
  - **Open Leak:** `−12%` Ship Integrity (35s cooldown).
  - **Cut Lights:** 15-second blackout dimming vision for Crew while Saboteur keeps visibility (45s cooldown).
  - **Secret Vent:** Instant teleport between paired vents (10s cooldown).
  - **Proximity Hint:** Subtle Arabic warning to nearby Crew on the same deck without revealing the Saboteur's name.
- **Emergency Meetings & Spectators (`server/src/meetingEngine.ts`, `client/src/ui/meetingOverlay.ts`):**
  - 1 Emergency Bell per player per round (`PLAYING -> MEETING`).
  - 45s Arabic RTL text chat discussion -> 20s secret voting (or Skip) -> 4s result screen.
  - Tie/Skip resumes `PLAYING`; innocent ejection deducts `−10%` integrity + switches player to translucent **Spectator (`👻`)** + checks 3-player 1v1 Saboteur majority; Saboteur ejection transitions into `BOSS_INTRO`.

---

## Phase 5 — الأخطبوط العملاق (Giant Octopus Boss)

**Delivered:**
- **Authoritative Boss Engine ([server/src/bossEngine.ts](server/src/bossEngine.ts)):**
  - Revives all players (including spectators & ejected Saboteur) into one unified crew.
  - Dynamic pin scaling (`1` pin for ≤3 active players, `2` pins for 4–6 players).
  - **3 Tentacle Attacks:** `ذراع السطح` (breaks planks), `ذراع الميلان` (tilts ship; crew counter-balances by moving opposite), `ذراع الخطف` (grabs player; 10s rescue window).
  - **3 Boss Stages:** Stage 1 (Net pin + Harpoon strike to sever all 3 tentacles) -> Stage 2 (charge & fire Main Cannon at Octopus head) -> Stage 3 (45s last stand) -> **Victory (`boss_defeated` — tied to ship and towed to port)** or **Defeat (`integrity_zero` / `all_eliminated`)**.
- **Client Boss Visuals & HUD ([ShipScene.ts](client/src/game/ShipScene.ts), [bossHud.ts](client/src/ui/bossHud.ts)):**
  - Intro camera shake, animated looming `octopus.png` behind the Upper Deck, 3 waving tentacles, smooth ship-tilt camera rotation, Arabic RTL Boss HUD, and `?dev=1` `"🦑 اختبار الأخطبوط"` quick-launch button.

---

## Phase 6 — الصقل والتشغيل المجاني

**Delivered:**
- **Storm VFX & Character Animations (`ShipScene.ts`):** Rain streaks, periodic distant lightning flashes, red emergency danger pulse (`integrity <= 35%`), gradual passive ship tilt, damage camera shake, and walk/climb sprite tilt animations.
- **Adaptive Procedural Audio (`soundManager.ts`):** Ocean wave ambient noise bed, adaptive low-frequency tension pulse, Emergency Bell, Alarm, and Cannon Blast SFX.
- **Post-Game Saboteur Report (`overlays.ts`):** Tracks and displays `سجل أفعال المخرّب` (all sabotages, leaks, blackouts, and vents performed).
- **6-Bot Stress Test ([scripts/stress-bots.mjs](scripts/stress-bots.mjs)):** Simulates 6 concurrent players + 20 Hz movement + mid-game reconnect (`npm run test:bots`).
- **Production Deployment & Docs ([README.md](README.md), [CREDITS.md](CREDITS.md)):** One-command production server (`npm run build && npm start` on port `3001`), LAN Wi-Fi QR setup, and optional free Cloudflare Tunnel guide.

---

## Final Verification Summary

| Check | Result | Details |
|---|---|---|
| **Vitest Unit & Integration Tests (`npm test`)** | ✅ **31 / 31 Passed** | 7 test suites (`stateMachine`, `physics`, `roomManager`, `taskEngine`, `phase3Tasks`, `phase4SabotageMeeting`, `phase5Boss`) |
| **TypeScript Typecheck (`npm run typecheck`)** | ✅ **0 Errors** | Clean across `shared`, `server`, and `client` |
| **Production Build (`npm run build`)** | ✅ **Success** | `shared`, `server`, and Vite `client/dist` built cleanly |
| **Live Browser Verification (Phases 1–5)** | ✅ **Passed** | Verified Lobby, QR, 3-deck movement, Role Reveal, 6 task templates, `/debug`, Saboteur abilities, Emergency Meeting & chat, and Octopus Boss stages — **0 console errors, 0 failed network requests** |
| **6-Bot Stress Test (`npm run test:bots`)** | ✅ **Passed** | 6 concurrent clients against live production `npm start`, mid-game reconnect verified, **208 snapshots synced** |

---

## Quick Run Commands

```bash
# Development (Server :3001 + Vite :5173)
npm run dev

# Production (Single port :3001 serving both Server & built Client)
npm run build && npm start

# Tests
npm test
npm run test:bots
```
