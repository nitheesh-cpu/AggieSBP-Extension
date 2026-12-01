/**
 * "Add alert" buttons inside College Scheduler's own section tables: one next to the
 * Seats Open count of every full section (sections, cart and generated schedule pages).
 * The site is a React SPA that re-renders its tables, so `syncInlineAlertButtons` runs
 * on a timer and only touches rows that need it (G-003, G-016).
 */
import { extractTermFromUrl, convertUrlTermToTermCode } from '../utils/page-detector';
import { buildSectionId, findSectionColumns, parseSectionRow } from '../utils/section-scanner';
import { getTrackedSections, trackSection } from '../services/tracking-service';
import { reportUsage } from '../utils/usage';

const BUTTON_CLASS = 'aggiesbp-inline-alert';
const STYLE_ID = 'aggiesbp-inline-alert-style';

/** Fired on window whenever a watch is added or removed, so every list stays current. */
export const WATCHED_CHANGED = 'aggiesbp:watched-changed';

export function notifyWatchedChanged(): void {
  window.dispatchEvent(new CustomEvent(WATCHED_CHANGED));
}

/** Cell text without our own button, so "0" doesn't read as "0Add alert". */
export function sectionCellText(cell: Element): string {
  return Array.from(cell.childNodes)
    .filter(node => !(node instanceof Element && node.classList.contains(BUTTON_CLASS)))
    .map(node => node.textContent || '')
    .join(' ');
}

const insidePanel = (el: Element) => !!el.closest('#professor-compare-panel');

// CRNs the user already watches this term. Loaded once per term (and again after a change),
// and only when a full section is on the page: signed out, the lookup logs a 401.
let watched: Set<string> | null = null;
let watchedTerm = '';
let watchedLoad: Promise<void> | null = null;
// Set when a watch changes; the old set stays in use until the reload answers, so a
// button never flips back to "Add alert" in between.
let watchedStale = false;

function loadWatched(termCode: string): void {
  if (watchedLoad || (watched && watchedTerm === termCode && !watchedStale)) return;
  watchedStale = false;
  watchedLoad = getTrackedSections()
    .then(tracked => {
      watched = new Set(tracked.filter(t => t.term_code === termCode).map(t => t.section_id.split('-')[1]));
      watchedTerm = termCode;
    })
    .catch(() => { watched = new Set(); watchedTerm = termCode; })
    .finally(() => {
      watchedLoad = null;
      syncInlineAlertButtons();
    });
}

window.addEventListener(WATCHED_CHANGED, () => {
  watchedStale = true;
});

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  // A small icon button beside the count, so the row keeps its height (a text button
  // under the count pushed the site's red "0" box against the top of the row).
  style.textContent = `
    .${BUTTON_CLASS} {
      display: inline-flex; align-items: center; justify-content: center; vertical-align: middle;
      width: 22px; height: 22px; margin: 0 0 0 4px; padding: 0; box-sizing: border-box;
      border: 1px solid #500000; border-radius: 4px; background: #fff; color: #500000; cursor: pointer;
    }
    .${BUTTON_CLASS} svg { width: 14px; height: 14px; display: block; }
    .${BUTTON_CLASS}:hover:not(:disabled) { background: #500000; color: #fff; }
    .${BUTTON_CLASS}[data-state="adding"] { opacity: 0.5; cursor: default; }
    .${BUTTON_CLASS}[data-state="watching"] { border-color: transparent; background: transparent; color: #3c763d; cursor: default; }
    .${BUTTON_CLASS} .${BUTTON_CLASS}-text {
      position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap;
    }
  `;
  document.head.appendChild(style);
}

// Lucide icons (ISC licence): bell-plus to add, a filled bell once watching.
const ICON_ADD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M15 8h6"/><path d="M18 5v6"/><path d="M20.002 14.464a9 9 0 0 0 .738.863A1 1 0 0 1 20 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 8.75-5.332"/></svg>';
const ICON_WATCHING = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.268 21a2 2 0 0 0 3.464 0"/><path fill="currentColor" d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/></svg>';

type ButtonState = 'add' | 'adding' | 'watching';

const LABELS: Record<ButtonState, { text: string; title: string }> = {
  add: { text: 'Add alert', title: 'Add a seat alert: get a notification when a seat opens' },
  adding: { text: 'Adding...', title: 'Adding the seat alert' },
  watching: { text: 'Watching', title: 'Watching: you get a notification when a seat opens' },
};

/** The visible part is an icon; the words stay in the button for screen readers and tooltips. */
function setState(button: HTMLButtonElement, state: ButtonState): void {
  if (button.dataset.state === state) return;
  button.dataset.state = state;
  button.disabled = state !== 'add';
  button.title = LABELS[state].title;
  // Static markup only; no page or API text goes in here (G-005).
  button.innerHTML = `${state === 'watching' ? ICON_WATCHING : ICON_ADD}<span class="${BUTTON_CLASS}-text">${LABELS[state].text}</span>`;
}

function makeButton(termCode: string, sectionId: string, crn: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = BUTTON_CLASS;
  button.dataset.crn = crn;
  setState(button, 'add');
  // Keep the click away from the row: College Scheduler selects or expands rows on click.
  const swallow = (event: Event) => event.stopPropagation();
  button.addEventListener('mousedown', swallow);
  button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    setState(button, 'adding');
    const ok = await trackSection(sectionId, termCode);
    if (ok) {
      watched?.add(crn);
      setState(button, 'watching');
      reportUsage('ext-seat-alert-add', { source: 'table' });
      notifyWatchedChanged();
    } else {
      setState(button, 'add');
      alert('Could not add the alert. Make sure you are signed in to AggieSB+ in this browser.');
    }
  });
  return button;
}

/** Adds, updates or removes the buttons to match the tables on the page. Cheap to call often. */
export function syncInlineAlertButtons(): void {
  const term = extractTermFromUrl();
  const termCode = term ? convertUrlTermToTermCode(term) : null;
  if (!termCode) return;

  Array.from(document.querySelectorAll('table')).forEach(table => {
    if (insidePanel(table)) return;
    const headerRow = table.tHead?.rows[0] ?? Array.from(table.rows).find(r => r.querySelector('th'));
    const columns = headerRow ? findSectionColumns(Array.from(headerRow.cells).map(sectionCellText)) : null;
    if (!columns || columns.seats === undefined) return;

    Array.from(table.rows).forEach(row => {
      if (row === headerRow || row.cells.length <= columns.seats!) return;
      const seatsCell = row.cells[columns.seats!];
      const existing = seatsCell.querySelector<HTMLButtonElement>(`.${BUTTON_CLASS}`);
      const found = parseSectionRow(Array.from(row.cells).map(sectionCellText), columns);

      if (!found || found.seatsOpen !== 0) {
        existing?.remove();
        return;
      }
      loadWatched(termCode);
      const isWatched = watchedTerm === termCode && !!watched?.has(found.crn);

      if (existing && existing.dataset.crn === found.crn) {
        // Leave a click in progress alone.
        if (existing.dataset.state !== 'adding') setState(existing, isWatched ? 'watching' : 'add');
        return;
      }
      existing?.remove();
      ensureStyle();
      const sectionId = buildSectionId(termCode, found.crn, found.subject, found.course, found.section);
      const button = makeButton(termCode, sectionId, found.crn);
      if (isWatched) setState(button, 'watching');
      // Keep the icon beside the count in the narrow column instead of wrapping under it.
      seatsCell.style.whiteSpace = 'nowrap';
      seatsCell.appendChild(button);
    });
  });
}
