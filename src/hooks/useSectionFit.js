import { useEffect, useLayoutEffect } from 'react';
import { columnsOfNotes, fitSection } from '../utils/sectionFit.js';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const draw = (section, body, { columns, zoom }) => {
  body.style.columnCount = columns === 2 ? '2' : '';
  body.style.columnGap = columns === 2 ? '2.5rem' : '';
  body.style.zoom = zoom === 1 ? '' : String(zoom);
  section.dataset.columns = String(columns);
};

/**
 * Lays out every section of the sheet so it fits whole between the header and
 * the player. Written straight to the DOM before painting: nothing jumps and
 * the sheet does not render twice.
 */
export function useSectionFit({ enabled, scrollRef, sectionRefs, topOffset, notes, sections, layoutKey }) {
  const notesKey = sections.map((section) => columnsOfNotes(notes[section.sourceIndex])).join('');
  useIsoLayoutEffect(() => {
    const nodes = () => sectionRefs.current
      .slice(0, sections.length)
      .map((section, index) => ({ section, index, body: section?.querySelector('[data-section-body]') }))
      .filter((item) => item.section?.isConnected && item.body);
    const clear = () => nodes().forEach(({ section, body }) => {
      draw(section, body, { columns: 1, zoom: 1 });
      delete section.dataset.columns;
    });
    const scroller = scrollRef.current;
    if (!enabled || !scroller) { clear(); return undefined; }

    let size = '';
    const apply = () => {
      const player = document.querySelector('.ensayo-footer-shell');
      const box = scroller.getBoundingClientRect();
      const bottom = Math.min(box.bottom, player ? player.getBoundingClientRect().top : box.bottom);
      const available = bottom - box.top - topOffset - 8;
      size = `${box.width}x${box.height}`;
      nodes().forEach(({ section, index, body }) => {
        const measure = (columns, zoom) => {
          draw(section, body, { columns, zoom });
          return section.offsetHeight;
        };
        draw(section, body, fitSection(measure, available, Number(notesKey[index]) || 0));
      });
    };
    apply();

    let frame = 0;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      const box = scroller.getBoundingClientRect();
      if (size === `${box.width}x${box.height}`) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    });
    observer?.observe(scroller);
    let live = true;
    if (document.fonts?.status === 'loading') document.fonts.ready.then(() => { if (live) apply(); });
    return () => { live = false; cancelAnimationFrame(frame); observer?.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, topOffset, notesKey, sections, layoutKey]);
}
