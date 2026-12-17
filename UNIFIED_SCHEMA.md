# TalkStage unified backend (Android app + web)

**Decision:** one Firebase project + one Firestore database, using the **web schema and its
hardened rules** (PII isolation, strict keys, tested) as the base. The Android app
(`Talk`) is migrated to it, and the app-only features are added to the web rules.
The app is unreleased, so there is no user data to migrate.

## 1. Collections (target)

| Unified path | Source | Notes |
|---|---|---|
| `profiles/{uid}` | web | public profile, no PII. Gains app fields (below) |
| `users_private/{uid}` | web | email / real name, owner+admin read only |
| `admins/{uid}` | web `admins` + app `staffRoles` | merge: `role`, `jobTitle`, `canMintShortNicks`, `canCloseRooms`, `canBanUsers`, `canManageReports` |
| `server_bans/{uid}` | web `server_bans` + app `bannedUsers` | |
| `platform_config/{id}` | web + app `platformConfig` | add `maintenanceMode`, `allowRoomCreation`, `globalChatEnabled` |
| `system_broadcasts/{id}` | web | |
| `rooms/{roomId}` | web | app `hostId` -> `ownerId`; add `ageRating`, `visibility`, `roomCode`, `maxStageSeats`, `featured` |
| `rooms/{roomId}/members/{uid}` | web `members` + app `participants` | add `onStage`, `micQueueOrder`, `crownLevel`; app `micActive`/`camActive` are LiveKit state, not stored |
| `rooms/{roomId}/messages/{id}` | both | `messageType: 'gift'` is **server-written only** |
| `rooms/{roomId}/bans/{uid}` | web | |
| `direct_messages/{threadId}/messages/{id}` | web `direct_messages` + app `directThreads` | |
| `profiles/{uid}/pals/{palId}` | app `users/{uid}/pals` | NEW in web rules |
| `profiles/{uid}/blocked/{id}` | app `blockedUsers` | NEW |
| `reports/{id}` | app | NEW, create-only for users, read for staff |
| `nicknames/{lowerNick}` | app | NEW, reserved/rare nicknames |

## 2. Field mapping (profile)

| App `publicProfiles` | Web `profiles` |
|---|---|
| `displayName` / `nickname` | `nickname` |
| `coinBalance` | `credits` (**server-write only**) |
| `authorityTier` (owner/admin/member) | `platformRole` |
| `nameColor` (dye tiers) | `nickColor` / `nickGradient` |
| `crownLevel`, `crownPoints` | NEW (**server-write only**) |
| `flair`, `staffTitle`, `bio`, `discoverable`, `country` | NEW |

## 3. Money rules (already applied in the app patch)
- `credits`, `crownPoints`, `crownLevel` are never writable by clients.
- Gifts: Cloud Function `sendGift` (transaction). Purchases: a function that verifies the
  Play Billing / Stripe receipt, then credits. `grantCoins` is Owner-only.

## 4. Media
- LiveKit SFU. Function `getLiveKitToken({roomId})` checks membership + bans, and issues a
  subscribe-only token to moderator-muted members. Secrets: `LIVEKIT_URL`,
  `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (`firebase functions:secrets:set ...`).

## 5. Migration steps for the Android app
1. Point `google-services.json` + `firestore_database_id` to the web project/database.
2. Rewrite `TalkStageRepository` paths and field names per sections 1-2.
3. Port `functions/sendGift` and `grantCoins` from the app patch to the web project
   (change collection names per section 1) and delete the old copy.
4. Add `livekit-android` and a `LiveKitRoomController` mirroring `useLiveKitRoom.ts`.
5. Extend `firestore.rules` with `pals`, `blocked`, `reports`, `nicknames` blocks and
   re-run `firestore.rules.test.ts`.
