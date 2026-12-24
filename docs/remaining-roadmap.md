# Round 14 remaining roadmap: sketch-accurate screens

Source of truth: `docs/layout-prototype.html` (structure only). Implement in this order so each screen has its dependencies ready.

## Phase 0 - shell navigation (already started)
- [x] Main Room Home top bar: hamburger -> Room Controls drawer, avatar row (Avatar 1/2), profile icon.
- [ ] Main Room Home bottom nav: Movie | Anime | CUDDLE (center primary) | Games | Music | ... More (opens More Tabs menu).
- [ ] More Tabs Menu: `< BACK` header + list Tab 5..12 (Draw together, Our World, Avatars, Couple Snap, Waves, Browse together, Music Studio, Dates & Surprise).

## Phase 1 - invite flow completion
- [x] Invite Others (three cards).
- [ ] Share modal: Messages / WhatsApp / Copy.
- [ ] Join flow steps: Live camera QR scanner -> Verifying Link -> Onboarding (Name, Avatar, Status) -> Store profile preview -> Verified (both avatars + Add to chat).

## Phase 2 - chat list & snaps reel
- [ ] Couples Chat List (`/chats`): header COUPLES + search/profile, + menu (Create group chat, Linked devices, Create Event, Chat Settings, Group Snap Photo), filter tabs GROUPS / FAMILY / LOVERS / FRIENDS, rows Owner / Partner / Invited Couple 1 / Invited Couple 2.
- [ ] Shared Snaps Reel (`/snaps`): top story ring row (... swipe for more), masonry/grid feed grouped by day (YESTERDAY etc.) with saved snaps (Snap from [Couple], You Made A Snap) + view/like/comment; bottom CTA Make a new snap.

## Phase 3 - camera & preview
- [ ] Make a New Snap / Camera Feed: top-left Back, full-screen getUserMedia feed (mirrored), right vertical rail (Invite partner/couple, Share/Send snap, View location on map, Watch others' snaps), bottom bar (Past snaps gallery left, center shutter circle (click = photo, hold = video), horizontal scrollable filter carousel).
- [ ] Discard action with confirmation modal.
- [ ] Preview After Capture: top-left Discard (with confirmation), video scrubber / image preview, right rail (Save -> To gallery / To snaps, Share, Post to Status).

## Phase 4 - status hub
- [ ] My Status, + Create Status, horizontal cards of statuses from invited couples/others.
- [ ] Media Picker (Gallery / Snaps tabs), multi-select images and videos.
- [ ] Edit Status: preview canvas + bottom toolbar (Add music, Cut, Merge, Save).
- [ ] Upload & Privacy: circular progress ring, Who to see? (Make public vs Selected people checkbox modal listing chat contacts + Save).

## Phase 5 - calls
- [ ] Video call: full-screen Host feed + PiP Guest; dynamic grid when 3+ callers.
- [ ] Bottom controls: Add a new caller from chat, Add filters (live for both callers), Add music, Mute, End Call.
- [ ] Alternate modes: Split-screen Live Filters; Stacked Avatar Emote mode.

## Phase 6 - karaoke
- [ ] Top Search Online bar, Slide Cards carousel, filter tabs (Recommended / Trending / Popular / Duet), song list with Sing.
- [ ] Bottom nav: Explore | Search | Sing (center) | Invite | Profiles.
- [ ] Lyrics & Scoring overlay: synchronized lyrics, Sing together, real-time lyric match scoring, after-round leaderboard (pts + Avatar Emoting + Wins).

## Phase 7 - movie / anime UI
- [ ] Auto-scrolling featured carousel.
- [ ] Category tabs: Trending, Latest, New, Kdrama, C drama, Anime, Hollywood, Love.
- [ ] Card grid + bottom nav (Home, Most Watched, Link App / Import from files, History).
- [ ] Built-in player: synced controls, couple avatars emoting/cuddling overlay, Episodes | Related split lists, non-obtrusive side/overlay chat.

## Phase 8 - game UI & Play Together
- [ ] Header: Menu, Search Game, profile/settings.
- [ ] Filter pills: ALL, SPICY, EVOLVING. Featured carousel + Explore list.
- [ ] Play Together: top scoreboard (Avatar 1 Pts, Avatar 2 Pts), dynamic game area, bottom-right Chat / wheel toggle for side chat.

## Phase 9 - our world
- [ ] Interactive shared canvas with houses, paths, Avatar 1 & Avatar 2.
- [ ] Right-edge vertical toolbar for world actions.
- [ ] Bottom controls: virtual movement joystick (left) + 4-button action pad (Carry / Hug, Run / Cuddle, Plant / Grow, Build / Sing).

## Phase 10 - browse together
- [ ] Search Anything bar + + action menu (Share Screen, Listen together, Watch Together, Navigate together, Create bookmark, Create Tab).
- [ ] Latest news, Create Tab, Recently visited list.

## Phase 11 - music studio hub & DAW mixer
- [ ] Hub: 4-tile grid (Drum Pad, Synth/Wave, Piano Roll, Microphone Record Together) + bottom Open Mix.
- [ ] DAW Mixer: top Import, horizontal multi-track timeline rows, left headers, expandable Effects & Plugins drawer, bottom transport (Rewind, Play/Pause, Fast-Forward).

## Phase 12 - dates & surprise forms
- [ ] Plan a Date: Name of Couples, Loc (place search with image previews), Time, Date, Reservation detail, Reserve.
- [ ] Plan a Surprise: Name of Surprisee, Content of Surprise, Date, Time (Notify me when time is up toggle), Delivery method.

## Notes
- Each phase depends on the previous shell changes; the layout prototype gives the block structure for each screen.
- After each phase, run:
  `$env:Path = 'C:\Users\Admin\AppData\Local\Temp\opencode\node-v24.24.0-win-x64;' + $env:Path; cd C:\Users\Admin\Desktop\MyStudio\luminova-love; npx.cmd tsc --noEmit -p apps/web/tsconfig.json`
- Then push via the usual subtree/commit-tree/gh-push3.ps1 flow.
