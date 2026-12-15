// LIVE: the director's message reaches the musicians a little late (Supabase Realtime
// plus the time between heartbeats). So the director also says which lyric section
// comes next and in how many seconds; each receiver counts those seconds on its own
// clock and switches a little before the change, never waiting for the next message.
// Counting seconds (not song time) stays right through arrangement jumps and does not
// depend on the two devices having the same clock.

/** How early the receivers switch to the next section, in seconds. */
export const LIVE_SECTION_LEAD_SEC = 0.4;
// Beyond this the countdown is not trusted: a fresher heartbeat always arrives first.
const MAX_COUNTDOWN_SEC = 30;

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * Director side: the next lyric section that will play and the seconds until it starts.
 * `upcoming` lists the next played sections in order ({ startTime, inSec }, startTime on
 * the markers' timeline); REAPER halves of the same lyric section are skipped.
 */
export const nextAnnouncedSection = (upcoming, currentSheetIndex, sheetIndexAt) => {
  if (!Array.isArray(upcoming) || !Number.isInteger(currentSheetIndex) || currentSheetIndex < 0) return null;
  for (const entry of upcoming) {
    const inSec = Number(entry?.inSec);
    const startTime = Number(entry?.startTime);
    if (!Number.isFinite(inSec) || !Number.isFinite(startTime) || inSec < 0) continue;
    if (inSec > MAX_COUNTDOWN_SEC) return null;
    const sheetIndex = sheetIndexAt(startTime + 0.01);
    if (Number.isInteger(sheetIndex) && sheetIndex >= 0 && sheetIndex !== currentSheetIndex) {
      return { sectionIndex: sheetIndex, inSec };
    }
  }
  return null;
};

const hasCountdown = (payload) => Boolean(
  payload
  && payload.isPlaying === true
  && payload.sheetAligned === true
  && Number.isInteger(payload.nextSectionIndex)
  && payload.nextSectionIndex >= 0
  && Number.isFinite(Number(payload.nextSectionInSec))
  && Number(payload.nextSectionInSec) <= MAX_COUNTDOWN_SEC
  && Number.isFinite(Number(payload.receivedAt)),
);

/**
 * Receiver side: milliseconds from now until the next section should light up
 * (0 when it already should), or null when the message carries no countdown.
 */
export const liveSectionSwitchDelayMs = (payload, now = nowMs(), leadSec = LIVE_SECTION_LEAD_SEC) => {
  if (!hasCountdown(payload)) return null;
  const elapsedMs = Math.max(0, now - Number(payload.receivedAt));
  return Math.max(0, (Number(payload.nextSectionInSec) - leadSec) * 1000 - elapsedMs);
};

// Once a receiver moved ahead, a message sent a moment earlier (still naming the old
// section, the next one a fraction of a second away) must not pull it back: that is
// a visible back-and-forth jump. Network jitter is well under this margin.
const HOLD_AHEAD_SEC = 0.6;

/**
 * Receiver side: the lyric section to show right now for the last message received.
 * `shownIndex` is the section on screen; when it already is the announced next one,
 * it stays while that change is due (no going back to the old section).
 */
export const liveAnnouncedSectionIndex = (payload, now = nowMs(), leadSec = LIVE_SECTION_LEAD_SEC, shownIndex = -1) => {
  if (!payload || !Number.isInteger(payload.sectionIndex)) return -1;
  const delay = liveSectionSwitchDelayMs(payload, now, leadSec);
  if (delay === null) return payload.sectionIndex;
  if (delay === 0) return payload.nextSectionIndex;
  const holdAhead = shownIndex === payload.nextSectionIndex && delay <= HOLD_AHEAD_SEC * 1000;
  return holdAhead ? payload.nextSectionIndex : payload.sectionIndex;
};
