export type CoasterShape =
  | 'circle'
  | 'rounded-square'
  | 'hexagon'
  | 'octagon'
  | 'squircle'
  | 'scalloped';

export type ExtrusionMode = 'raised' | 'recessed' | 'flush';

interface RimConfig {
  enabled: boolean;
  width: number; // mm
  height: number; // mm
  color: string;
  useBaseColor: boolean;
}

interface CorkRecessConfig {
  enabled: boolean;
  depth: number; // mm
  margin: number; // mm from edge
}

export interface BaseConfig {
  shape: CoasterShape;
  diameter: number; // mm (width/height)
  thickness: number; // mm
  cornerRadius: number; // mm (for rounded-square)
  bevelSize: number; // mm (edge chamfer)
  color: string;
  rim: RimConfig;
  corkRecess: CorkRecessConfig;
}

interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  mode: ExtrusionMode;
  depth: number; // mm
  x: number; // mm from center
  y: number; // mm from center
  rotation: number; // degrees
  color: string;
}

export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  fontId: string;
  fontSize: number; // mm
  letterSpacing: number; // mm
  lineHeight: number; // multiplier
  curveRadius: number; // 0 = straight, >0 = top/clockwise ring, <0 = bottom arc
  borderOffset?: number; // mm inset from coaster border (or inner rim edge) to outer edge of ring text
  autoFitArc?: boolean; // automatically size text to fit arcSpanDeg along the ring
  arcSpanDeg?: number; // target angular span in degrees (45..360); always clamped <= 360°
  chemicalMode?: boolean; // parse chemical formulas, subscripts, superscripts, and reaction arrows
}

export interface SvgLayer extends LayerBase {
  type: 'svg';
  svgContent: string;
  sourceName: string;
  size: number; // mm target max dimension (kept in sync with widthMm/heightMm)
  widthMm?: number; // exact target width in mm
  heightMm?: number; // exact target height in mm
  lockAspect?: boolean; // default true
  flipX: boolean;
  flipY: boolean;
}

export type DesignLayer = TextLayer | SvgLayer;

export interface CoasterConfig {
  projectName: string;
  base: BaseConfig;
  layers: DesignLayer[];
}

export interface CustomFontEntry {
  id: string;
  name: string;
}

export interface MeshPart {
  id: string;
  name: string;
  color: string;
  positions: Float32Array;
  indices: Uint32Array;
}

export interface BuildStats {
  partCount: number;
  triangleCount: number;
  volumeCm3: number;
  estimatedGramsPla: number;
  boundingBoxMm: [number, number, number];
  isManifold: boolean;
  buildTimeMs: number;
  warnings: string[];
}

export interface CoasterBuildResult {
  parts: MeshPart[];
  stats: BuildStats;
}
