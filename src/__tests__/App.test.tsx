import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../App';

describe('SuperAI 矢量图标坊 Workbench', () => {
  it('renders minimalist empty state with brand icon and zero fake preloaded items', () => {
    render(<App />);

    expect(screen.getByText('SuperAI 矢量图标坊')).toBeInTheDocument();
    const brandImg = screen.getByAltText('SuperAI 矢量图标坊') as HTMLImageElement;
    expect(brandImg.getAttribute('src')).toBe('./superai-icon.svg');

    expect(screen.getByText('拖入位图，一键转为可编辑 SVG 矢量图')).toBeInTheDocument();
    expect(screen.getByText('暂无批量任务')).toBeInTheDocument();
  });

  it('loads programmatic sample bitmap, vectorizes it, toggles views and edits SVG source', async () => {
    render(<App />);

    const loadButtons = screen.getAllByRole('button', { name: /载入示例图标/ });
    fireEvent.click(loadButtons[0]);

    await waitFor(() => {
      expect(screen.getByText(/路径数：/)).toBeInTheDocument();
    });

    // Switch to Side-by-Side Split and Vector Only view
    fireEvent.click(screen.getByRole('button', { name: /并排分屏/ }));
    expect(screen.getByText('原始位图')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /矢量预览/ }));
    expect(screen.getByRole('img', { name: '生成矢量图' })).toBeInTheDocument();

    // Open SVG source editor and verify real SVG markup + manual edit & restore
    fireEvent.click(screen.getByRole('button', { name: /SVG 源码/ }));
    const editor = screen.getByLabelText('SVG 源码编辑区') as HTMLTextAreaElement;
    expect(editor.value).toContain('<svg');
    expect(editor.value).toContain('<path');

    fireEvent.change(editor, {
      target: { value: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>' },
    });
    expect(screen.getByText('已手动编辑')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /恢复自动生成/ }));
    expect(screen.getByText('实时同步')).toBeInTheDocument();

    // Switch preset to 黑白轮廓 (线条插画)
    const lineArtButtons = screen.getAllByRole('button', { name: /线条插画/ });
    fireEvent.click(lineArtButtons[0]);

    await waitFor(() => {
      expect(screen.getByLabelText('轮廓明暗阈值')).toBeInTheDocument();
    });
  });

  it('creates and deletes a custom preset in sidebar', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /存为预设/ }));
    const input = screen.getByPlaceholderText('输入预设名称');
    fireEvent.change(input, { target: { value: '我的精简图标' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    expect(screen.getByText('我的精简图标')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '删除预设 我的精简图标' }));
    expect(screen.queryByText('我的精简图标')).not.toBeInTheDocument();
  });

  it('opens Settings modal with empty credential defaults, password inputs, and closes on Escape', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: '偏好设置' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const bridgeUrl = screen.getByLabelText('本地加速服务地址（可选）') as HTMLInputElement;
    const aiUrl = screen.getByLabelText('智能辅助接口地址（可选）') as HTMLInputElement;
    const apiKey = screen.getByLabelText('服务访问密钥') as HTMLInputElement;
    const accessToken = screen.getByLabelText('扩展授权令牌') as HTMLInputElement;

    expect(bridgeUrl.value).toBe('');
    expect(bridgeUrl.placeholder).toBe('http://127.0.0.1:11434/v1');
    expect(aiUrl.value).toBe('');
    expect(aiUrl.placeholder).toBe('https://api.example.com/v1');

    expect(apiKey.value).toBe('');
    expect(apiKey.type).toBe('password');
    expect(accessToken.value).toBe('');
    expect(accessToken.type).toBe('password');

    // Escape key closes modal
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
