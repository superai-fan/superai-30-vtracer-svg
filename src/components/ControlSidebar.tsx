import React, { useRef, useState } from 'react';
import { Upload, Plus, Trash2, RotateCcw, Sliders } from 'lucide-react';
import {
  ColorMode,
  CurveMode,
  LoadedRasterImage,
  VectorizeOptions,
  VectorPreset,
} from '../types/vector';

interface ControlSidebarProps {
  options: VectorizeOptions;
  onChangeOptions: (next: VectorizeOptions) => void;
  presets: VectorPreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: VectorPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onUploadFile: (file: File) => void;
  onResetDefaults: () => void;
  currentImage: LoadedRasterImage | null;
}

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  options,
  onChangeOptions,
  presets,
  activePresetId,
  onSelectPreset,
  onSavePreset,
  onDeletePreset,
  onUploadFile,
  onResetDefaults,
  currentImage,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [newPresetName, setNewPresetName] = useState('');
  const [showPresetForm, setShowPresetForm] = useState(false);

  const update = <K extends keyof VectorizeOptions>(key: K, value: VectorizeOptions[K]) => {
    onChangeOptions({ ...options, [key]: value });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
      e.target.value = '';
    }
  };

  const handleCreatePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNewPresetName('');
    setShowPresetForm(false);
  };

  const colorModes: Array<{ value: ColorMode; label: string }> = [
    { value: 'color', label: '彩色模式' },
    { value: 'binary', label: '黑白轮廓' },
  ];

  const curveModes: Array<{ value: CurveMode; label: string }> = [
    { value: 'spline', label: '贝塞尔曲线' },
    { value: 'polygon', label: '多边形' },
    { value: 'pixel', label: '像素网格' },
  ];

  return (
    <aside className="w-[280px] shrink-0 bg-[#F9FAFB] border-r border-[#E5E7EB] flex flex-col overflow-y-auto">
      {/* Image Source Section */}
      <div className="p-4 border-b border-[#E5E7EB]">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-semibold text-[#0F172A]">源位图</span>
          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1 text-[11px] text-[#475569] hover:text-[#0F172A]"
            title="恢复默认参数"
          >
            <RotateCcw className="w-3 h-3" />
            <span>重置参数</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="hidden"
          aria-label="选择源位图文件"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#0F172A] hover:border-[#0F172A] transition-colors"
        >
          <Upload className="w-3.5 h-3.5 text-[#475569]" />
          <span>{currentImage ? '更换位图文件' : '上传 PNG / JPG / WebP'}</span>
        </button>

        {currentImage && (
          <div className="mt-2.5 p-2 rounded-lg bg-white border border-[#E5E7EB] flex items-center gap-2.5">
            <img
              src={currentImage.dataUrl}
              alt={currentImage.name}
              className="w-9 h-9 rounded border border-[#E5E7EB] object-contain bg-[#F9FAFB] shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-[#0F172A] truncate">
                {currentImage.name}
              </div>
              <div className="text-[11px] text-[#94A3B8] font-mono">
                {currentImage.width} × {currentImage.height} px
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Vectorization Controls */}
      <div className="p-4 border-b border-[#E5E7EB] space-y-4">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
          <Sliders className="w-3.5 h-3.5 text-[#475569]" />
          <span>矢量化参数</span>
        </div>

        {/* Color Mode */}
        <div>
          <label className="block text-xs text-[#475569] mb-1.5">色彩模式</label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-white border border-[#E5E7EB] rounded-lg">
            {colorModes.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => update('colorMode', m.value)}
                className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                  options.colorMode === m.value
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Curve Mode */}
        <div>
          <label className="block text-xs text-[#475569] mb-1.5">曲线拟合</label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-white border border-[#E5E7EB] rounded-lg">
            {curveModes.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => update('curveMode', m.value)}
                className={`py-1.5 rounded-md text-[11px] font-medium transition-colors ${
                  options.curveMode === m.value
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Color Count or Binary Threshold */}
        {options.colorMode === 'color' ? (
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="slider-color-count" className="text-[#475569]">
                颜色数量
              </label>
              <span className="font-mono text-[#0F172A] font-medium">
                {options.colorCount} 色
              </span>
            </div>
            <input
              id="slider-color-count"
              type="range"
              min={2}
              max={24}
              step={1}
              value={options.colorCount}
              onChange={(e) => update('colorCount', Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="slider-binary-threshold" className="text-[#475569]">
                轮廓明暗阈值
              </label>
              <span className="font-mono text-[#0F172A] font-medium">
                {options.binaryThreshold}
              </span>
            </div>
            <input
              id="slider-binary-threshold"
              type="range"
              min={20}
              max={235}
              step={1}
              value={options.binaryThreshold}
              onChange={(e) => update('binaryThreshold', Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>
        )}

        {/* Filter Speckle */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="slider-speckle" className="text-[#475569]">
              噪点过滤
            </label>
            <span className="font-mono text-[#0F172A] font-medium">
              {options.filterSpeckle} px
            </span>
          </div>
          <input
            id="slider-speckle"
            type="range"
            min={0}
            max={64}
            step={1}
            value={options.filterSpeckle}
            onChange={(e) => update('filterSpeckle', Number(e.target.value))}
            className="w-full cursor-pointer"
          />
        </div>

        {/* Corner Threshold */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="slider-corner" className="text-[#475569]">
              拐角阈值
            </label>
            <span className="font-mono text-[#0F172A] font-medium">
              {options.cornerThreshold}°
            </span>
          </div>
          <input
            id="slider-corner"
            type="range"
            min={15}
            max={165}
            step={5}
            value={options.cornerThreshold}
            onChange={(e) => update('cornerThreshold', Number(e.target.value))}
            className="w-full cursor-pointer"
          />
        </div>

        {/* Smoothness */}
        <div>
          <div className="flex items-center justify-between text-xs mb-1">
            <label htmlFor="slider-smoothness" className="text-[#475569]">
              曲线平滑度
            </label>
            <span className="font-mono text-[#0F172A] font-medium">
              {options.smoothness}%
            </span>
          </div>
          <input
            id="slider-smoothness"
            type="range"
            min={0}
            max={100}
            step={5}
            value={options.smoothness}
            onChange={(e) => update('smoothness', Number(e.target.value))}
            className="w-full cursor-pointer"
          />
        </div>

        {/* Ignore white background */}
        {options.colorMode === 'color' && (
          <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer">
            <span className="text-xs text-[#475569]">自动去除纯白底色</span>
            <input
              type="checkbox"
              checked={options.ignoreWhiteBackground}
              onChange={(e) => update('ignoreWhiteBackground', e.target.checked)}
              className="w-4 h-4 rounded border-[#E5E7EB] accent-[#0F172A]"
            />
          </label>
        )}
      </div>

      {/* Presets List */}
      <div className="p-4 flex-1">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-semibold text-[#0F172A]">方案预设</span>
          <button
            type="button"
            onClick={() => setShowPresetForm((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[#475569] hover:text-[#0F172A]"
          >
            <Plus className="w-3 h-3" />
            <span>存为预设</span>
          </button>
        </div>

        {showPresetForm && (
          <form onSubmit={handleCreatePreset} className="mb-3 flex gap-1.5">
            <input
              type="text"
              value={newPresetName}
              onChange={(e) => setNewPresetName(e.target.value)}
              placeholder="输入预设名称"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#0F172A]"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B]"
            >
              保存
            </button>
          </form>
        )}

        <div className="space-y-1.5">
          {presets.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <div
                key={preset.id}
                className={`group flex items-center justify-between p-2 rounded-lg border transition-colors ${
                  active
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-white text-[#0F172A] border-[#E5E7EB] hover:border-[#94A3B8]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectPreset(preset)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-xs font-medium truncate">{preset.name}</div>
                  <div
                    className={`text-[11px] truncate ${
                      active ? 'text-[#CBD5E1]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {preset.description}
                  </div>
                </button>
                {!preset.builtin && (
                  <button
                    type="button"
                    onClick={() => onDeletePreset(preset.id)}
                    aria-label={`删除预设 ${preset.name}`}
                    className={`ml-1.5 p-1 rounded ${
                      active
                        ? 'text-[#CBD5E1] hover:text-white'
                        : 'text-[#94A3B8] hover:text-[#0F172A]'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
