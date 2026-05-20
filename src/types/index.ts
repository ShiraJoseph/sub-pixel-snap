/** Snap increment in CSS pixels. Snapping is disabled by toggling the
 *  Live snap switch off; the step itself is always a real value. */
export type SnapStep = '0.5' | '0.25' | '0.125';

/** Shape of the JSON blob persisted in `figma.clientStorage`. */
export interface PersistedSettings {
  step: SnapStep;
  live: boolean;
  grid: boolean;
}
