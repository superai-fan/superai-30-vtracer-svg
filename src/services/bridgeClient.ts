import { VectorizeOptions, VectorPreset } from '../types/vector';

export interface BridgeHealthResponse {
  status: string;
  service: string;
  engine: string;
  presets_count: number;
  jobs_count: number;
}

export interface BridgeVectorizeResponse {
  svg: string;
  width: number;
  height: number;
  path_count: number;
  node_count: number;
  svg_bytes: number;
  palette: Array<{ hex: string; pixel_count: number; ratio: number }>;
  duration_ms: number;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

export async function checkBridgeHealth(baseUrl: string): Promise<BridgeHealthResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/health`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`服务响应异常 (${resp.status})`);
  }
  return resp.json();
}

export async function vectorizeViaBridge(
  baseUrl: string,
  inputName: string,
  imageDataUrl: string,
  options: VectorizeOptions
): Promise<BridgeVectorizeResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/vectorize`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input_name: inputName,
      image_base64: imageDataUrl,
      color_mode: options.colorMode,
      curve_mode: options.curveMode,
      color_count: options.colorCount,
      binary_threshold: options.binaryThreshold,
      filter_speckle: options.filterSpeckle,
      corner_threshold: options.cornerThreshold,
      smoothness: options.smoothness,
      ignore_white_background: options.ignoreWhiteBackground,
    }),
  });
  if (!resp.ok) {
    throw new Error(`矢量化服务处理失败 (${resp.status})`);
  }
  return resp.json();
}

export async function fetchBridgePresets(baseUrl: string): Promise<VectorPreset[]> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/presets`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`无法读取预设列表 (${resp.status})`);
  }
  const data = await resp.json();
  return Array.isArray(data.presets) ? data.presets : [];
}
