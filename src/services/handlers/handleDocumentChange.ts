import type { Grid } from '../grid/Grid';
import { detectAndEjectStrays, integerSnapFrame, wasManagedFrameDeleted } from '../grid/gridGuards';
import type { SnapToSubPixel } from '../snapToSubPixel/SnapToSubPixel';
import { pushState } from '../messaging';
import type { Settings } from '../Settings';
import { isSceneNode } from '../../utils/typeGuards';

interface HandlerDeps {
  grid: Grid;
  snapToSubPixel: SnapToSubPixel;
  settings: Settings;
}

/**
 * Top-level documentchange dispatcher. The only re-entry guard is
 * `grid.isPopulating`; it's held across awaits and prevents the line
 * creates / frame creates that populate fires from being fed back
 * into ejectStrays or SnapToSubPixel's snap pipeline.
 *
 * Echoes of SnapToSubPixel's own writes (snapPerAxis writes, vector network
 * writes) flow into `snapToSubPixel.enqueue` and drain after the in-flight
 * processBatch finishes. The per-axis echo-detection and the vector
 * most-moved-vertex diff are both robust against echo events: they
 * read the just-written value, see no delta, and produce a no-op snap.
 *
 * The frame-snap echo is robust for the same reason; rounded-to-
 * integer reads as a no-op on the echo.
 */
export const handleDocumentChange = async (
  event: DocumentChangeEvent,
  deps: HandlerDeps,
): Promise<void> => {
  const { grid, snapToSubPixel, settings } = deps;

  if (grid.isPopulating) return;

  for (const change of event.documentChanges) {
    if (change.type === 'DELETE') {
      snapToSubPixel.pruneNode(change.node.id);
    }
  }

  detectAndEjectStrays(grid, event, snapToSubPixel.onNodeEjected);

  if (settings.grid && wasManagedFrameDeleted(grid, event)) {
    settings.grid = false;
    await settings.save();
    pushState(settings);
  }

  await integerSnapFrame(grid, event, settings);

  for (const change of event.documentChanges) {
    if (change.type !== 'CREATE') continue;

    const node = change.node;

    if (node.removed || !isSceneNode(node)) continue;

    snapToSubPixel.onCreate(node);
  }

  if (!settings.live) return;

  await snapToSubPixel.enqueue(event);
};
