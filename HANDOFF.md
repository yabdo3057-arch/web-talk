# TalkStage: project handoff (read this first)

Last updated: 2026-12-20. This file lets any engineer or AI assistant continue the project without the
original chat. The owner works in **Arabic (Egyptian)** on Windows; keep explanations short and give
shell commands one per block.

## 1. Goal
Build **TalkStage**, a voice/video chat-room platform that works like **Paltalk**, as two products on one
backend: a **website** and an **Android app**. The platform owner account is nicknamed **Geo**.

## 2. Repositories
| Repo | What | Stack |
|---|---|---|
| `yabdo3057-arch/web-talk` | Website + Node server | React 19, Vite, TypeScript, Express + `ws` WebSocket, Firebase (Auth, Firestore), LiveKit |
| `yabdo3057-arch/Talk` | Android app | Kotlin, Jetpack Compose, Firebase (Auth, Firestore, Functions), Cloud Functions in `functions/` |

Both were generated in **Google AI Studio** (web app `71dc8842-...`, Android app `27af12a2-...`) and are synced
to GitHub from there. The website runs on **Cloud Run via AI Studio "Publish"** (it needs a long-running
server for WebSockets; static hosting is not enough).

## 3. Firebase
- Web: project `gen-lang-client-0500059874`, Firestore database `ai-studio-talkstage-71dc8842-3481-45af-99aa-b7defafca04c`.
- App: its own Firestore database `ai-studio-android-talkstag-27af12a2-4fb5-43f9-a6cb-1dc24df65a2b`
  (project id still to be confirmed from `app/google-services.json`).
- **The two backends are not unified yet** (different schemas: web `rooms/.../members`, app `rooms/.../participants`).
  Target schema is described in `UNIFIED_SCHEMA.md` and `DATABASE_V2.md`.

## 4. Security model (do not weaken)
- **Platform owner = server-issued custom claim `owner: true`** (script: `scripts/set-owner-claim.mjs` in web,
  `functions/set-owner-claim.mjs` in the app). No email address appears in rules or code.
- **WebSocket identity is verified server-side** (`server/auth.js`): Firebase ID token is verified, role is read from
  Firestore. Never trust `uid` / `role` sent by the browser. REST moderation endpoints require platform staff.
- **Owner is protected** from kick/ban/mute; every moderation action is written to `platform_audit` (and
  `rooms/{id}/admin_log` for the room owner).
- **Money and status are server-only**: coins, gifts and crown points change only in Cloud Functions (`sendGift`,
  `grantCoins`). Clients cannot write `coinBalance`, `credits`, `crownPoints`.
- **Nicknames are unique** (`nicknames` registry, case-insensitive). Members need 4+ characters; 1-3 characters are for
  the owner and staff. "Geo" and variants are reserved for the owner. `Stage_xxxx` is the system masked handle.
- Sign in with **nickname + password** works through `POST /api/auth/resolve-login` (rate limited; the email is only
  returned after the password is verified).
- Room moderation tiers: **Room Owner > Super Admin > Admin > Member**; nobody acts on an equal or higher rank.
  Red dot (restrict voice/video/text), Bounce (24h), Lower all hands, Bans exist in both web and app rules.

## 5. What is done (merged to `main`)
Web: LiveKit voice (token function + client hook, not deployed), verified WebSocket + audit, DB v2 (Super Admin, red dot,
bounces, admin log, tags, reports, pals/blocked/followed), room layout fix, Paltalk-style tags (owner star, A, SA, VIP),
admin tools UI (Red dot, Bounce, Lower hands, Make Super Admin), unique nicknames, nickname login, tier avatars.
App: server-side coins/gifts, owner via claim + name Geo, profile timeout, tags (A / SA, red dot), nickname rules,
room moderation core (staff, restrictions, bounces, lower all hands, rules, repository, view model), VIP purple.

## 6. Not done / backlog (priority order)
1. **App UI buttons** for Red dot, Bounce, Make Admin / Super Admin, Lower hands in `OwnerUserContextMenu.kt`
   and the room screen (view model + repository are ready: `setRoomRank`, `setRestriction`, `bounceParticipant`, `lowerAllHands`).
2. **Geo premium look** everywhere (gold shimmer name + crown) and tier-colored names (one ladder for web and app).
3. Rooms like Paltalk: list tabs (All / Following / Recent), mic queue vs free mic, follow room, G/R rating restriction per user.
4. Deploy: web Cloud Functions (needs Blaze plan + LiveKit secrets `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`);
   app rules + functions (`firebase deploy --only firestore:rules,functions` in the app project).
5. LiveKit in the Android app (`livekit-android`) and **one shared Firebase project + schema** (see `UNIFIED_SCHEMA.md`).
6. Real coin purchases (Google Play Billing + server receipt check), weekly gift leaderboard function.
7. Arabic translations for the new admin buttons; nickname login in the app (needs a Cloud Function).

## 7. Known risks (not verified)
- Firestore **rules were never run against an emulator** (no emulator in the dev sandbox). Test every flow after deploying.
- **Kotlin code was never compiled by the assistant** (no Android SDK). Always build in Android Studio before merging.
- LiveKit and the Cloud Functions have **not been deployed or tested**.
- Rules add `get()` reads; very busy rooms could hit the per-request read limit. Watch for `permission-denied` for staff.

## 8. Paltalk facts (confirmed from Paltalk help pages) vs TalkStage design
Confirmed: room tiers Admin ("A") / Super Admin / Room Owner (grey star, Admin Monitor); Red dot = restrict
voice/video/text; Bounce = 24h kick; Ban; "remove all hands"; give mics to all; subscription level = colored circle with
letters (VIP purple) and the nickname color follows the level; credits buy virtual gifts; weekly gift leaderboard; rooms
can be followed; admin text is red. Paltalk itself moved from crowns to achievement levels (1-130).
Everything else (other tier colors, SA badge, gold owner look) is TalkStage's own design.

## 9. How the owner works with the assistant (important)
- The assistant cannot push to GitHub. It delivers **`.patch` files**; the owner applies them in **CMD**:
  ```
  cd /d d:\gt\web-talk-clean        (or d:\gt\Talk)
  git checkout main
  git pull
  git checkout -b <branch>
  git am d:\gt\<file>.patch
  git push -u origin <branch>
  gh pr create --fill
  gh pr merge --merge
  ```
  (PowerShell: use `d:` then `cd d:\gt\...` instead of `cd /d`.) Local work dir: `d:\gt\web-talk-clean` for the web
  (the old `d:\gt\web-talk` has a broken index, do not use it) and `d:\gt\Talk` for the app. Never run `git add .`
  there: it contains stray files (`node_modules`, `npx`, `{`, `package-lock.json`, `git`).
- **AI Studio caveats:** after merging to GitHub, use *Pull* in the AI Studio GitHub panel, then **Publish**. Do **not**
  press *Fix* or *Push to GitHub* in AI Studio (Gemini edits an old copy and can overwrite the security code). In the
  conflict dialog choose the **GitHub** side.
- Secrets: never commit a service-account key. The key used for the owner claim was deleted from `D:\keys\sa.json`.
- Deploy rules: `firebase deploy --only firestore:rules --project gen-lang-client-0500059874` (web project).
- Keep answers honest about what is untested; the owner values patches delivered early (usage limits run out).

## 10. Paste-ready prompt for a new assistant / another account / Antigravity
> You are continuing the TalkStage project (Paltalk-like voice rooms: web + Android). Read `HANDOFF.md` and
> `AGENTS.md` in both repos (`web-talk`, `Talk`) before doing anything. Respect section 4 (security model) and
> section 9 (workflow). The owner speaks Egyptian Arabic and uses Windows CMD. Continue with section 6, item 1.
> Deliver changes as small `.patch` files (or commits on a branch) and say clearly what is untested.
