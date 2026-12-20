# T02 review (round 1): Deep link survives saved session under Strict Mode

Tests: deep-link.test.ts 20/20, tsc exit 0. The reviewer started no servers.

BLOCKING:
- Deep link lost when the saved session has a tag (R25 "Open in app to buy"). Restore sets feedTag='trap' and the guard records it as handled; `openBeat` (app-shell ~374-377) injects the beat and calls `setFeedTag(null)`; `claimTagChange` sees a real change; `returnFeedRef` is null after restore, so the tag effect's else branch runs `loadFeed(null,'replace')` and replaces the opened beat with a fresh feed at index 0. Reproduced in the executor's own test model (probe: scratchpad/t02-probe.test.ts, savedSession(beatsOf('trap',5),3,'trap') + deepLinkId 'older-60' ends on 'fresh-0'), in Strict Mode and in prod. Fix: when openBeat clears the tag to inject a beat, mark that change as handled (and clear returnFeedRef) so the tag effect does not reload or restore over it; add the case for both modes.

LATER:
- Same override without reload: notification open for a beat outside a tag feed → tag effect restores returnFeedRef over the injected beat (older code). Covered if the fix also clears returnFeedRef on inject.
- Tests drive a hand-written model of the effects, not app-shell itself; add a pointer comment or a StrictMode render test.
- Restored tag session no longer reloads to index 0 (intended). Clearing the tag after a restored tag session loads a fresh main feed (older behaviour; separate key would keep it).
- `shouldPersistFeedSession` just returns its argument.

Checked and fine: Strict Mode order; real remounts get a fresh guard; For You/Following switching; real tag changes still load; refresh/append untouched; reload restores beat and index; no new security surface.

## Fix round 1 (executor)
- openBeat calls new `noteTagClearedByOpen(guard)` and clears `returnFeedRef` before `setFeedTag(null)`; tag effect no longer reloads or restores over the opened beat. Comment points at the test model.
- New case (both modes): saved 'trap' session + deep link 'older-60' → shows 'older-60', tag null, no load. Fails on round-0 helper. deep-link.test.ts 22/22; tsc passes.
- Dev browser tag scenario 3/3 (#rec-techno, #rec-house, #rec-lofi); original three scenarios re-passed 3/3 in dev. Production build not re-run this round (round 0 passed 3/3 per scenario).
