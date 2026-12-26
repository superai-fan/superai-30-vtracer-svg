import React, { useEffect, useState } from 'react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';
import { StudioSettings } from '../types/vector';
import { checkBridgeHealth } from '../services/bridgeClient';

interface SettingsModalProps {
  open: boolean;
  settings: StudioSettings;
  onSave: (next: StudioSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<StudioSettings>(settings);
  const [testState, setTestState] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');
  const [testMessage, setTestMessage] = useState('');

  useEffect(() => {
    if (open) {
      setDraft(settings);
      setTestState('idle');
      setTestMessage('');
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleTestConnection = async () => {
    if (!draft.bridgeUrl.trim()) {
      setTestState('fail');
      setTestMessage('请先填写本地加速服务地址');
      return;
    }
    setTestState('testing');
    setTestMessage('');
    try {
      const info = await checkBridgeHealth(draft.bridgeUrl);
      setTestState('ok');
      setTestMessage(`已连接：${info.service}（${info.engine}）`);
    } catch (err) {
      setTestState('fail');
      setTestMessage(err instanceof Error ? err.message : '连接失败');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/30 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E5E7EB] shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
          <div>
            <h2 id="settings-modal-title" className="text-sm font-semibold text-[#0F172A]">
              偏好与服务设置
            </h2>
            <p className="text-[11px] text-[#94A3B8] mt-0.5">
              默认纯本地离线矢量化，无需任何外部密钥即可完整使用
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="p-1.5 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F9FAFB]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="setting-bridge-url" className="block text-xs font-medium text-[#0F172A] mb-1">
              本地加速服务地址（可选）
            </label>
            <div className="flex gap-2">
              <input
                id="setting-bridge-url"
                type="text"
                value={draft.bridgeUrl}
                onChange={(e) => setDraft({ ...draft, bridgeUrl: e.target.value })}
                placeholder="http://127.0.0.1:11434/v1"
                className="flex-1 px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#0F172A]"
              />
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={testState === 'testing'}
                className="px-3 py-2 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] text-xs font-medium text-[#0F172A] hover:bg-white"
              >
                {testState === 'testing' ? '检测中...' : '测试连接'}
              </button>
            </div>
            {testMessage && (
              <p
                className={`mt-1.5 text-[11px] flex items-center gap-1 ${
                  testState === 'ok' ? 'text-[#16A34A]' : 'text-red-600'
                }`}
              >
                {testState === 'ok' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5" />
                )}
                <span>{testMessage}</span>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="setting-ai-url" className="block text-xs font-medium text-[#0F172A] mb-1">
              智能辅助接口地址（可选）
            </label>
            <input
              id="setting-ai-url"
              type="text"
              value={draft.aiServiceUrl}
              onChange={(e) => setDraft({ ...draft, aiServiceUrl: e.target.value })}
              placeholder="https://api.example.com/v1"
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#0F172A]"
            />
          </div>

          <div>
            <label htmlFor="setting-api-key" className="block text-xs font-medium text-[#0F172A] mb-1">
              服务访问密钥
            </label>
            <input
              id="setting-api-key"
              type="password"
              autoComplete="off"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="留空表示仅使用本地离线引擎"
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#0F172A]"
            />
          </div>

          <div>
            <label htmlFor="setting-access-token" className="block text-xs font-medium text-[#0F172A] mb-1">
              扩展授权令牌
            </label>
            <input
              id="setting-access-token"
              type="password"
              autoComplete="off"
              value={draft.accessToken}
              onChange={(e) => setDraft({ ...draft, accessToken: e.target.value })}
              placeholder="可选，默认留空"
              className="w-full px-3 py-2 text-xs bg-white border border-[#E5E7EB] rounded-lg focus:outline-none focus:border-[#0F172A]"
            />
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-xs text-[#475569]">优先使用本地加速服务执行矢量化</span>
            <input
              type="checkbox"
              checked={draft.useLocalBridge}
              onChange={(e) => setDraft({ ...draft, useLocalBridge: e.target.checked })}
              className="w-4 h-4 accent-[#0F172A]"
            />
          </label>

          <div className="pt-3 border-t border-[#E5E7EB] text-[11px] text-[#94A3B8] leading-relaxed">
            开源致谢：基于 visioncortex/vtracer (MIT) 矢量化算法理念构建，桌面端工作台由 SuperAI 工作室打造。
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] bg-white text-xs font-medium text-[#475569] hover:text-[#0F172A]"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-medium hover:bg-[#1E293B]"
            >
              保存设置
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
