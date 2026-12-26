import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Code2,
  Copy,
  Check,
  RotateCcw,
  Upload,
  Sparkles,
  Grid,
  Columns2,
  SlidersHorizontal,
  Eye,
} from 'lucide-react';
import {
  CanvasBackdrop,
  LoadedRasterImage,
  VectorizeResult,
  ViewMode,
} from '../types/vector';
import { SampleKind } from '../engine/samples';

interface CanvasStageProps {
  currentImage: LoadedRasterImage | null;
  result: VectorizeResult | null;
  editedSvg: string | null;
  onEditSvg: (nextSvg: string | null) => void;
  onUploadFile: (file: File) => void;
  onLoadSample: (kind?: SampleKind) => void;
  colorOverrides: Record<string, string>;
  onChangeColorOverride: (originalHex: string, newHex: string) => void;
  onResetColorOverrides: () => void;
  isProcessing: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  currentImage,
  result,
  editedSvg,
  onEditSvg,
  onUploadFile,
  onLoadSample,
  colorOverrides,
  onChangeColorOverride,
  onResetColorOverrides,
  isProcessing,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('curtain');
  const [wireframe, setWireframe] = useState(false);
  const [backdrop, setBackdrop] = useState<CanvasBackdrop>('grid');
  const [zoom, setZoom] = useState(100);
  const [curtainPos, setCurtainPos] = useState(50);
  const [showCode, setShowCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const curtainBoxRef = useRef<HTMLDivElement>(null);
  const isDraggingCurtain = useRef(false);

  const activeSvgMarkup = editedSvg ?? result?.svg ?? '';
  const activeSvgBytes = useMemo(
    () => (activeSvgMarkup ? new TextEncoder().encode(activeSvgMarkup).length : 0),
    [activeSvgMarkup]
  );

  // Safe sandboxed preview URL when user edits raw SVG markup directly
  const editedSvgObjectUrl = useMemo(() => {
    if (editedSvg === null || typeof URL === 'undefined' || !URL.createObjectURL) {
      return null;
    }
    const blob = new Blob([editedSvg], { type: 'image/svg+xml;charset=utf-8' });
    return URL.createObjectURL(blob);
  }, [editedSvg]);

  useEffect(() => {
    return () => {
      if (editedSvgObjectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        URL.revokeObjectURL(editedSvgObjectUrl);
      }
    };
  }, [editedSvgObjectUrl]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      onUploadFile(file);
    }
  };

  const handleCurtainPointerMove = (clientX: number) => {
    const box = curtainBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setCurtainPos(Math.max(2, Math.min(98, Math.round(pct))));
  };

  const handleCopyCode = async () => {
    if (!activeSvgMarkup) return;
    try {
      await navigator.clipboard.writeText(activeSvgMarkup);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted headless environments
    }
  };

  const backdropClass =
    backdrop === 'white'
      ? 'bg-white'
      : backdrop === 'soft'
      ? 'bg-[#F8FAFC]'
      : 'checkerboard-bg';

  const renderVectorElement = (sizePx: number) => {
    if (!result) return null;
    if (editedSvg !== null && editedSvgObjectUrl) {
      return (
        <img
          src={editedSvgObjectUrl}
          alt="已编辑矢量预览"
          style={{ width: sizePx, height: sizePx }}
          className="object-contain select-none pointer-events-none"
        />
      );
    }
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox={`0 0 ${result.width} ${result.height}`}
        width={sizePx}
        height={sizePx}
        className="select-none pointer-events-none"
        role="img"
        aria-label="生成矢量图"
      >
        {result.paths.map((p) => (
          <path
            key={p.id}
            d={p.d}
            fill={wireframe ? 'none' : p.fill}
            stroke={wireframe ? '#0F172A' : 'none'}
            strokeWidth={wireframe ? 0.9 : 0}
            fillRule="evenodd"
          />
        ))}
      </svg>
    );
  };

  const baseSize = 360;
  const scaledSize = Math.round((baseSize * zoom) / 100);
  const hasOverrides = Object.keys(colorOverrides).length > 0;

  // Elegant Empty State (no fake preloaded data)
  if (!currentImage) {
    return (
      <main
        className="flex-1 min-w-0 bg-white flex flex-col items-center justify-center p-8"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDrop}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadFile(file);
              e.target.value = '';
            }
          }}
          className="hidden"
          aria-label="上传位图"
        />

        <div
          className={`w-full max-w-lg rounded-2xl border-2 border-dashed p-10 text-center transition-colors ${
            isDraggingOver
              ? 'border-[#0F172A] bg-[#F9FAFB]'
              : 'border-[#E5E7EB] bg-white'
          }`}
        >
          <div className="w-12 h-12 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-center mx-auto mb-4">
            <Upload className="w-5 h-5 text-[#0F172A]" />
          </div>
          <h2 className="text-base font-semibold text-[#0F172A] mb-1.5">
            拖入位图，一键转为可编辑 SVG 矢量图
          </h2>
          <p className="text-xs text-[#475569] leading-relaxed mb-6">
            支持 PNG、JPG、WebP 格式，纯本地离线颜色量化与贝塞尔曲线拟合，画质清晰、边缘利落。
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5 mb-6">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B] transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>选择本地位图</span>
            </button>
            <button
              type="button"
              onClick={() => onLoadSample('geometric-logo')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] bg-white text-[#0F172A] text-xs font-medium hover:bg-[#F9FAFB] transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#475569]" />
              <span>载入示例图标</span>
            </button>
          </div>

          <div className="pt-5 border-t border-[#E5E7EB]">
            <p className="text-[11px] text-[#94A3B8] mb-2.5">或快速体验程序化绘制的多色示例</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onLoadSample('geometric-logo')}
                className="px-2.5 py-1 rounded-md text-[11px] text-[#475569] bg-[#F9FAFB] border border-[#E5E7EB] hover:border-[#0F172A] hover:text-[#0F172A] transition-colors"
              >
                多色几何徽标
              </button>
              <button
                type="button"
                onClick={() => onLoadSample('badge-seal')}
                className="px-2.5 py-1 rounded-md text-[11px] text-[#475569] bg-[#F9FAFB] border border-[#E5E7EB] hover:border-[#0F172A] hover:text-[#0F172A] transition-colors"
              >
                星形印章图标
              </button>
              <button
                type="button"
                onClick={() => onLoadSample('botanical-icon')}
                className="px-2.5 py-1 rounded-md text-[11px] text-[#475569] bg-[#F9FAFB] border border-[#E5E7EB] hover:border-[#0F172A] hover:text-[#0F172A] transition-colors"
              >
                生态叶片图标
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main
      className="flex-1 min-w-0 bg-white flex flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
    >
      {/* Canvas Toolbar */}
      <div className="h-11 shrink-0 px-4 border-b border-[#E5E7EB] bg-white flex items-center justify-between gap-2 overflow-x-auto">
        {/* View Mode Switcher */}
        <div className="flex items-center gap-1 bg-[#F9FAFB] p-0.5 rounded-lg border border-[#E5E7EB]">
          <button
            type="button"
            onClick={() => setViewMode('curtain')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              viewMode === 'curtain'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>卷帘对比</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('split')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              viewMode === 'split'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <Columns2 className="w-3 h-3" />
            <span>并排分屏</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('vector')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              viewMode === 'vector'
                ? 'bg-[#0F172A] text-white'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>矢量预览</span>
          </button>
        </div>

        {/* Middle Controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
              wireframe
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-[#475569] border-[#E5E7EB] hover:text-[#0F172A]'
            }`}
          >
            轮廓线框
          </button>

          <button
            type="button"
            onClick={() =>
              setBackdrop((b) => (b === 'grid' ? 'white' : b === 'white' ? 'soft' : 'grid'))
            }
            title="切换画布底色"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-[#475569] bg-white border border-[#E5E7EB] hover:text-[#0F172A]"
          >
            <Grid className="w-3 h-3" />
            <span>{backdrop === 'grid' ? '透明网格' : backdrop === 'white' ? '纯白底' : '浅灰底'}</span>
          </button>

          <div className="flex items-center border border-[#E5E7EB] rounded-md bg-white">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(25, z - 25))}
              aria-label="缩小"
              className="p-1 text-[#475569] hover:text-[#0F172A]"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-[11px] font-mono text-[#0F172A] min-w-[44px] text-center">
              {zoom}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(300, z + 25))}
              aria-label="放大"
              className="p-1 text-[#475569] hover:text-[#0F172A]"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(100)}
              aria-label="重置缩放"
              title="重置缩放"
              className="p-1 border-l border-[#E5E7EB] text-[#475569] hover:text-[#0F172A]"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCode((s) => !s)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
              showCode
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-[#475569] border-[#E5E7EB] hover:text-[#0F172A]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>SVG 源码</span>
          </button>
        </div>
      </div>

      {/* Main Preview Viewport */}
      <div
        className={`flex-1 min-h-0 overflow-auto relative flex items-center justify-center p-6 ${
          isDraggingOver ? 'ring-2 ring-inset ring-[#0F172A]' : ''
        }`}
      >
        {isProcessing && (
          <div className="absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-[#0F172A] text-white text-[11px] font-medium">
            正在矢量化...
          </div>
        )}

        {viewMode === 'curtain' && (
          <div className="flex flex-col items-center gap-3">
            <div
              ref={curtainBoxRef}
              onPointerDown={(e) => {
                isDraggingCurtain.current = true;
                handleCurtainPointerMove(e.clientX);
              }}
              onPointerMove={(e) => {
                if (isDraggingCurtain.current) {
                  handleCurtainPointerMove(e.clientX);
                }
              }}
              onPointerUp={() => {
                isDraggingCurtain.current = false;
              }}
              onPointerLeave={() => {
                isDraggingCurtain.current = false;
              }}
              style={{ width: scaledSize, height: scaledSize }}
              className={`relative rounded-xl border border-[#E5E7EB] overflow-hidden cursor-ew-resize select-none ${backdropClass}`}
            >
              {/* Right / Base Layer: Vector SVG */}
              <div className="absolute inset-0 flex items-center justify-center">
                {renderVectorElement(scaledSize)}
              </div>

              {/* Left / Clipped Layer: Original Raster */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - curtainPos}% 0 0)` }}
              >
                <img
                  src={currentImage.dataUrl}
                  alt="原始位图"
                  style={{ width: scaledSize, height: scaledSize }}
                  className="object-contain select-none pointer-events-none"
                />
              </div>

              {/* Labels */}
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-white/90 border border-[#E5E7EB] text-[11px] font-medium text-[#0F172A]">
                原图
              </span>
              <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[#0F172A] text-[11px] font-medium text-white">
                矢量 SVG
              </span>

              {/* Divider Line & Handle */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#0F172A] pointer-events-none"
                style={{ left: `${curtainPos}%` }}
              >
                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[#0F172A] text-white flex items-center justify-center shadow-sm text-[10px]">
                  ↔
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full max-w-xs">
              <span className="text-[11px] text-[#94A3B8]">原图</span>
              <input
                type="range"
                min={0}
                max={100}
                value={curtainPos}
                onChange={(e) => setCurtainPos(Number(e.target.value))}
                aria-label="卷帘对比位置"
                className="flex-1 cursor-pointer"
              />
              <span className="text-[11px] text-[#94A3B8]">矢量</span>
            </div>
          </div>
        )}

        {viewMode === 'split' && (
          <div className="flex flex-wrap items-center justify-center gap-6">
            <div className="flex flex-col items-center gap-2">
              <span className="text-xs font-medium text-[#475569]">原始位图</span>
              <div
                style={{ width: Math.round(scaledSize * 0.85), height: Math.round(scaledSize * 0.85) }}
                className={`rounded-xl border border-[#E5E7EB] overflow-hidden flex items-center justify-center ${backdropClass}`}
              >
                <img
                  src={currentImage.dataUrl}
                  alt="原始位图"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>

            <div className="flex flex-col items-center gap-2">
              <span className="text-xs font-medium text-[#0F172A]">矢量 SVG</span>
              <div
                style={{ width: Math.round(scaledSize * 0.85), height: Math.round(scaledSize * 0.85) }}
                className={`rounded-xl border border-[#E5E7EB] overflow-hidden flex items-center justify-center ${backdropClass}`}
              >
                {renderVectorElement(Math.round(scaledSize * 0.85))}
              </div>
            </div>
          </div>
        )}

        {viewMode === 'vector' && (
          <div
            style={{ width: scaledSize, height: scaledSize }}
            className={`rounded-xl border border-[#E5E7EB] overflow-hidden flex items-center justify-center ${backdropClass}`}
          >
            {renderVectorElement(scaledSize)}
          </div>
        )}
      </div>

      {/* Extracted Color Palette Swatch Bar */}
      {result && result.palette.length > 0 && (
        <div className="shrink-0 px-4 py-2 border-t border-[#E5E7EB] bg-white flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium text-[#475569] shrink-0">
              提取色板（点击改色）
            </span>
            <div className="flex items-center gap-1.5">
              {result.palette.map((swatch) => (
                <label
                  key={swatch.hex}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[#E5E7EB] bg-[#F9FAFB] cursor-pointer hover:border-[#0F172A] transition-colors"
                  title={`${swatch.displayHex} (${Math.round(swatch.ratio * 100)}%)`}
                >
                  <span
                    className="w-3 h-3 rounded-sm border border-[#E5E7EB] shrink-0"
                    style={{ backgroundColor: swatch.displayHex }}
                  />
                  <span className="text-[11px] font-mono text-[#0F172A]">
                    {swatch.displayHex}
                  </span>
                  <input
                    type="color"
                    value={swatch.displayHex}
                    onChange={(e) => onChangeColorOverride(swatch.hex, e.target.value.toUpperCase())}
                    className="sr-only"
                    aria-label={`替换颜色 ${swatch.hex}`}
                  />
                </label>
              ))}
            </div>
          </div>

          {hasOverrides && (
            <button
              type="button"
              onClick={onResetColorOverrides}
              className="inline-flex items-center gap-1 text-[11px] text-[#475569] hover:text-[#0F172A] shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>还原色板</span>
            </button>
          )}
        </div>
      )}

      {/* Collapsible SVG Source Editor */}
      {showCode && (
        <div className="h-52 shrink-0 border-t border-[#E5E7EB] bg-[#F9FAFB] flex flex-col">
          <div className="px-4 py-1.5 border-b border-[#E5E7EB] bg-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#0F172A]">SVG 源码编辑器</span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full ${
                  editedSvg !== null
                    ? 'bg-[#FEF3C7] text-[#92400E]'
                    : 'bg-[#DCFCE7] text-[#16A34A]'
                }`}
              >
                {editedSvg !== null ? '已手动编辑' : '实时同步'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {editedSvg !== null && (
                <button
                  type="button"
                  onClick={() => onEditSvg(null)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-[#475569] hover:text-[#0F172A]"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>恢复自动生成</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5E7EB] bg-white text-[11px] font-medium text-[#0F172A] hover:bg-[#F9FAFB]"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-[#16A34A]" />
                    <span className="text-[#16A34A]">已复制</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>复制源码</span>
                  </>
                )}
              </button>
            </div>
          </div>
          <textarea
            value={activeSvgMarkup}
            onChange={(e) => onEditSvg(e.target.value)}
            spellCheck={false}
            aria-label="SVG 源码编辑区"
            className="flex-1 w-full p-3 font-mono text-xs text-[#0F172A] bg-[#F9FAFB] resize-none focus:outline-none"
          />
        </div>
      )}

      {/* Real-time Telemetry / Metrics Footer */}
      {result && (
        <div className="h-9 shrink-0 px-4 border-t border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between gap-4 text-[11px] text-[#475569]">
          <div className="flex items-center gap-4 font-mono">
            <span>
              路径数：<strong className="text-[#0F172A]">{result.pathCount}</strong>
            </span>
            <span>
              节点数：<strong className="text-[#0F172A]">{result.nodeCount}</strong>
            </span>
            <span>
              SVG 体积：<strong className="text-[#0F172A]">{formatBytes(activeSvgBytes)}</strong>
            </span>
            <span className="hidden sm:inline">
              原图体积：{formatBytes(currentImage.sourceBytes)}
            </span>
          </div>
          <div className="flex items-center gap-3 font-mono">
            <span className="text-[#16A34A] font-medium">
              已完成 · {result.durationMs} ms
            </span>
          </div>
        </div>
      )}
    </main>
  );
};
