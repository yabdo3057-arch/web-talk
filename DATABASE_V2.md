# TalkStage database v2 (Paltalk model)

Confirmed from Paltalk's public help pages (everything else is TalkStage's own design):
- Room tiers: **Admin** (shown as "A"), **Super Admin** (more power: bans, room edits), **Room Owner** (grey star, Admin Monitor).
- Admin tools, in order of severity: **red dot** (restrict voice / video / text), **bounce** (24h kick, lifted from Admin Console > Bans & Bounces), **ban**.
- Admin menu: **remove all hands** (new entrants get a red dot), **give mics to all**, **give mic back**.
- Mic: raise-hand queue, or free mic; mic can be locked.
- Subscription tier = colored letter circle (VIP is purple), shown in pal list, participant list and chat.
- Credits buy virtual gifts; weekly gift leaderboard (region / pals / everyone); rooms can be followed.

## New / changed in this patch (rules + types, no UI yet)
| Path | Purpose | Who writes |
|---|---|---|
| `rooms/{id}/members/{uid}.role` | adds `superAdmin` | room owner / platform admin |
| `...members/{uid}.restrictVoice/Video/Text` | red dot | room staff, on ordinary members only |
| `rooms/{id}/bounces/{uid}` | 24h kick, blocks rejoin | room staff |
| `rooms/{id}/bans/{uid}` | ban / unban | room staff (not on staff) |
| `rooms/{id}/admin_log/{id}` | Admin Monitor | **server only**, room owner reads |
| `tag_definitions/{id}` | tag registry (letter, color, rank) | platform owner |
| `reports/{id}` | user reports | any user creates, platform staff reviews |
| `leaderboard_weekly/{week}/entries/{uid}` | gift leaderboard | Cloud Function only |
| `profiles/{uid}/pals, blocked, followedRooms` | private lists | the user |

Rank order everywhere: owner 4 > superAdmin 3 > admin 2 > member 1. Nobody acts on an equal or higher rank.

## Still to build on top of this (UI + server)
1. Tag chips in lists / chat / stage from `tag_definitions` (seed: `src/data/tagDefaults.ts`).
2. Admin menu: remove all hands, give mics to all, red dot toggles, Bans & Bounces console, Admin Monitor panel.
3. Mic queue vs free-mic room setting, follow room, pal list, block, report.
4. Weekly leaderboard Cloud Function. 5. Same screens in the Android app.
