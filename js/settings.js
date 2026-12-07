/**
 * 设置页面脚本
 * 纯本地化：仅保留语言、主题、搜索规则、快捷键设置，新增数据备份（导出/导入）。
 * 已移除：账户信息、VIP、体验期、登录/OAuth、设备管理（原依赖后端，现已删除）。
 */

import backupService from './services/backup.service.js';
import searchMatchService from './services/search-match.service.js';
import i18n from './i18n.js';
import { getStoreLink, getStoreNameKey, getBrowserNameKey, detectBrowser } from './utils/browser-detect.js';

// Toast 提示函数
function showToast(message, duration = 3000) {
  // 移除已存在的 toast
  const existingToast = document.querySelector('.toast');
  if (existingToast) {
    existingToast.remove();
  }

  // 创建 toast 元素
  const toast = document.createElement('div');
  toast.classList.add('toast');
  toast.textContent = message;

  // 添加到 body
  document.body.appendChild(toast);

  // 自动移除
  setTimeout(() => {
    toast.classList.add('toast-fade-out');
    setTimeout(() => {
      if (toast.parentNode) {
        toast.remove();
      }
    }, 300);
  }, duration);
}

// DOM 元素缓存
const elements = {
  languageSelect: document.getElementById('language-select'),
  searchMatchModeSelect: document.getElementById('search-match-mode'),
  appVersion: document.getElementById('app-version'),
  btnSetupShortcut: document.getElementById('btn-setup-shortcut'),
  btnExportBackup: document.getElementById('btn-export-backup'),
  btnImportBackup: document.getElementById('btn-import-backup'),
  backupFileInput: document.getElementById('backup-file-input')
};

document.addEventListener('DOMContentLoaded', async () => {
  // Initialize i18n
  await i18n.initialize();

  // 更新页面国际化元素
  i18n.updatePageI18n();

  // Apply internationalization
  applyI18n();

  // 加载设置
  await loadSettings();

  // 设置事件监听
  setupEventListeners();

  // Add language change listener
  i18n.addListener(applyI18n);
});

async function applyI18n() {
  // Update page title
  document.title = i18n.getMessage('settingsTitle') || 'Settings - MyTabSearch';

  // Update section titles - 动态获取data-i18n属性
  const sections = document.querySelectorAll('.settings-section h2');
  sections.forEach((section) => {
    const i18nKey = section.getAttribute('data-i18n');
    if (i18nKey) {
      const message = i18n.getMessage(i18nKey);
      if (message) {
        section.textContent = message;
      }
    }
  });

  // Update text elements with data-i18n（p / button 等）
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    // 跳过已由 section h2 处理过的
    if (el.tagName === 'H2') return;
    const i18nKey = el.getAttribute('data-i18n');
    if (i18nKey) {
      let message = i18n.getMessage(i18nKey);
      if (message) {
        // 快捷键提示中的 "Chrome" 替换为实际浏览器名
        if (el.classList && el.classList.contains('shortcut-tip')) {
          const browser = detectBrowser();
          const browserNameKey = getBrowserNameKey();
          const browserName = i18n.getMessage(browserNameKey) || (browser === 'edge' ? 'Edge' : 'Chrome');
          message = message.replace('Chrome', browserName);
        }
        el.textContent = message;
      }
    }
  });

  // 友情推荐模块
  const settingsStoreLink = document.getElementById('settings-store-link');
  if (settingsStoreLink) {
    settingsStoreLink.href = getStoreLink();
  }

  const settingsStoreName = document.getElementById('settings-store-name');
  if (settingsStoreName) {
    const storeNameKey = getStoreNameKey();
    settingsStoreName.textContent = i18n.getMessage(storeNameKey) || 'Chrome Web Store';
  }
}

async function loadSettings() {
  try {
    // 加载语言设置（从 local 存储读取，P3 已收敛）
    const currentLang = i18n.language;
    elements.languageSelect.value = currentLang;

    // 加载搜索匹配模式
    let searchMode = await searchMatchService.getSearchMatchMode();
    if (!searchMode) {
      searchMode = '1';
    }
    if (elements.searchMatchModeSelect) {
      elements.searchMatchModeSelect.value = searchMode;
    }

    // 获取扩展版本
    if (elements.appVersion) {
      const manifest = chrome.runtime.getManifest();
      elements.appVersion.textContent = manifest.version;
    }
  } catch (error) {
    console.info('[Settings] Failed to load settings:', error.message);
    showMessage(i18n.getMessage('loadSettingsFailed') || 'Failed to load settings', 'error');
  }
}

// 设置事件监听
function setupEventListeners() {
  elements.languageSelect.addEventListener('change', handleLanguageChange);

  if (elements.searchMatchModeSelect) {
    elements.searchMatchModeSelect.addEventListener('change', handleSearchMatchModeChange);
  }

  if (elements.btnSetupShortcut) {
    elements.btnSetupShortcut.addEventListener('click', handleSetupShortcut);
  }

  if (elements.btnExportBackup) {
    elements.btnExportBackup.addEventListener('click', handleExportBackup);
  }

  if (elements.btnImportBackup) {
    elements.btnImportBackup.addEventListener('click', () => {
      if (elements.backupFileInput) {
        elements.backupFileInput.value = '';
        elements.backupFileInput.click();
      }
    });
  }

  if (elements.backupFileInput) {
    elements.backupFileInput.addEventListener('change', handleImportBackupFile);
  }

  const saveButton = document.getElementById('save-settings');
  if (saveButton) {
    saveButton.addEventListener('click', handleLanguageChange);
  }
}

// 处理语言变更
async function handleLanguageChange(e) {
  const language = e.target.value;

  try {
    // P3 收敛：语言偏好写入 local storage
    await chrome.storage.local.set({ language });
    await i18n.setLanguage(language);
    applyI18n();
    showMessage(i18n.getMessage('settingsSaved') || 'Settings saved', 'success');

    chrome.runtime.sendMessage({
      action: 'languageChanged',
      language: language
    });
  } catch (error) {
    console.error('Save language error:', error);
    showMessage('Failed to save settings', 'error');
  }
}

// 处理搜索匹配模式变更
async function handleSearchMatchModeChange(e) {
  const mode = e.target.value;

  // 模式3/4为"内容搜索"模式，当前仍在开发中
  if (mode === '3' || mode === '4') {
    showMessage(i18n.getMessage('searchMatchModeDeveloping') || '功能持续迭代开发中，敬请期待！', 'info');
    // 恢复为之前的选中值
    const currentMode = await searchMatchService.getSearchMatchMode();
    elements.searchMatchModeSelect.value = currentMode;
    return;
  }

  try {
    await searchMatchService.setSearchMatchMode(mode);
    showMessage(i18n.getMessage('settingsSaved') || 'Settings saved', 'success');
  } catch (error) {
    console.error('Save search match mode error:', error);
    showMessage('Failed to save settings', 'error');
  }
}

// 处理导出备份
async function handleExportBackup() {
  try {
    const result = await backupService.exportBackup();
    if (result.success) {
      if (result.fallback === 'clipboard') {
        showMessage(i18n.getMessage('backupExportedClipboard') || '备份内容已复制到剪贴板', 'success');
      } else {
        showMessage(i18n.getMessage('backupExported', result.filename) || `备份已导出：${result.filename}`, 'success');
      }
    } else {
      showMessage('导出失败：' + (result.error || '未知错误'), 'error');
    }
  } catch (e) {
    console.error('[Settings] Export backup error:', e);
    showMessage('导出失败', 'error');
  }
}

// 处理导入文件选择
async function handleImportBackupFile(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    let backup;
    try {
      backup = JSON.parse(text);
    } catch (parseErr) {
      showMessage(i18n.getMessage('backupInvalid') || '备份文件不是有效的 JSON，导入已中止', 'error');
      return;
    }

    const { valid, reason } = backupService.validate(backup);
    if (!valid) {
      showMessage(reason || '备份文件格式不正确，导入已中止', 'error');
      return;
    }

    // 分流：无本地数据 → 直接覆盖；有本地数据 → 让用户选择
    const hasLocal = await backupService.hasLocalData();
    if (!hasLocal) {
      const result = await backupService.importBackup(backup, 'overwrite');
      if (result.success) {
        showMessage(i18n.getMessage('backupImported') || '恢复成功', 'success');
        setTimeout(() => window.location.reload(), 500);
      } else {
        showMessage('恢复失败：' + (result.error || '未知错误'), 'error');
      }
      return;
    }

    // 有本地数据：弹窗三选（覆盖 / 合并 / 取消）
    showImportConfirmDialog(backup);
  } catch (err) {
    console.error('[Settings] Import backup error:', err);
    showMessage('读取备份文件失败', 'error');
  }
}

// 显示导入确认弹窗（覆盖 / 合并 / 取消）
function showImportConfirmDialog(backup) {
  let modal = document.getElementById('import-confirm-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'import-confirm-modal';
    modal.className = 'backup-modal'; // 主题自适应弹窗样式
    modal.style.display = 'none';
    document.body.appendChild(modal);
  }

  const title = i18n.getMessage('backupImportConfirmTitle') || '导入恢复';
  const hint = i18n.getMessage('backupImportConfirmHint') || '检测到本机已有数据，请选择导入方式：';
  const overwrite = i18n.getMessage('backupOverwriteBtn') || '完全覆盖';
  const overwriteTip = i18n.getMessage('backupOverwriteTip') || '以备份文件整体替换本机数据，不可恢复';
  const merge = i18n.getMessage('backupMergeBtn') || '合并';
  const mergeTip = i18n.getMessage('backupMergeTip') || '将备份中的标签合并进本机，冲突以较新为准';
  const cancel = i18n.getMessage('backupCancelBtn') || '取消';

  modal.innerHTML = `
    <div class="backup-modal-overlay"></div>
    <div class="backup-modal-content">
      <button class="backup-modal-close" id="import-confirm-close" aria-label="close">&times;</button>
      <h2>${title}</h2>
      <p class="backup-modal-hint">${hint}</p>
      <div class="backup-modal-actions">
        <button class="backup-btn backup-btn-overwrite" id="import-choice-overwrite">
          <span class="backup-btn-title">${overwrite}</span>
          <span class="backup-btn-tip">${overwriteTip}</span>
        </button>
        <button class="backup-btn backup-btn-merge" id="import-choice-merge">
          <span class="backup-btn-title">${merge}</span>
          <span class="backup-btn-tip">${mergeTip}</span>
        </button>
        <button class="backup-btn backup-btn-cancel" id="import-choice-cancel">${cancel}</button>
      </div>
    </div>
  `;
  modal.style.display = 'flex';

  const close = () => {
    modal.style.display = 'none';
    modal.remove();
  };

  modal.querySelector('#import-confirm-close').addEventListener('click', close);
  modal.querySelector('.backup-modal-overlay').addEventListener('click', close);
  modal.querySelector('#import-choice-cancel').addEventListener('click', close);

  const doImport = async (strategy) => {
    close();
    try {
      const result = await backupService.importBackup(backup, strategy);
      if (result.success) {
        const msg = strategy === 'merge'
          ? (i18n.getMessage('backupMerged', String(result.added || 0)) || `合并完成，新增 ${result.added || 0} 个标签`)
          : (i18n.getMessage('backupImported') || '恢复成功');
        showMessage(msg, 'success');
        setTimeout(() => window.location.reload(), 500);
      } else {
        showMessage('恢复失败：' + (result.error || '未知错误'), 'error');
      }
    } catch (err) {
      console.error('[Settings] Import execute error:', err);
      showMessage('恢复失败', 'error');
    }
  };

  modal.querySelector('#import-choice-overwrite').addEventListener('click', () => doImport('overwrite'));
  modal.querySelector('#import-choice-merge').addEventListener('click', () => doImport('merge'));
}

function handleSetupShortcut() {
  try {
    chrome.tabs.query({ url: 'chrome://extensions/shortcuts' }, (shortcutsTabs) => {
      if (shortcutsTabs.length > 0) {
        chrome.tabs.update(shortcutsTabs[0].id, { active: true });
        chrome.windows.update(shortcutsTabs[0].windowId, { focused: true });
        return;
      }
      chrome.tabs.query({ url: 'chrome://extensions/*' }, (tabs) => {
        if (tabs.length > 0) {
          chrome.tabs.update(tabs[0].id, { url: 'chrome://extensions/shortcuts', active: true });
          chrome.windows.update(tabs[0].windowId, { focused: true });
        } else {
          chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
        }
      });
    });
  } catch (error) {
    console.error('Open shortcuts page error:', error);
    showMessage('Failed to open shortcuts page', 'error');
  }
}

// 显示消息
function showMessage(message, type = 'info') {
  const statusEl = document.getElementById('status-message');
  if (statusEl) {
    statusEl.textContent = message;
    statusEl.className = `status-message status-${type}`;
    statusEl.style.display = 'block';

    setTimeout(() => {
      statusEl.style.display = 'none';
    }, 3000);
  }
}

// Listen for language change messages
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 只答本页面关心的广播，其它 action 让给 background（避免抢答导致数据响应丢失）
  if (!['languageChanged', 'SHOW_TOAST'].includes(message && message.action)) return false;
  if (message.action === 'languageChanged') {
    applyI18n();
  }
  if (message.action === 'SHOW_TOAST') {
    showToast(message.message);
  }
  sendResponse({ success: true });
  return true;
});