/* =========================================================
   Loop · Web 响应式交互
   仅负责手机/窄屏侧边栏抽屉的开合；不改业务状态。
   ========================================================= */
(() => {
  'use strict';

  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const menuBtn = document.getElementById('mobileMenuBtn');
  const closeBtn = document.getElementById('sidebarClose');
  if (!sidebar || !backdrop || !menuBtn) return;

  const mq = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
  const isMobile = () => !mq || mq.matches;

  function setInert() {
    if (!isMobile()) {
      sidebar.inert = false;
      sidebar.removeAttribute('aria-hidden');
      return;
    }
    const open = sidebar.classList.contains('is-open');
    if ('inert' in sidebar) sidebar.inert = !open;
    if (open) sidebar.removeAttribute('aria-hidden');
    else sidebar.setAttribute('aria-hidden', 'true');
  }

  function setOpen(open) {
    if (!isMobile()) open = false;
    sidebar.classList.toggle('is-open', open);
    backdrop.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('nav-open', open);
    // 先把焦点移出抽屉，再设置 inert / aria-hidden，避免隐藏仍聚焦的元素
    if (!open) menuBtn.focus({ preventScroll: true });
    setInert();
    if (open) {
      const first = sidebar.querySelector('.brand');
      if (first) first.focus({ preventScroll: true });
    }
  }

  // 初始状态：手机上抽屉关闭且不可聚焦；桌面端侧栏正常可用
  sidebar.classList.remove('is-open');
  backdrop.classList.remove('is-open');
  menuBtn.setAttribute('aria-expanded', 'false');
  setInert();

  menuBtn.addEventListener('click', () => {
    setOpen(!sidebar.classList.contains('is-open'));
  });
  backdrop.addEventListener('click', () => setOpen(false));
  if (closeBtn) closeBtn.addEventListener('click', () => setOpen(false));

  // 点击导航项 / 工作空间 / 工坊入口后自动收起
  sidebar.addEventListener('click', (e) => {
    if (!sidebar.classList.contains('is-open')) return;
    if (e.target.closest('.brand, .nav-item, [data-ws-id], [data-enter-space], [data-studio-stage]')) {
      setOpen(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sidebar.classList.contains('is-open')) setOpen(false);
  });

  const onMediaChange = () => {
    if (!isMobile()) {
      sidebar.classList.remove('is-open');
      backdrop.classList.remove('is-open');
      menuBtn.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('nav-open');
    }
    setInert();
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', onMediaChange);
  else if (mq && mq.addListener) mq.addListener(onMediaChange);

  // 路由变化（以及外部 hash 跳转）时确保关闭
  window.addEventListener('hashchange', () => {
    if (sidebar.classList.contains('is-open')) setOpen(false);
  });
})();
