const THEME_KEY = 'theme';

let currentTheme = 'light';

function applyTheme(theme) {
  const html = document.documentElement;
  if (theme === 'light') {
    html.setAttribute('data-theme', 'light');
  } else {
    html.removeAttribute('data-theme');
  }
  localStorage.setItem(THEME_KEY, theme);
}

function initThemeSettings() {
  if (!localStorage.getItem(THEME_KEY)) {
    applyTheme('light');
  }

  currentTheme = localStorage.getItem(THEME_KEY) || 'light';

  const themeRadio = document.querySelector(`input[name="theme"][value="${currentTheme}"]`);
  if (themeRadio) {
    themeRadio.checked = true;
  }

  // 纯本地化：深色主题无需邮箱验证，直接切换（FEATURE_LIMITS.theme=1 已放行）
  document.querySelectorAll('input[name="theme"]').forEach(radio => {
    radio.addEventListener('change', (e) => {
      const newTheme = e.target.value;
      applyTheme(newTheme);
      currentTheme = newTheme;
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initThemeSettings();
});
