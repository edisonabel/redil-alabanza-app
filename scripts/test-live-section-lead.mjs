// LIVE: the musicians' screens (Recibir LIVE and the Monitor) switch to the next lyric
// section a little before the director gets there, counting down on their own clock.
import assert from 'node:assert/strict';
import {
  LIVE_SECTION_LEAD_SEC,
  liveAnnouncedSectionIndex,
  liveSectionSwitchDelayMs,
  nextAnnouncedSection,
} from '../src/utils/liveSectionLead.js';

// Director: REAPER halves of the same lyric section are skipped; the countdown is to the
// first section whose lyric index changes, in played order.
const sheetAt = (time) => (time < 30 ? 0 : time < 60 ? 1 : 2); // Verso | Coro | Puente
assert.deepEqual(
  nextAnnouncedSection([{ startTime: 15, inSec: 3 }, { startTime: 30, inSec: 18 }], 0, sheetAt),
  { sectionIndex: 1, inSec: 18 },
  'Verso 2 (half of Verso 1) does not count; the chorus does',
);
// Arrangement jump: after the bridge the song goes back to the chorus.
assert.deepEqual(
  nextAnnouncedSection([{ startTime: 30, inSec: 2.5 }], 2, sheetAt),
  { sectionIndex: 1, inSec: 2.5 },
);
assert.equal(nextAnnouncedSection([{ startTime: 15, inSec: 3 }], 0, sheetAt), null, 'nothing changes ahead');
assert.equal(nextAnnouncedSection([{ startTime: 30, inSec: 45 }], 0, sheetAt), null, 'too far to trust');
assert.equal(nextAnnouncedSection([], -1, sheetAt), null);

// Receiver: the next section lights up LIVE_SECTION_LEAD_SEC before it plays.
const payload = { songId: 's', sectionIndex: 0, sheetAligned: true, isPlaying: true, nextSectionIndex: 1, nextSectionInSec: 2, receivedAt: 1000 };
assert.equal(liveSectionSwitchDelayMs(payload, 1000), (2 - LIVE_SECTION_LEAD_SEC) * 1000);
assert.equal(liveSectionSwitchDelayMs(payload, 2000), (1 - LIVE_SECTION_LEAD_SEC) * 1000, 'counts the time since the message arrived');
assert.equal(liveAnnouncedSectionIndex(payload, 1000), 0);
assert.equal(liveAnnouncedSectionIndex(payload, 1000 + (2 - LIVE_SECTION_LEAD_SEC) * 1000 - 1), 0, 'not before the lead');
assert.equal(liveAnnouncedSectionIndex(payload, 1000 + (2 - LIVE_SECTION_LEAD_SEC) * 1000), 1, 'switches at the lead');
assert.ok(LIVE_SECTION_LEAD_SEC > 0.2 && LIVE_SECTION_LEAD_SEC <= 0.5, 'a little early, not exaggerated');
// A message that arrives already inside the lead window switches at once.
assert.equal(liveSectionSwitchDelayMs({ ...payload, nextSectionInSec: 0.2 }, 1000), 0);
// Paused, unaligned or old-format messages never switch on their own.
assert.equal(liveSectionSwitchDelayMs({ ...payload, isPlaying: false }, 5000), null);
assert.equal(liveAnnouncedSectionIndex({ ...payload, isPlaying: false }, 9000), 0);
assert.equal(liveAnnouncedSectionIndex({ ...payload, sheetAligned: false }, 9000), 0);
assert.equal(liveAnnouncedSectionIndex({ songId: 's', sectionIndex: 3, receivedAt: 1 }, 9000), 3, 'director without countdown');
assert.equal(liveAnnouncedSectionIndex({ songId: '', sectionIndex: -1 }), -1);

// No back-and-forth: once the next section is on screen, a message sent a moment
// earlier (old section, next one 0.1 s away) keeps it there.
const late = { ...payload, nextSectionInSec: 0.5, receivedAt: 5000 }; // due in 100 ms
assert.equal(liveAnnouncedSectionIndex(late, 5000, LIVE_SECTION_LEAD_SEC, 0), 0, 'not shown yet: waits');
assert.equal(liveAnnouncedSectionIndex(late, 5000, LIVE_SECTION_LEAD_SEC, 1), 1, 'already shown: stays, no jump back');
// A real seek back (next section far away) still goes back.
assert.equal(liveAnnouncedSectionIndex({ ...payload, nextSectionInSec: 8, receivedAt: 5000 }, 5000, LIVE_SECTION_LEAD_SEC, 1), 0);

console.log('live section lead: receivers switch a little before the next lyric section: ok');
