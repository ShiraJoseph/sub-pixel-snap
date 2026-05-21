/**
 * Width of the plugin UI iframe. Fixed so the controls row stays
 * visually stable as the help panel toggles.
 */
export const UI_WIDTH = 244;

/**
 * Height of the iframe with the help panel collapsed (controls row
 * only). CFP's IconButton / IconToggleButton / SegmentedControl all
 * render at 24px tall; the controls row adds 6px top/bottom padding
 * for 36px total.
 */
export const UI_HEIGHT_COLLAPSED = 36;

/**
 * Height of the iframe with the help panel expanded. Sized to fit the
 * icon list + the two disclaimer paragraphs without internal scroll.
 */
export const UI_HEIGHT_HELP = 280;
