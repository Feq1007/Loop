/**
 * 3D Workbench Space Hub (__WORKBENCH_3D__)
 * Mounts the standalone WebGPU/TSL 3D Diorama inside WorkPlatform via seamless iframe + postMessage bridge.
 */

function ensureStyles() {
  if (document.getElementById('wb3d-hub-styles')) return;
  const style = document.createElement('style');
  style.id = 'wb3d-hub-styles';
  style.textContent = `
    .wb3d-hub-wrap {
      position: relative;
      width: 100%;
      height: calc(100vh - 108px);
      min-height: 620px;
      border-radius: 16px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: #e8e0d4;
      box-shadow: var(--shadow-sm);
    }
    .wb3d-hub-frame {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
      background: #e8e0d4;
    }
    .wb3d-hub-popout {
      position: absolute;
      top: 12px;
      right: 12px;
      z-index: 10;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid rgba(28, 25, 23, 0.14);
      background: rgba(252, 249, 244, 0.84);
      color: #292524;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      backdrop-filter: blur(10px);
      box-shadow: 0 4px 16px rgba(28, 25, 23, 0.08);
      transition: transform .15s ease, background .15s ease;
    }
    .wb3d-hub-popout:hover {
      background: #fff;
      transform: translateY(-1px);
    }
  `;
  document.head.appendChild(style);
}

export async function mount(container, ctx) {
  ensureStyles();
  container.innerHTML = `
    <div class="wb3d-hub-wrap">
      <a class="wb3d-hub-popout" href="/3d-workbench" target="_blank" rel="noopener" title="在新标签页以独立全屏打开">
        <span>↗</span><span>独立全屏</span>
      </a>
      <iframe
        class="wb3d-hub-frame"
        src="/3d-workbench?embedded=1"
        allow="fullscreen"
        title="3D 个人工作台空间"
      ></iframe>
    </div>
  `;

  const onMessage = (event) => {
    const data = event.data;
    if (!data || data.source !== 'workbench-3d') return;
    if (data.type === 'navigate' && data.categoryDir) {
      if (typeof window.selectCategory === 'function') {
        window.selectCategory(data.categoryDir);
        ctx?.toast?.(`已跳转到「${data.label || data.categoryDir}」`);
      }
    } else if (data.type === 'open-task' && data.taskId) {
      ctx?.enterTask?.(data.taskId);
    }
  };

  window.addEventListener('message', onMessage);

  return () => {
    window.removeEventListener('message', onMessage);
    container.innerHTML = '';
  };
}
