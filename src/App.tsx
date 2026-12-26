import React, { useCallback, useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { ControlSidebar } from './components/ControlSidebar';
import { CanvasStage } from './components/CanvasStage';
import { BatchQueueDrawer } from './components/BatchQueueDrawer';
import { SettingsModal } from './components/SettingsModal';
import { BUILTIN_PRESETS } from './engine/presets';
import { generateSampleBitmap, SampleKind } from './engine/samples';
import {
  applyPaletteOverridesToResult,
  decodeImageFile,
  vectorizeImageData,
} from './engine/vectorizer';
import { vectorizeViaBridge } from './services/bridgeClient';
import {
  BatchQueueItem,
  DEFAULT_SETTINGS,
  LoadedRasterImage,
  StudioSettings,
  VectorizeOptions,
  VectorizeResult,
  VectorPreset,
} from './types/vector';

const PRESETS_STORAGE_KEY = 'superai_vector_custom_presets_v1';

function downloadSvgFile(svgMarkup: string, sourceName: string) {
  const baseName = sourceName.replace(/\.[^.]+$/, '') || 'vector-icon';
  const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${baseName}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const App: React.FC = () => {
  const [presets, setPresets] = useState<VectorPreset[]>(() => {
    try {
      const saved = localStorage.getItem(PRESETS_STORAGE_KEY);
      if (saved) {
        const custom = JSON.parse(saved) as VectorPreset[];
        if (Array.isArray(custom)) {
          return [...BUILTIN_PRESETS, ...custom];
        }
      }
    } catch {
      // Ignore storage errors
    }
    return BUILTIN_PRESETS;
  });

  const [activePresetId, setActivePresetId] = useState<string | null>(BUILTIN_PRESETS[0].id);
  const [options, setOptions] = useState<VectorizeOptions>(BUILTIN_PRESETS[0].options);

  const [currentImage, setCurrentImage] = useState<LoadedRasterImage | null>(null);
  const [rawResult, setRawResult] = useState<VectorizeResult | null>(null);
  const [colorOverrides, setColorOverrides] = useState<Record<string, string>>({});
  const [editedSvg, setEditedSvg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);

  const [batchItems, setBatchItems] = useState<BatchQueueItem[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [isBatchRunning, setIsBatchRunning] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<StudioSettings>(DEFAULT_SETTINGS);

  // Re-run vectorization whenever image, options, or bridge preference change
  useEffect(() => {
    if (!currentImage) {
      setRawResult(null);
      return;
    }
    let cancelled = false;
    setIsProcessing(true);
    const timer = window.setTimeout(async () => {
      try {
        if (settings.useLocalBridge && settings.bridgeUrl.trim()) {
          try {
            const remote = await vectorizeViaBridge(
              settings.bridgeUrl,
              currentImage.name,
              currentImage.dataUrl,
              options
            );
            if (!cancelled) {
              setRawResult({
                svg: remote.svg,
                width: remote.width,
                height: remote.height,
                paths: [],
                palette: remote.palette.map((p) => ({
                  hex: p.hex,
                  displayHex: p.hex,
                  pixelCount: p.pixel_count,
                  ratio: p.ratio,
                })),
                pathCount: remote.path_count,
                nodeCount: remote.node_count,
                svgBytes: remote.svg_bytes,
                durationMs: remote.duration_ms,
              });
              setEditedSvg(remote.svg);
            }
            return;
          } catch {
            // Gracefully fall back to local offline TS engine
          }
        }
        const res = vectorizeImageData(currentImage.raster, options);
        if (!cancelled) {
          setRawResult(res);
          setEditedSvg(null);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorToast(err instanceof Error ? err.message : '矢量化处理失败');
        }
      } finally {
        if (!cancelled) {
          setIsProcessing(false);
        }
      }
    }, 10);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentImage, options, settings.useLocalBridge, settings.bridgeUrl]);

  const displayedResult = rawResult
    ? applyPaletteOverridesToResult(rawResult, colorOverrides)
    : null;

  const handleSelectPreset = useCallback((preset: VectorPreset) => {
    setActivePresetId(preset.id);
    setOptions({ ...preset.options });
    setColorOverrides({});
  }, []);

  const handleChangeOptions = useCallback((next: VectorizeOptions) => {
    setActivePresetId(null);
    setOptions(next);
  }, []);

  const handleResetDefaults = useCallback(() => {
    setActivePresetId(BUILTIN_PRESETS[0].id);
    setOptions({ ...BUILTIN_PRESETS[0].options });
    setColorOverrides({});
    setEditedSvg(null);
  }, []);

  const handleSavePreset = useCallback(
    (name: string) => {
      const created: VectorPreset = {
        id: `custom-${Date.now()}`,
        name,
        description: `${options.colorMode === 'color' ? `${options.colorCount}色` : '黑白'} · 平滑 ${options.smoothness}%`,
        builtin: false,
        options: { ...options },
      };
      setPresets((prev) => {
        const next = [...prev, created];
        try {
          localStorage.setItem(
            PRESETS_STORAGE_KEY,
            JSON.stringify(next.filter((p) => !p.builtin))
          );
        } catch {
          // Ignore storage errors
        }
        return next;
      });
      setActivePresetId(created.id);
    },
    [options]
  );

  const handleDeletePreset = useCallback((id: string) => {
    setPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      try {
        localStorage.setItem(
          PRESETS_STORAGE_KEY,
          JSON.stringify(next.filter((p) => !p.builtin))
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleUploadFile = useCallback(async (file: File) => {
    setErrorToast(null);
    try {
      const loaded = await decodeImageFile(file);
      setCurrentImage(loaded);
      setColorOverrides({});
      setEditedSvg(null);
      setActiveBatchId(null);
    } catch (err) {
      setErrorToast(err instanceof Error ? err.message : '读取图片失败');
    }
  }, []);

  const handleLoadSample = useCallback((kind: SampleKind = 'geometric-logo') => {
    setErrorToast(null);
    const sample = generateSampleBitmap(kind);
    setCurrentImage(sample);
    setColorOverrides({});
    setEditedSvg(null);
    setActiveBatchId(null);
  }, []);

  const handleExportSvg = useCallback(() => {
    if (!currentImage || !displayedResult) return;
    const svgToSave = editedSvg ?? displayedResult.svg;
    downloadSvgFile(svgToSave, currentImage.name);
    setExportSuccess(true);
    window.setTimeout(() => setExportSuccess(false), 1800);
  }, [currentImage, displayedResult, editedSvg]);

  const handleChangeColorOverride = useCallback((originalHex: string, newHex: string) => {
    setColorOverrides((prev) => ({ ...prev, [originalHex]: newHex }));
    setEditedSvg(null);
  }, []);

  const handleResetColorOverrides = useCallback(() => {
    setColorOverrides({});
    setEditedSvg(null);
  }, []);

  // Batch queue handlers
  const handleAddBatchFiles = useCallback(async (files: FileList) => {
    setErrorToast(null);
    const list = Array.from(files);
    const created: BatchQueueItem[] = [];
    for (let i = 0; i < list.length; i++) {
      try {
        const decoded = await decodeImageFile(list[i]);
        created.push({
          id: `batch-${Date.now()}-${i}`,
          ...decoded,
          status: 'pending',
        });
      } catch {
        setErrorToast(`跳过无法解析的文件：${list[i].name}`);
      }
    }
    if (created.length > 0) {
      setBatchItems((prev) => [...prev, ...created]);
    }
  }, []);

  const handleRunBatch = useCallback(() => {
    if (batchItems.length === 0 || isBatchRunning) return;
    setIsBatchRunning(true);

    // Run real vectorization on every queued item sequentially so UI updates smoothly
    const snapshot = [...batchItems];
    let index = 0;

    const processNext = () => {
      if (index >= snapshot.length) {
        setIsBatchRunning(false);
        return;
      }
      const item = snapshot[index];
      setBatchItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'processing' } : it))
      );

      window.setTimeout(() => {
        try {
          const res = vectorizeImageData(item.raster, options);
          setBatchItems((prev) =>
            prev.map((it) =>
              it.id === item.id ? { ...it, status: 'done', result: res, error: undefined } : it
            )
          );
        } catch (err) {
          setBatchItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    status: 'error',
                    error: err instanceof Error ? err.message : '转换失败',
                  }
                : it
            )
          );
        }
        index++;
        processNext();
      }, 15);
    };

    processNext();
  }, [batchItems, isBatchRunning, options]);

  const handleSelectBatchItem = useCallback((item: BatchQueueItem) => {
    setActiveBatchId(item.id);
    setCurrentImage({
      name: item.name,
      dataUrl: item.dataUrl,
      width: item.width,
      height: item.height,
      sourceBytes: item.sourceBytes,
      raster: item.raster,
    });
    setColorOverrides({});
    setEditedSvg(null);
  }, []);

  const handleRemoveBatchItem = useCallback((id: string) => {
    setBatchItems((prev) => prev.filter((it) => it.id !== id));
    setActiveBatchId((curr) => (curr === id ? null : curr));
  }, []);

  const handleDownloadBatchItem = useCallback((item: BatchQueueItem) => {
    if (!item.result) return;
    downloadSvgFile(item.result.svg, item.name);
  }, []);

  const handleDownloadAllBatch = useCallback(() => {
    batchItems.forEach((item) => {
      if (item.status === 'done' && item.result) {
        downloadSvgFile(item.result.svg, item.name);
      }
    });
  }, [batchItems]);

  return (
    <div className="h-screen w-screen flex flex-col bg-white text-[#0F172A] overflow-hidden">
      <TopBar
        presets={presets}
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        onLoadSample={() => handleLoadSample('geometric-logo')}
        onExportSvg={handleExportSvg}
        canExport={Boolean(currentImage && displayedResult)}
        exportSuccess={exportSuccess}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {errorToast && (
        <div className="px-4 py-2 bg-[#FEF2F2] border-b border-[#FECACA] text-xs text-red-700 flex items-center justify-between">
          <span>{errorToast}</span>
          <button
            type="button"
            onClick={() => setErrorToast(null)}
            className="text-red-500 hover:text-red-700 font-medium"
          >
            关闭
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <ControlSidebar
          options={options}
          onChangeOptions={handleChangeOptions}
          presets={presets}
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          onSavePreset={handleSavePreset}
          onDeletePreset={handleDeletePreset}
          onUploadFile={handleUploadFile}
          onResetDefaults={handleResetDefaults}
          currentImage={currentImage}
        />

        <CanvasStage
          currentImage={currentImage}
          result={displayedResult}
          editedSvg={editedSvg}
          onEditSvg={setEditedSvg}
          onUploadFile={handleUploadFile}
          onLoadSample={handleLoadSample}
          colorOverrides={colorOverrides}
          onChangeColorOverride={handleChangeColorOverride}
          onResetColorOverrides={handleResetColorOverrides}
          isProcessing={isProcessing}
        />

        <BatchQueueDrawer
          items={batchItems}
          activeItemId={activeBatchId}
          onAddFiles={handleAddBatchFiles}
          onSelectItem={handleSelectBatchItem}
          onRemoveItem={handleRemoveBatchItem}
          onClearAll={() => {
            setBatchItems([]);
            setActiveBatchId(null);
          }}
          onRunBatch={handleRunBatch}
          onDownloadItem={handleDownloadBatchItem}
          onDownloadAll={handleDownloadAllBatch}
          isBatchRunning={isBatchRunning}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onSave={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
};

export default App;
