(() => {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  function stored() { try { return localStorage.getItem('basket-theme'); } catch { return null; } }
  let preference=stored();
  function apply(value) {
    preference=['light','dark'].includes(value)?value:'system';
    const theme = ['light','dark'].includes(value) ? value : media.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme === 'dark' ? '#141619' : '#ffffff');
    document.querySelectorAll('input[name="themePreference"]').forEach(input=>{input.checked=input.value===preference;});
  }
  apply(preference);
  document.addEventListener('DOMContentLoaded', () => {
    apply(preference);
  });
  document.addEventListener('change',event=>{
    if(!event.target.matches('input[name="themePreference"]'))return;
    const value=event.target.value;
    if(!['system','light','dark'].includes(value))return;
    try { localStorage.setItem('basket-theme',value); } catch { /* The theme still works without persistence. */ }
    apply(value);
  });
  media.addEventListener('change',()=>{ if (preference==='system') apply(null); });
  window.addEventListener('storage',event=>{ if (event.key === 'basket-theme') apply(event.newValue); });
})();
