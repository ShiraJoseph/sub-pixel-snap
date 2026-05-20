import type { EventHandler } from '@create-figma-plugin/utilities';

import type { PersistedSettings, SnapStep } from '.';

/** UI → Sandbox: UI iframe is mounted and ready; sandbox should reply
 *  with a STATE event so the controls reflect the persisted Settings. */
export interface LoadHandler extends EventHandler {
  name: 'LOAD';
  handler: () => void;
}

/** UI → Sandbox: change the snap step. */
export interface SetStepHandler extends EventHandler {
  name: 'SET_STEP';
  handler: (step: SnapStep) => void;
}

/** UI → Sandbox: turn live snap on/off. */
export interface SetLiveHandler extends EventHandler {
  name: 'SET_LIVE';
  handler: (live: boolean) => void;
}

/** UI → Sandbox: turn the grid stencil on/off. */
export interface SetGridHandler extends EventHandler {
  name: 'SET_GRID';
  handler: (grid: boolean) => void;
}

/** UI → Sandbox: drop a fresh grid stencil over the current viewport. */
export interface RecenterGridHandler extends EventHandler {
  name: 'RECENTER_GRID';
  handler: () => void;
}

/** UI → Sandbox: help panel toggled; sandbox resizes the iframe. */
export interface SetHelpHandler extends EventHandler {
  name: 'SET_HELP';
  handler: (help: boolean) => void;
}

/** Sandbox → UI: push the current Settings snapshot so the controls
 *  stay in sync with the persisted state. */
export interface StateHandler extends EventHandler {
  name: 'STATE';
  handler: (settings: PersistedSettings) => void;
}

/** Sandbox → UI: forward a debug message. The UI may ignore it. */
export interface DebugHandler extends EventHandler {
  name: 'DEBUG';
  handler: (message: string, ticks: number) => void;
}
