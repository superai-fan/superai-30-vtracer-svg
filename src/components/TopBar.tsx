import React from 'react';
import { Download, Settings, Sparkles, Check } from 'lucide-react';
import { VectorPreset } from '../types/vector';

interface TopBarProps {
  presets: VectorPreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: VectorPreset) => void;
  onLoadSample: () => void;
  onExportSvg: () => void;
  canExport: boolean;
  exportSuccess: boolean;
  onOpenSettings: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  presets,
  activePresetId,
  onSelectPreset,
  onLoadSample,
  onExportSvg,
  canExport,
  exportSuccess,
  onOpenSettings,
}) => {
  return (
    <header className="h-14 shrink-0 bg-white border-b border-[#E5E7EB] px-4 flex items-center justify-between gap-4 select-none">
      {/* Brand Area */}
      <div className="flex items-center gap-2.5 min-w-0">
        <img
          src="./superai-icon.svg"
          alt="SuperAI 矢量图标坊"
          className="w-7 h-7 rounded-md shrink-0 border border-[#E5E7EB]"
        />
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-sm font-semibold text-[#0F172A] tracking-tight truncate">
            SuperAI 矢量图标坊
          </h1>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full bg-[#F9FAFB] text-[#475569] border border-[#E5E7EB]">
            离线矢量化
          </span>
        </div>
      </div>

      {/* Preset Quick Bar */}
      <nav
        aria-label="快捷预设"
        className="hidden md:flex items-center gap-1 bg-[#F9FAFB] p-1 rounded-lg border border-[#E5E7EB]"
      >
        {presets.slice(0, 4).map((preset) => {
          const isActive = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              title={preset.description}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-white'
              }`}
            >
              {preset.name}
            </button>
          );
        })}
      </nav>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onLoadSample}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[#E5E7EB] bg-white text-[#0F172A] hover:bg-[#F9FAFB] transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#475569]" />
          <span>载入示例图标</span>
        </button>

        <button
          type="button"
          onClick={onExportSvg}
          disabled={!canExport}
          className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            canExport
              ? exportSuccess
                ? 'bg-[#16A34A] text-white'
                : 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
              : 'bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
          }`}
        >
          {exportSuccess ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>已导出 SVG</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>导出 SVG</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="偏好设置"
          title="偏好设置"
          className="p-2 rounded-lg border border-[#E5E7EB] bg-white text-[#475569] hover:text-[#0F172A] hover:bg-[#F9FAFB] transition-colors"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
