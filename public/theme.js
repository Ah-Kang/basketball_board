(() => {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  function stored() { try { return localStorage.getItem('basket-theme'); } catch { return null; } }
  function apply(value) {
    const theme = ['light','dark'].includes(value) ? value : media.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme === 'dark' ? '#141619' : '#ffffff');
    const button = document.getElementById('themeToggle');
    if (button) {
      button.setAttribute('aria-label',theme === 'dark' ? '기본 모드로 전환' : '다크 모드로 전환');
      button.setAttribute('aria-pressed',String(theme === 'dark'));
      button.innerHTML = `<i data-lucide="${theme === 'dark' ? 'sun' : 'moon'}" aria-hidden="true"></i>`;
      window.lucide?.createIcons();
    }
  }
  apply(stored());
  document.addEventListener('DOMContentLoaded', () => {
    apply(stored());
    document.getElementById('themeToggle')?.addEventListener('click', () => {
      const value = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('basket-theme',value); } catch { /* The theme still works without persistence. */ }
      apply(value);
    });
  });
  media.addEventListener('change',()=>{ if (!['light','dark'].includes(stored())) apply(null); });
  window.addEventListener('storage',event=>{ if (event.key === 'basket-theme') apply(event.newValue); });
})();
