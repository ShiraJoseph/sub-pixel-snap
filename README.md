<img src="src/assets/logo.svg" width="80" alt="Sub-Pixel Snap logo" />

# Sub-Pixel Snap

A Figma plugin that snaps vector nodes, shapes, and layers to fractional pixel grids (0.5px, 0.25px, or 0.125px) so you stop ending up with soft edges when you work in fractional coordinates.

Published plugin: https://www.figma.com/community/plugin/1639093161374379946/sub-pixel-snap

## Why

Figma rounds dragged nodes to whole pixels when "Snap to Pixel Grid" is on, and gives no way to snap to fractional steps. If you draw icons or UI at 1.5x / 2x / 3x and care about pixel grid alignment at the source scale, every drag puts your edges off the half-pixel grid. Sub-Pixel Snap snaps live as you drag, on the step you pick.

## Features

- **Snap as you drag.** Vector anchors, shape edges, and node positions re-snap to your chosen step on every mouse event during the drag.
- **Three steps.** 0.5px, 0.25px, 0.125px. Pick the granularity that matches your scale.
- **Grid overlay.** Optional visual overlay at the current step so you can see where the lines are.
- **Recenter grid.** Drop a fresh grid over your current viewport without scrolling back.
- **Settings persist per file.**
- **Localized.** All UI strings live in `src/i18n/messages/en.json`; additional locales drop in with the same keyset.

### Supported shapes

Rectangles, ellipses, frames (Figma clamps frame geometry to integer pixels regardless of plugin, see Caveats), lines (endpoints snap to grid, length and rotation back-solved), and vectors (per-anchor snap on pen-tool creation and post-creation edits).

## Install

This plugin is not yet on the Figma Community. To run it locally:

1. Clone this repo.
2. `npm install`
3. `npm run build`
4. In the Figma desktop app, run `Import plugin from manifest…` from the Quick Actions menu and select the `manifest.json` file generated in the project root.

The plugin will then appear under **Plugins → Development → Sub-Pixel Snap**.

## Usage

1. Open the plugin.
2. Toggle **Snap to sub-pixel** on.
3. Pick your step (0.5 / 0.25 / 0.125).
4. Drag a layer.

If the layer still snaps to whole pixels, turn off Figma's **Snap to Pixel Grid** in Preferences. It overrides this plugin.

## Caveats

- **Figma's drag-tracker can briefly fight a snap mid-drag.** True snap-on-drag would require changes to Figma itself. Positions land on the grid when you release, but at extreme zoom (~25,000%+) you may see a brief flash during the drag.
- **Frames clamp to integer pixels.** Figma forces frame geometry to whole-pixel values during creation drag regardless of plugin or "Snap to Pixel Grid" setting. Sub-pixel steps on frames get clamped to integer. Not a plugin bug.
- **Grid overlay is visible to collaborators.** While the grid is on, others viewing the file see it too. Turn it off before exports, presentations, or screen shares.
- **Pen-tool first click** has a Figma quirk where the click position is not under direct plugin control. Subsequent vertices snap normally.

## Development

This plugin is built with [Create Figma Plugin](https://yuanqing.github.io/create-figma-plugin/).

### Prerequisites

- [Node.js](https://nodejs.org) v22
- [Figma desktop app](https://figma.com/downloads/)

### Build

```
npm run build       # one-time build
npm run watch       # rebuild on change
```

### Test

```
npm test
```

The test suite covers the snap engines (DragSnapper, CreationDragSnapper, VectorAnchorSnapper, SnapToSubPixel), grid orchestration (Grid, gridGuards, gridGeometry, gridLines), settings persistence, transform math, and the snap math primitives. Test files live next to the source they exercise; shared Figma node fixtures live in `src/utils/figmaFixture.ts`.

### Project layout

Each source file has a sibling `.test.ts` (or `.test.tsx`) when it has logic worth exercising.

```
src/
  main.ts                       Figma plugin entry (registers handlers, drives SnapToSubPixel loop)
  ui.tsx                        UI entry (calls render(App))
  app/
    App.tsx                     Top-level component
    App.model.ts                App state + plugin-message subscriptions
    App.css
  services/                     stateful providers
    Settings.ts                   persisted settings
    messaging.ts                  UI ↔ plugin event channel
    initialize.ts                 boot orchestration
    grid/                         grid stencil + stray-node ejection
    handlers/                     Figma document-change handler
    snapToSubPixel/                     snap engine (DragSnapper, CreationDragSnapper, VectorAnchorSnapper, SnapToSubPixel, snapMath)
  components/
    controls/
      Controls.tsx
      Controls.model.tsx
      Controls.css
    helpPanel/
      HelpPanel.tsx
      HelpPanel.model.tsx
      HelpPanel.css
    icons/                      custom two-tone icon set (one folder per icon)
  constants/                    exported values (snap thresholds, grid limits, UI sizes)
  utils/                        pure utility functions and shared test fixtures
  types/                        shared types (PersistedSettings, SnapStep, event signatures)
  i18n/                         locale messages + translate() lookup
    messages/en.json
    translate.ts
  assets/                       static assets
    logo.svg
```

## Copyright

© 2026 Shira Joseph. All rights reserved. No license is granted to use, copy, modify, or redistribute the code.
