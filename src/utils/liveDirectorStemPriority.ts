// Orden de importancia de las pistas del Live Director.
// Movido tal cual desde LiveDirectorView.tsx (sin cambios de comportamiento).

// Priority buckets for auto-disabling extras when a session has more
// enabled stems than the platform can run. Lower number = more important
// (kept in the mix). Names are matched case-insensitively; anything not
// matched falls into the generic bucket and loses ties to recognized
// roles. The list mirrors the roles that are essential for live worship:
// click → guide → rhythm section → voices → harmonic → colour.
export const STEM_PRIORITY_RULES: Array<{ rank: number; pattern: RegExp }> = [
  { rank: 0, pattern: /\b(click|clic|clcik|tempo|metro|metronom[oe]?)\b/i },
  { rank: 1, pattern: /\b(gu[ií]a|guide|cue|count[- ]?in|count)\b/i },
  { rank: 2, pattern: /\b(bater[ií]a|drum|kick|snare|toms?|overhead|cymbal|hi-?hat|hat|percu)/i },
  { rank: 3, pattern: /\b(bajo|bass)\b/i },
  { rank: 4, pattern: /\b(voz|lead|vocal|voice|singer)\b/i },
  { rank: 5, pattern: /\b(coros?|backing|bv|harmon[ií]a|harmony)\b/i },
  { rank: 6, pattern: /\b(piano|keys?|rhodes|organ[oa]?|synth|wurl)\b/i },
  { rank: 7, pattern: /\b(guit(arra)?|gtr|ac[uú]stica|el[eé]ctrica)\b/i },
  { rank: 8, pattern: /\b(pad|strings?|cuerda|orchestr|viol)/i },
  { rank: 9, pattern: /\b(fx|sfx|efecto|effect)/i },
];

export function stemPriorityRank(track: { name?: string; label?: string; id?: string }): number {
  const haystack = `${track.label ?? ''} ${track.name ?? ''} ${track.id ?? ''}`.toLowerCase();
  for (const rule of STEM_PRIORITY_RULES) {
    if (rule.pattern.test(haystack)) return rule.rank;
  }
  return 10;
}

export function isCongregationCueTrack(track: { name?: string; label?: string; id?: string }): boolean {
  return stemPriorityRank(track) <= 1;
}

export function mixerRoleRank(track: { name?: string; label?: string; id?: string }): number {
  const priority = stemPriorityRank(track);
  if (priority === 0) return 0;
  if (priority === 1) return 1;
  return 2;
}
