# TalkStage Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: User email addresses live strictly in `/users_private/{userId}` and are readable only by `userId` or a verified Platform Owner/Admin. `/profiles/{userId}` contains zero PII.
2. **No Self-Assigned Privileges**: A regular user cannot create a profile with `platformRole != 'member'`, cannot create `/admins/{uid}`, and cannot elevate `platformRole`, `isBanned`, or `isVip` on update.
3. **Platform Owner Authority**: Only the verified Platform Owner (`yabdo3057@gmail.com` with `email_verified == true`) or trusted `/admins/{uid}` documents can permanently delete rooms, modify `/platform_config/settings` (global announcements & settings), globally ban users, or override moderation.
4. **Master Gate & Ban Enforcement**: Users cannot join `/rooms/{roomId}/members/{uid}` or post to `/rooms/{roomId}/messages/{messageId}` if the parent `/rooms/{roomId}` does not exist, or if `/rooms/{roomId}/bans/{uid}` exists, or if the user's profile has `isBanned == true`.
5. **Immutable Audit & Strict Keys**: Every document create validates `hasAll` + `hasOnly` (blocking shadow fields), every update enforces `isValid[Entity](incoming())` AND `affectedKeys().hasOnly(...)`, and `createdAt`/`ownerId`/`uid` are strictly immutable.
6. **Secure List Queries**: No `allow list` uses blanket `isSignedIn()` or DB lookups (`get()`/`exists()`). Every `allow list` validates `resource.data` directly (e.g., `resource.data.isPublic == true`, `resource.data.roomId == roomId`, `request.auth.uid in resource.data.participants`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Privilege Escalation (Profile Create)**: Regular user tries to create `/profiles/{uid}` with `platformRole: "owner"`. -> MUST FAIL (`PERMISSION_DENIED`).
2. **Self-Role Update**: Regular user updates `/profiles/{uid}` attempting to change `platformRole: "admin"` or `isBanned: false`. -> MUST FAIL.
3. **Shadow Field Injection**: User creates `/rooms/{roomId}` with valid fields plus ghost field `superSecret: true`. -> MUST FAIL.
4. **Identity Spoofing (Room Owner)**: User A tries to create `/rooms/room-1` with `ownerId: "user-B"`. -> MUST FAIL.
5. **Unverified Admin Email Spoof**: Unverified user (`email_verified: false`) with email `yabdo3057@gmail.com` attempts to delete a room or update `/platform_config/settings`. -> MUST FAIL.
6. **PII Blanket Read**: Regular User A attempts `get` on `/users_private/user-B`. -> MUST FAIL.
7. **Unauthorized Room Deletion**: Regular member (even non-owner) attempts `delete` on `/rooms/room-1`. -> MUST FAIL.
8. **Banned User Message Post**: User banned in `/rooms/room-1/bans/{uid}` attempts to create `/rooms/room-1/messages/msg-1`. -> MUST FAIL.
9. **Orphaned Subcollection Write**: User attempts to create `/rooms/nonexistent-room/messages/msg-1`. -> MUST FAIL.
10. **ID Poisoning / Payload Exhaustion**: User attempts to write `/rooms/bad..id..with..spaces` or a 10KB `text` string in a chat message. -> MUST FAIL.
11. **Direct Message Eavesdropping**: User C (not in `participants`) attempts to read or list `/direct_messages/userA_userB/messages`. -> MUST FAIL.
12. **Timestamp Forgery & Value Poisoning**: User submits a client-forged `createdAt` not matching `request.time` or sets `credits: "999999"` (wrong type) on `/profiles/{uid}`. -> MUST FAIL.
