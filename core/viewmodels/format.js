// Number and date formatting used by every view model, so all screens show values the same way.

export const DASH = '–';

/** 64.4 -> "64%", null -> "–" */
export const percentText = (v) => (v == null ? DASH : `${Math.round(v)}%`);

/** 75 -> "1:15" */
export function durationText(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** ISO date -> "Oct 18" in the device's language */
export const shortDateText = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** "1 week" / "3 weeks" */
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
