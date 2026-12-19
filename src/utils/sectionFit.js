/**
 * Computers: the section that sounds is always seen whole. One column when it
 * fits; two columns, only in that section, when it does not; and if even that
 * is too tall, the smallest reduction of the text that makes it fit.
 */
export const MIN_SECTION_ZOOM = 0.6;
const ZOOM_STEP = 0.05;

/**
 * @param {(columns: 1 | 2, zoom: number) => number} measure height of the section drawn that way
 * @param {number} available height free between the header and the player
 * @param {0 | 1 | 2} drawnIn columns the section had when it was written on by hand (0 = no notes)
 */
export const fitSection = (measure, available, drawnIn = 0) => {
  if (!(available > 0) || drawnIn === 1) return { columns: 1, zoom: 1 };
  if (drawnIn !== 2 && measure(1, 1) <= available) return { columns: 1, zoom: 1 };
  for (let zoom = 1; zoom > MIN_SECTION_ZOOM - 0.001; zoom = Math.round((zoom - ZOOM_STEP) * 100) / 100) {
    if (measure(2, zoom) <= available) return { columns: 2, zoom };
  }
  return { columns: 2, zoom: MIN_SECTION_ZOOM };
};

/** Columns of a section when its hand notes were drawn; strokes sit on fractions of its box. */
export const columnsOfNotes = (strokes) => (
  !Array.isArray(strokes) || strokes.length === 0 ? 0 : strokes.some((stroke) => stroke?.k === 2) ? 2 : 1
);
