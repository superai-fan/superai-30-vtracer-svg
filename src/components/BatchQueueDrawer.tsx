import React, { useRef } from 'react';
import {
  FolderPlus,
  Play,
  Download,
  Trash2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Layers,
} from 'lucide-react';
import { BatchQueueItem } from '../types/vector';

interface BatchQueueDrawerProps {
  items: BatchQueueItem[];
  activeItemId: string | null;
  onAddFiles: (files: FileList) => void;
  onSelectItem: (item: BatchQueueItem) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  onRunBatch: () => void;
  onDownloadItem: (item: BatchQueueItem) => void;
  onDownloadAll: () => void;
  isBatchRunning: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const BatchQueueDrawer: React.FC<BatchQueueDrawerProps> = ({
  items,
  activeItemId,
  onAddFiles,
  onSelectItem,
  onRemoveItem,
  onClearAll,
  onRunBatch,
  onDownloadItem,
  onDownloadAll,
  isBatchRunning,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const doneCount = items.filter((i) => i.status === 'done' && i.result).length;

  return (
    <aside className="w-[300px] shrink-0 bg-[#F9FAFB] border-l border-[#E5E7EB] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-[#E5E7EB] flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-[#0F172A]" />
          <h2 className="text-xs font-semibold text-[#0F172A]">批量转换队列</h2>
          {items.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-white border border-[#E5E7EB] text-[10px] font-mono text-[#475569]">
              {doneCount}/{items.length}
            </span>
          )}
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] text-[#94A3B8] hover:text-[#0F172A]"
          >
            清空
          </button>
        )}
      </div>

      {/* Add Multiple Images */}
      <div className="p-3 border-b border-[#E5E7EB]">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              onAddFiles(e.target.files);
              e.target.value = '';
            }
          }}
          className="hidden"
          aria-label="添加批量转换位图"
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-2 px-3 rounded-lg border border-dashed border-[#CBD5E1] bg-white text-xs font-medium text-[#475569] hover:border-[#0F172A] hover:text-[#0F172A] flex items-center justify-center gap-1.5 transition-colors"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>添加多张位图到队列</span>
        </button>
      </div>

      {/* Queue List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8">
            <div className="w-10 h-10 rounded-lg bg-white border border-[#E5E7EB] flex items-center justify-center mb-3">
              <Layers className="w-4 h-4 text-[#94A3B8]" />
            </div>
            <p className="text-xs font-medium text-[#475569] mb-1">暂无批量任务</p>
            <p className="text-[11px] text-[#94A3B8] leading-relaxed">
              可一次添加多张 PNG / JPG / WebP 图标，按当前左侧参数批量矢量化并导出。
            </p>
          </div>
        ) : (
          items.map((item) => {
            const isSelected = activeItemId === item.id;
            return (
              <div
                key={item.id}
                className={`p-2.5 rounded-lg border bg-white transition-colors ${
                  isSelected ? 'border-[#0F172A]' : 'border-[#E5E7EB] hover:border-[#94A3B8]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectItem(item)}
                    className="flex items-start gap-2.5 flex-1 min-w-0 text-left"
                  >
                    <img
                      src={item.dataUrl}
                      alt={item.name}
                      className="w-10 h-10 rounded border border-[#E5E7EB] object-contain bg-[#F9FAFB] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-[#0F172A] truncate">
                        {item.name}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#16A34A] font-medium">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>已完成</span>
                          </span>
                        )}
                        {item.status === 'pending' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                            <Clock className="w-3 h-3" />
                            <span>待转换</span>
                          </span>
                        )}
                        {item.status === 'processing' && (
                          <span className="text-[11px] text-[#0F172A] font-medium">
                            转换中...
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-red-600">
                            <AlertCircle className="w-3 h-3" />
                            <span>失败</span>
                          </span>
                        )}
                      </div>
                      {item.result && (
                        <div className="mt-0.5 text-[10px] font-mono text-[#94A3B8]">
                          {item.result.pathCount} 路径 · {formatBytes(item.result.svgBytes)}
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex flex-col gap-1 shrink-0">
                    {item.result && (
                      <button
                        type="button"
                        onClick={() => onDownloadItem(item)}
                        aria-label={`导出 ${item.name}`}
                        title="导出 SVG"
                        className="p-1 rounded text-[#475569] hover:text-[#0F172A] hover:bg-[#F9FAFB]"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`移除 ${item.name}`}
                      title="移出队列"
                      className="p-1 rounded text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F9FAFB]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-[#E5E7EB] bg-white space-y-2">
        <button
          type="button"
          onClick={onRunBatch}
          disabled={items.length === 0 || isBatchRunning}
          className={`w-full py-2 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
            items.length > 0 && !isBatchRunning
              ? 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
              : 'bg-[#F1F5F9] text-[#94A3B8] cursor-not-allowed'
          }`}
        >
          <Play className="w-3.5 h-3.5" />
          <span>{isBatchRunning ? '批量转换中...' : '一键批量转换'}</span>
        </button>

        {doneCount > 0 && (
          <button
            type="button"
            onClick={onDownloadAll}
            className="w-full py-1.5 px-3 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#0F172A] hover:bg-[#F9FAFB] flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#16A34A]" />
            <span>导出全部已完成 ({doneCount})</span>
          </button>
        )}
      </div>
    </aside>
  );
};
