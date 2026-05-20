import { emit } from '@create-figma-plugin/utilities';

import type { DebugHandler, StateHandler } from '../types/events';
import type { Settings } from './Settings';

/** Flip to `true` to surface per-event diagnostic logs (selectionchange,
 *  documentchange property changes, per-snap node math) to the plugin
 *  developer console. Default off — these fire many times per drag and
 *  the console gets unreadable. The `pushDebug` channel stays on
 *  regardless; it routes through the UI message channel. */
export const DEBUG_LOGS = false;

let debugTickCount = 0;

/** Send the current Settings snapshot to the UI iframe so the controls
 *  row reflects the latest persisted state. */
export const pushState = (settings: Settings): void => {
  emit<StateHandler>('STATE', {
    step: settings.step,
    live: settings.live,
    grid: settings.grid,
  });
};

/** Send a debug message to the UI iframe. The UI may ignore it; the
 *  point is to expose internal state without going through
 *  `console.log` (which only surfaces in the plugin dev console). */
export const pushDebug = (message: string): void => {
  emit<DebugHandler>('DEBUG', message, debugTickCount);
  debugTickCount += 1;
};

/** Dump everything on a node that's safe and useful to log. Only
 *  called from DEBUG_LOGS-gated paths, so spreading a full
 *  vectorNetwork here is fine. */
export const snapshotNode = (node: BaseNode | RemovedNode): Record<string, unknown> => {
  const snapshot: Record<string, unknown> = {
    id: node.id,
    type: node.type,
    name: 'name' in node ? node.name : undefined,
    removed: 'removed' in node ? node.removed : undefined,
  };

  if ('parent' in node) {
    snapshot.parentId = node.parent?.id;
  }

  if ('x' in node) {
    snapshot.x = node.x;
  }

  if ('y' in node) {
    snapshot.y = node.y;
  }

  if ('width' in node) {
    snapshot.width = node.width;
  }

  if ('height' in node) {
    snapshot.height = node.height;
  }

  if ('rotation' in node) {
    snapshot.rotation = node.rotation;
  }

  if (node.type === 'VECTOR' && !node.removed) {
    const network = (node as VectorNode).vectorNetwork;
    snapshot.vectorNetwork = {
      vertexCount: network.vertices.length,
      segmentCount: network.segments.length,
      vertices: network.vertices,
      segments: network.segments,
    };
  }

  return snapshot;
};
