# TalkStage x Paltalk parity roadmap

Owner account: **Geo** (platform owner = custom claim `owner: true`, set with the claim script).
Confirmed from Paltalk's public help pages: room tiers Admin / Super Admin / Room Owner,
Admin Monitor (owner sees admin actions), Admin Console "Bans & Bounces", Red Dot
(restrict voice/video/text), Bounce (kick), Ban, remove all hands / mics, owner decides who may
assign admins, platform can restrict a user from all G-rated rooms.

| Feature | Web | App | Status |
|---|---|---|---|
| Platform owner via server-verified claim, name Geo reserved | done | done | this patch |
| Verified WebSocket identity, owner protected from kick/ban/mute | done | n/a | this patch |
| Platform audit log (`platform_audit`, owner-read only) | done (server) | todo | partial |
| Real voice/video (LiveKit) | done (needs LiveKit keys) | todo (`livekit-android`) | partial |
| Server-side coins/gifts/crown points | n/a | done | done |
| Room tiers: Admin / Super Admin / Room Owner | admin+owner only | host/admin | todo: add `superAdmin` |
| Admin Monitor (room owner sees admin actions) | todo | todo | todo |
| Red Dot (restrict voice/video/text per user) | mute only | todo | todo |
| Remove all hands / give mic to all | todo | todo | todo |
| Bans & Bounces console (list + unban) | partial | todo | todo |
| Restrict user from a room category (e.g. G) | todo | todo | todo |
| One Firebase project + shared schema | spec only | todo | see UNIFIED_SCHEMA.md |
| Real coin purchases (Play Billing + server receipt check) | n/a | todo | todo |
