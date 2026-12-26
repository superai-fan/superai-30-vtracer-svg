export type ColorMode = 'color' | 'binary';
export type CurveMode = 'spline' | 'polygon' | 'pixel';
export type ViewMode = 'curtain' | 'split' | 'vector';
export type CanvasBackdrop = 'white' | 'grid' | 'soft';

export interface VectorizeOptions {
  colorMode: ColorMode;
  curveMode: CurveMode;
  colorCount: number; // 2..24
  binaryThreshold: number; // 0..255
  filterSpeckle: number; // 0..64
  cornerThreshold: number; // 15..165 degrees
  smoothness: number; // 0..100
  ignoreWhiteBackground: boolean;
}

export interface VectorPreset {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  options: VectorizeOptions;
}

export interface RawImageInput {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface VectorPathItem {
  id: string;
  d: string;
  fill: string;
  originalFill: string;
  area: number;
  nodeCount: number;
}

export interface PaletteColor {
  hex: string;
  displayHex: string;
  pixelCount: number;
  ratio: number;
}

export interface VectorizeResult {
  svg: string;
  width: number;
  height: number;
  paths: VectorPathItem[];
  palette: PaletteColor[];
  pathCount: number;
  nodeCount: number;
  svgBytes: number;
  durationMs: number;
}

export interface LoadedRasterImage {
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  sourceBytes: number;
  raster: RawImageInput;
}

export type BatchItemStatus = 'pending' | 'processing' | 'done' | 'error';

export interface BatchQueueItem {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  sourceBytes: number;
  raster: RawImageInput;
  status: BatchItemStatus;
  result?: VectorizeResult;
  error?: string;
}

export interface StudioSettings {
  bridgeUrl: string;
  aiServiceUrl: string;
  apiKey: string;
  accessToken: string;
  useLocalBridge: boolean;
}

export const DEFAULT_SETTINGS: StudioSettings = {
  bridgeUrl: '',
  aiServiceUrl: '',
  apiKey: '',
  accessToken: '',
  useLocalBridge: false,
};
