import { COLOR_RED } from '../../constants/grid';

const COLOR_SUBPIXEL = { r: 0.55, g: 0.58, b: 0.66 } satisfies RGB;
const OPACITY_INTEGER = 0.72;
const OPACITY_SUBPIXEL = 0.32;

/**
 * Tolerance for treating a position as exactly an integer. Positions
 * within this distance of a whole number get the "integer marker"
 * red treatment; everything else gets the subpixel gray.
 */
const INTEGER_POSITION_EPSILON = 1e-9;

export interface LineDescriptor {
  axis: 'X' | 'Y';
  position: number;
  spanStart: number;
  spanLength: number;
  color: RGB;
  opacity: number;
  strokeWeight: number;
}

/**
 * Build the line descriptors for one axis of the grid. Integer-aligned
 * positions get the red marker treatment; sub-pixel positions get the
 * muted gray.
 */
export const buildLineDescriptors = (args: {
  axis: 'X' | 'Y';
  min: number;
  max: number;
  gridSpacing: number;
  frameOrigin: number;
  spanLength: number;
  lineStroke: number;
}): LineDescriptor[] => {
  const descriptors: LineDescriptor[] = [];

  for (let position = args.min; position <= args.max + args.gridSpacing / 2; position += args.gridSpacing) {
    const rounded = Math.round(position / args.gridSpacing) * args.gridSpacing;
    const isInteger = Math.abs(rounded % 1) < INTEGER_POSITION_EPSILON;
    descriptors.push({
      axis: args.axis,
      position: rounded - args.frameOrigin,
      spanStart: 0,
      spanLength: args.spanLength,
      color: isInteger ? COLOR_RED : COLOR_SUBPIXEL,
      opacity: isInteger ? OPACITY_INTEGER : OPACITY_SUBPIXEL,
      strokeWeight: args.lineStroke,
    });
  }

  return descriptors;
};

/** Create a single locked grid-line vector from a descriptor. */
export const createLineVector = async (descriptor: LineDescriptor): Promise<VectorNode> => {
  const vector = figma.createVector();
  vector.strokes = [{ type: 'SOLID', color: descriptor.color, opacity: descriptor.opacity }];
  vector.strokeWeight = descriptor.strokeWeight;
  vector.fills = [];
  const start = descriptor.axis === 'X'
    ? { x: descriptor.position, y: descriptor.spanStart }
    : { x: descriptor.spanStart, y: descriptor.position };
  const end = descriptor.axis === 'X'
    ? { x: descriptor.position, y: descriptor.spanStart + descriptor.spanLength }
    : { x: descriptor.spanStart + descriptor.spanLength, y: descriptor.position };

  await vector.setVectorNetworkAsync({
    vertices: [
      { x: start.x, y: start.y },
      { x: end.x, y: end.y },
    ],
    segments: [{ start: 0, end: 1 }],
    regions: [],
  });
  vector.locked = true;

  return vector;
};
