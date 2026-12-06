/**
 * background.js - Service Worker
 * Chrome Extension background script
 */

import { PINNED_TABS_CONFIG, FEATURE_LIMITS } from './config.js';

chrome.windows.onRemoved.addListener(async (windowId) => {
  try {
    const result = await chrome.storage.local.get('pinnedTabsWindowId');
    if (result.pinnedTabsWindowId === windowId) {
      await chrome.storage.local.remove('pinnedTabsWindowId');
    }
  } catch (error) {
    console.error('[background] Error clearing pinned tabs window ID:', error);
  }
});

const i18n = {
  language: 'en',
  messages: {},
  loadedLanguages: new Set(),

  async initialize() {
    try {
      // P3 收敛：语言偏好存 local，老版本 sync 值搬迁到 local 后清除
      let lang = null;
      const localResult = await chrome.storage.local.get('language');
      if (localResult.language) {
        lang = localResult.language;
      } else {
        const syncResult = await chrome.storage.sync.get('language');
        if (syncResult.language) {
          lang = syncResult.language;
          await chrome.storage.local.set({ language: lang });
          await chrome.storage.sync.remove('language');
        }
      }
      if (lang) {
        this.language = lang;
      } else {
        const browserLang = chrome.i18n.getUILanguage();
        this.language = browserLang.startsWith('zh') ? 'zh_CN' : 'en';
      }
      await this.loadMessages(this.language);
    } catch (error) {
      console.error('[i18n] Failed to initialize:', error);
      this.language = 'en';
      this.messages['en'] = {};
    }
  },

  async loadMessages(lang) {
    try {
      if (this.loadedLanguages.has(lang)) return;
      const response = await fetch(`/_locales/${lang}/messages.json`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const messages = await response.json();
      this.messages[lang] = messages;
      this.loadedLanguages.add(lang);
    } catch (error) {
      console.error(`[i18n] Failed to load messages for ${lang}:`, error);
      if (lang !== 'en') await this.loadMessages('en');
    }
  },

  getMessage(key, replacements = null) {
    let message = this._getMessageFromLang(key, this.language);
    if (!message) message = this._getMessageFromLang(key, 'en');
    if (!message) return key;
    if (replacements) {
      if (Array.isArray(replacements)) {
        replacements.forEach((r, i) => message = message.replace(`$${i + 1}`, r));
      } else {
        message = message.replace('$1', replacements);
      }
    }
    return message;
  },

  _getMessageFromLang(key, lang) {
    return this.messages[lang]?.[key]?.message || null;
  },

  async setLanguage(lang) {
    if (this.language === lang) return;
    this.language = lang;
    await this.loadMessages(lang);
  }
};

let curTabId = null;
let preTabId = null;
let curWindowId = null;
let tabHistory = [];
const MAX_HISTORY_SIZE = 20;

async function saveStateToStorage() {
  try {
    await chrome.storage.local.set({ curTabId, preTabId, curWindowId, tabHistory });
  } catch (error) {
    console.error('[Storage] Save state error:', error);
  }
}

async function loadStateFromStorage() {
  try {
    return await chrome.storage.local.get(['curTabId', 'preTabId', 'curWindowId', 'tabHistory']);
  } catch (error) {
    console.error('[Storage] Load state error:', error);
    return {};
  }
}

async function getActiveTabInWindow(windowId) {
  try {
    const tabs = await chrome.tabs.query({ active: true, windowId });
    return tabs[0];
  } catch (error) {
    console.error('Error getting active tab:', error);
    return null;
  }
}

async function initializeState() {
  try {
    if (curTabId || preTabId || curWindowId) return;
    const currentFocusedWindow = await chrome.windows.getLastFocused({ populate: false });
    if (!currentFocusedWindow) return;
    const savedState = await loadStateFromStorage();

    if (savedState.curTabId || savedState.preTabId || savedState.curWindowId || savedState.tabHistory?.length > 0) {
      if (savedState.curTabId) {
        try {
          await chrome.tabs.get(savedState.curTabId);
          curTabId = savedState.curTabId;
        } catch (e) {
          console.info('[initializeState] Saved tab not found');
        }
      }
      if (savedState.preTabId) {
        try {
          await chrome.tabs.get(savedState.preTabId);
          preTabId = savedState.preTabId;
        } catch (e) {
          preTabId = null;
        }
      }
      if (savedState.tabHistory && Array.isArray(savedState.tabHistory)) {
        const validHistory = [];
        for (const tabId of savedState.tabHistory) {
          try {
            await chrome.tabs.get(tabId);
            validHistory.push(tabId);
          } catch (e) {}
        }
        tabHistory = validHistory;
        if (tabHistory.length > 1 && preTabId === null && savedState.preTabId) {
          try {
            await chrome.tabs.get(tabHistory[1]);
            preTabId = tabHistory[1];
          } catch (e) {}
        }
      }
      curWindowId = currentFocusedWindow.id;
      const currentActiveTab = await getActiveTabInWindow(currentFocusedWindow.id);
      if (currentActiveTab && currentActiveTab.id !== curTabId) {
        curTabId = currentActiveTab.id;
        if (!tabHistory.includes(curTabId)) {
          tabHistory.unshift(curTabId);
          if (tabHistory.length > MAX_HISTORY_SIZE) {
            tabHistory = tabHistory.slice(0, MAX_HISTORY_SIZE);
          }
        }
      }
      await saveStateToStorage();
      return;
    }

    curWindowId = currentFocusedWindow.id;
    const tab = await getActiveTabInWindow(currentFocusedWindow.id);
    if (tab) {
      curTabId = tab.id;
      preTabId = null;
      tabHistory = [tab.id];
    }
    await saveStateToStorage();
  } catch (error) {
    console.error('Error initializing state:', error);
    try {
      const currentFocusedWindow = await chrome.windows.getLastFocused({ populate: false });
      if (currentFocusedWindow) {
        curWindowId = currentFocusedWindow.id;
        const tab = await getActiveTabInWindow(currentFocusedWindow.id);
        if (tab) {
          curTabId = tab.id;
          tabHistory = [tab.id];
        }
        await saveStateToStorage();
      }
    } catch (fallbackError) {
      console.error('Fallback initialization failed:', fallbackError);
    }
  }
}

async function updateTabHistory(newTabId) {
  if (!newTabId) return;
  tabHistory = tabHistory.filter(id => id !== newTabId);
  tabHistory.unshift(newTabId);
  if (tabHistory.length > MAX_HISTORY_SIZE) {
    tabHistory = tabHistory.slice(0, MAX_HISTORY_SIZE);
  }
  preTabId = tabHistory.length > 1 ? tabHistory[1] : null;
  if (curTabId !== newTabId) curTabId = newTabId;
  await saveStateToStorage();
}

async function removeFromHistory(tabId) {
  tabHistory = tabHistory.filter(id => id !== tabId);
  await saveStateToStorage();
}

function showNotification(message) {}

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const { tabId, windowId } = activeInfo;
  if (tabId) {
    try {
      await chrome.tabs.get(tabId);
      if (chrome.runtime.lastError) return;
      if (windowId !== curWindowId) curWindowId = windowId;
      if (curTabId !== tabId) await updateTabHistory(tabId);
    } catch (error) {
      if (error.message?.includes('Tabs cannot be edited right now')) {}
    }
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) {
    // Tab updated
  }
});

// 直接点击工具栏图标打开 action popup 时（无命令触发），也要关闭已注入的 overlay
if (chrome.action && chrome.action.onClicked) {
  chrome.action.onClicked.addListener(() => {
    broadcastCloseOverlay();
  });
}

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE || windowId === curWindowId) return;
  try {
    const tab = await getActiveTabInWindow(windowId);
    if (tab) {
      await updateTabHistory(tab.id);
      curWindowId = windowId;
    }
  } catch (error) {
    console.error('Window focus change error:', error.message);
  }
});

let isSwitchingToPreviousTab = false;

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "switch-to-previous-tab") {
    if (isSwitchingToPreviousTab) return;
    isSwitchingToPreviousTab = true;

    try {
      if ((!curTabId || !curWindowId || tabHistory.length === 0) && !preTabId && tabHistory.length <= 1) {
        await initializeState();
      }

      let targetTabId = preTabId;

      if (!targetTabId && tabHistory.length > 1) {
        for (let i = 1; i < tabHistory.length; i++) {
          try {
            const tab = await chrome.tabs.get(tabHistory[i]);
            if (tab) {
              targetTabId = tab.id;
              preTabId = targetTabId;
              await saveStateToStorage();
              break;
            }
          } catch (e) {}
        }
      }

      if (!targetTabId) {
        try {
          const tabs = await chrome.tabs.query({ windowType: 'normal', active: false });
          const currentWindowTabs = tabs
            .filter(tab => tab.windowId === curWindowId)
            .sort((a, b) => b.lastAccessed - a.lastAccessed);
          if (currentWindowTabs.length > 0) {
            targetTabId = currentWindowTabs[0].id;
            preTabId = targetTabId;
            if (!tabHistory.includes(targetTabId)) {
              tabHistory.unshift(targetTabId);
              if (tabHistory.length > MAX_HISTORY_SIZE) {
                tabHistory = tabHistory.slice(0, MAX_HISTORY_SIZE);
              }
            }
            await saveStateToStorage();
          }
        } catch (e) {
          console.error('[Shortcut] Get recent tabs error:', e);
        }
      }

      if (!targetTabId) {
        showNotification(i18n.getMessage('noPrevTab') || 'No previous tab found');
        return;
      }

      const tab = await chrome.tabs.get(targetTabId).catch(() => null);
      if (!tab) {
        await removeFromHistory(targetTabId);
        preTabId = null;
        await saveStateToStorage();
        showNotification(i18n.getMessage('noPrevTab') || 'No previous tab found');
        return;
      }

      await chrome.tabs.update(targetTabId, { active: true });
      if (curWindowId !== tab.windowId) {
        await chrome.windows.update(tab.windowId, { focused: true });
        curWindowId = tab.windowId;
      }
      if (targetTabId !== curTabId) await updateTabHistory(targetTabId);
    } catch (e) {
      console.error('[Shortcut] Switch tab error:', e);
    } finally {
      isSwitchingToPreviousTab = false;
    }
  } else if (command === "open-pinned-tabs") {
    // 与线上 main 分支一致：Alt+E 标准 toggle —— 已存在则关闭，否则新建。
    // 2.3.8.14 改成"复用+refocus"后反复按 Alt+E 无反应，这里恢复 toggle；
    // popup.js 内按钮走的 openPinnedTabs 消息入口仍用 openPinnedTabsUI()（复用+refocus）保持不变。
    try {
      const result = await chrome.storage.local.get('pinnedTabsWindowId');
      const savedWindowId = result.pinnedTabsWindowId;
      if (savedWindowId) {
        try {
          await chrome.windows.get(savedWindowId);
          await chrome.windows.remove(savedWindowId);
          await chrome.storage.local.remove('pinnedTabsWindowId');
          return;
        } catch (error) {
          await chrome.storage.local.remove('pinnedTabsWindowId');
        }
      }
      const windows = await chrome.windows.getAll({ windowTypes: ['popup'] });
      if (windows.length > 0) {
        await chrome.windows.remove(windows[0].id);
        await chrome.storage.local.remove('pinnedTabsWindowId');
        return;
      }
      await openPinnedTabsWindow();
    } catch (error) {
      console.error('[open-pinned-tabs] Error:', error);
      await chrome.storage.local.remove('pinnedTabsWindowId');
    }
  } else if (command === "_execute_action") {
    try {
      // 与线上 main 分支保持一致：打开主 popup 前关闭所有 popup 窗口（含 pinned-list 独立窗口）。
      // 2.3.8.14 曾"保留 pinned 窗口"，结果 pinned 弹窗占着焦点时 Alt+Q 打不开主弹窗（表现为无反应）。
      await broadcastCloseOverlay();
      const windows = await chrome.windows.getAll({ windowTypes: ['popup'] });
      for (const window of windows) {
        await chrome.windows.remove(window.id);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
      chrome.action.openPopup();
    } catch (error) {
      console.error('[_execute_action] Error:', error);
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if (preTabId === tabId) preTabId = null;
  await removeFromHistory(tabId);

  try {
    const result = await chrome.storage.local.get('pinnedTabs');
    const pinnedTabs = result.pinnedTabs || [];
    const filteredTabs = pinnedTabs.filter(tab => {
      if (tab.isLongTermPinned && tab.tabId === tabId) return true;
      return tab.tabId !== tabId;
    });
    if (filteredTabs.length !== pinnedTabs.length) {
      await chrome.storage.local.set({ pinnedTabs: filteredTabs });
    }
  } catch (error) {
    console.error('[background] Remove tab from pinned list error:', error);
  }

  if (curTabId === tabId) {
    try {
      const tabs = await chrome.tabs.query({ windowId: curWindowId, active: true });
      curTabId = tabs.length > 0 ? tabs[0].id : null;
    } catch (e) {
      curTabId = null;
    }
    await updateTabHistory(curTabId);
  }
});

// MV3 建议的稳健写法：listener 必须是非 async 函数，同步瞬间返回布尔值
// （true = 保持通道，供稍后 sendResponse；false = 不响应，交给其他 listener）
// 异步逻辑放 .then/.catch 里执行，否则 async 函数返回 Promise<boolean>，
// Chrome 无法可靠地据此保持消息通道，会导致 sendResponse 丢失 → "port closed"
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const action = message && message.action;
  console.info('[background][msg]', action);

  if (action === "switchToTab") {
    handleSwitchToTab(message.data.tabId, message.data.windowId)
      .then(() => sendResponse({ success: true }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (action === 'languageChanged') {
    i18n.setLanguage(message.language)
      .then(() => {
        chrome.tabs.query({}, (tabs) => {
          tabs.forEach(tab => {
            chrome.tabs.sendMessage(tab.id, {
              action: 'languageChanged',
              language: message.language
            }).catch(() => {});
          });
        });
        sendResponse({ success: true });
      })
      .catch(() => sendResponse({ success: false }));
    return true;
  }

  if (action === 'openMainPopup') {
    (async () => {
      try {
        await broadcastCloseOverlay();
        // 与线上 main 分支保持一致：pinned-list 弹窗内按 Alt+Q 时也关闭所有 popup 窗口，
        // 由 onRemoved 监听器清理 pinnedTabsWindowId，再打开主弹窗。
        const windows = await chrome.windows.getAll({ windowTypes: ['popup'] });
        for (const window of windows) {
          await chrome.windows.remove(window.id);
        }
        await new Promise(resolve => setTimeout(resolve, 100));
        chrome.action.openPopup();
        sendResponse({ success: true });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  if (action === 'openPinnedTabs') {
    openPinnedTabsUI()
      .then(() => sendResponse({ success: true }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (action === 'openSettings') {
    (async () => {
      try {
        const settingsUrl = chrome.runtime.getURL('html/settings.html');
        const tabs = await chrome.tabs.query({ url: settingsUrl });
        if (tabs.length > 0) {
          await chrome.tabs.update(tabs[0].id, { active: true });
          if (tabs[0].windowId) await chrome.windows.update(tabs[0].windowId, { focused: true });
        } else {
          chrome.tabs.create({ url: settingsUrl });
        }
        sendResponse({ success: true });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  if (action === 'openAbout') {
    (async () => {
      try {
        const aboutUrl = chrome.runtime.getURL('html/about.html');
        const tabs = await chrome.tabs.query({ url: aboutUrl });
        if (tabs.length > 0) {
          await chrome.tabs.update(tabs[0].id, { active: true });
          if (tabs[0].windowId) await chrome.windows.update(tabs[0].windowId, { focused: true });
        } else {
          chrome.tabs.create({ url: aboutUrl });
        }
        sendResponse({ success: true });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true;
  }

  if (action === 'mtsCloseAllOverlays') {
    // popup.html 打开时主动通知关闭所有 overlay（最可靠信号）
    broadcastCloseOverlay()
      .then(() => sendResponse({ success: true }))
      .catch(() => sendResponse({ success: false }));
    return true;
  }

  // 处理 pinned-list 的 tab 操作委托
  // pinned-list 窗口会立即关闭，由 background 执行实际的 tab 操作
  if (action === 'pinnedListTabAction') {
    handlePinnedListTabAction(message.data)
      .then(() => sendResponse({ success: true }))
      .catch(error => {
        console.error('[background] pinnedListTabAction error:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  if (action === 'mtsPinnedOverlayAction') {
    handlePinnedOverlayAction(message, sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  // content script 没有 chrome.tabs API，tab 查询由 background 代理
  if (action === 'mtsQueryTabs') {
    (async () => {
      try {
        const tabs = await new Promise((resolve) => {
          chrome.tabs.query(message.query || {}, (result) => {
            resolve(result || []);
          });
        });
        sendResponse({ success: true, tabs: tabs });
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  if (action === 'mtsGetTab') {
    chrome.tabs.get(message.tabId)
      .then(tab => sendResponse({ success: true, tab: tab }))
      .catch(e => sendResponse({ success: false, error: e.message }));
    return true;
  }

  // 拼音回退搜索：content script 不带 pinyin 字典，由 background 用现有 pinyin-util 代理
  if (action === 'mtsPinyinMatch') {
    (async () => {
      try {
        const { pinyinUtil } = await import(chrome.runtime.getURL('js/pinyin-util.js'));
        const lowerTitles = message.titles || []; // [{url, title}]
        const keywords = message.keywords || [];
        // 对每个 tab：标题转拼音后，按「完整包含」匹配所有关键字
        const hits = [];
        lowerTitles.forEach(function (item) {
          const py = pinyinUtil.toPinyinForSearch ? pinyinUtil.toPinyinForSearch(item.title) : pinyinUtil.toPinyin(item.title || '');
          const lowerPy = py.toLowerCase();
          const ok = keywords.every(function (kw) {
            return lowerPy.includes(kw.toLowerCase());
          });
          if (ok) hits.push({ url: item.url, title: item.title });
        });
        sendResponse({ success: true, hits: hits });
      } catch (e) {
        sendResponse({ success: false, error: e.message });
      }
    })();
    return true;
  }

  // 未匹配任何分支：不保活通道，返回 false
  return false;
});

async function handleSwitchToTab(targetTabId, windowId) {
  await chrome.tabs.get(targetTabId);
  await chrome.tabs.update(targetTabId, { active: true });
  if (windowId && windowId !== curWindowId) {
    await chrome.windows.update(windowId, { focused: true });
    curWindowId = windowId;
  }
  if (targetTabId !== curTabId) {
    curTabId = targetTabId;
    await updateTabHistory(targetTabId);
  }
}

/**
 * 等待 tab 加载完成，返回最终的 URL
 * @param {number} tabId - tab ID
 * @param {number} timeout - 超时时间（毫秒），默认 5 秒
 * @returns {Promise<string>} 最终的 URL
 */
function waitForTabLoad(tabId, timeout = 5000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      // 超时后获取当前 URL
      chrome.tabs.get(tabId).then(tab => resolve(tab.url)).catch(() => resolve(''));
    }, timeout);

    const listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        chrome.tabs.get(tabId).then(tab => resolve(tab.url)).catch(() => resolve(''));
      }
    };

    chrome.tabs.onUpdated.addListener(listener);
  });
}

/**
 * 处理 pinned-list 委托的 tab 操作
 * pinned-list 窗口在发送消息后立即关闭，由 background 执行实际操作
 * @param {Object} data - 操作数据
 * @param {string} data.operation - 操作类型：'switchDirect' | 'switchOnly' | 'switchAndUpdate' | 'openNew' | 'extensionsSpecial' | 'noMatch'
 * @param {number} data.tabId - 目标 tab ID（switchDirect/switchOnly/switchAndUpdate 时使用）
 * @param {number} data.windowId - 目标窗口 ID（可选）
 * @param {string} data.targetUrl - 原始目标 URL（用于 storage 更新查找）
 * @param {string} data.matchedUrl - 匹配到的 URL（switchAndUpdate 时更新到 storage）
 * @param {string} data.matchedTitle - 匹配到的标题（switchAndUpdate 时更新到 storage）
 * @param {number} data.existingTabId - 已存在的 tab ID（extensionsSpecial 时使用）
 */
async function handlePinnedListTabAction(data) {
  if (!data || !data.operation) {
    console.error('[background] pinnedListTabAction: missing operation');
    throw new Error('missing operation');
  }

  const { operation, tabId, windowId, targetUrl, matchedUrl, matchedTitle, existingTabId } = data;

  switch (operation) {
    case 'switchDirect':
    case 'switchOnly':
    case 'switchAndUpdate':
      if (!tabId) {
        console.error(`[background] ${operation}: missing tabId`);
        throw new Error(`${operation}: missing tabId`);
      }
      try {
        await activateTab(tabId, windowId);
      } catch (tabError) {
        // tabId 已失效（浏览器重启后 tabId 变化、同步拉下的脏数据等）。
        // switchDirect 且带 targetUrl 时降级为打开新标签页，保持"点了就能到"的语义
        if (operation === 'switchDirect' && targetUrl) {
          console.info(`[background] ${operation}: tabId ${tabId} invalid, fallback to openNew:`, tabError.message);
          const newTab = await chrome.tabs.create({ url: targetUrl, active: true });
          const finalUrl = await waitForTabLoad(newTab.id) || targetUrl;
          await updatePinnedTabUrlAndId(targetUrl, finalUrl, newTab.id);
          break;
        }
        throw tabError;
      }
      if (operation === 'switchAndUpdate') {
        await updatePinnedTabUrlAndId(targetUrl, matchedUrl, tabId, matchedTitle);
      } else if (operation === 'switchDirect' && targetUrl) {
        await updatePinnedTabId(targetUrl, tabId);
      }
      break;

    case 'openNew': {
      if (!targetUrl) {
        console.error('[background] openNew: missing targetUrl');
        return;
      }
      const newTab = await chrome.tabs.create({ url: targetUrl, active: true });
      const finalUrl = await waitForTabLoad(newTab.id) || targetUrl;
      await updatePinnedTabUrlAndId(targetUrl, finalUrl, newTab.id);
      break;
    }

    case 'extensionsSpecial': {
      if (!existingTabId || !targetUrl) {
        console.error('[background] extensionsSpecial: missing existingTabId or targetUrl');
        return;
      }
      await chrome.tabs.update(existingTabId, { url: targetUrl, active: true });
      const tabInfo = await chrome.tabs.get(existingTabId);
      if (tabInfo.windowId) {
        await chrome.windows.update(tabInfo.windowId, { focused: true });
      }
      await updatePinnedTabId(targetUrl, existingTabId);
      break;
    }

    case 'noMatch': {
      if (!targetUrl) {
        console.error('[background] noMatch: missing targetUrl');
        return;
      }
      console.info('[background] noMatch: opening new tab for', targetUrl);
      const newTab = await chrome.tabs.create({ url: targetUrl });
      const finalUrl = await waitForTabLoad(newTab.id) || targetUrl;
      await updatePinnedTabUrlAndId(targetUrl, finalUrl, newTab.id);
      break;
    }

    default:
      console.warn('[background] Unknown pinnedListTabAction operation:', operation);
      throw new Error('unknown operation: ' + operation);
  }
}

/**
 * 激活 tab 并聚焦窗口
 * @param {number} tabId - tab ID
 * @param {number} [windowId] - 窗口 ID（可选）
 */
async function activateTab(tabId, windowId) {
  await chrome.tabs.update(tabId, { active: true });
  if (windowId) {
    await chrome.windows.update(windowId, { focused: true });
  }
}

// ============== 注入式固定标签页弹窗（方案 B） ==============

/**
 * 判断 URL 是否为内容脚本无法注入的受限页面
 * @param {string} url - 页面 URL
 * @returns {boolean}
 */
function isRestrictedPageForOverlay(url) {
  if (!url) return true;
  const restrictedPrefixes = [
    'chrome://', 'chrome-extension://', 'edge://', 'about:',
    'view-source:', 'devtools:', 'https://chrome.google.com/webstore',
    'https://chromewebstore.google.com', 'https://microsoftedge.microsoft.com/addons'
  ];
  return restrictedPrefixes.some(prefix => url.startsWith(prefix));
}

// 广播关闭所有已注入的 overlay（方案 B 自绘弹窗）
// 触发时机：主 popup（Ctrl+Q/action）弹出前。overlay 是注入在网页 DOM 里的，
// 网页窗口不会 blur，无法靠失焦自动关闭，必须由 background 显式通知各 tab 的 overlay 关闭。
async function broadcastCloseOverlay() {
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'mtsCloseOverlay' });
      } catch (e) { /* 该 tab 无 overlay/无 listener，忽略 */ }
    }
  } catch (e) {
    console.info('[broadcastCloseOverlay] error:', e && e.message);
  }
}

/**
 * 打开固定标签页 UI（双模式）
 * 优先向当前活动标签页注入自绘居中弹窗（无系统标题栏、宽度可控）；
 * 受限页面或注入失败时降级为独立 popup 窗口（原有 pinned-list.html 方案）。
 */
async function openPinnedTabsUI() {
  // 【2.3.8.14 改用独立窗口】放弃注入式 overlay：它被 action popup 扣住键盘焦点的问题
  // 在扩展 API 层面无解（windows.update/tabs.update 只能激活窗口/tab，无法把 document 级焦点
  // 从浏览器工具栏还给网页）。独立 popup 窗口（pinned-list.html）是真正的浏览器窗口，
  // 有独立文档焦点，Alt+Q 的 action popup 关掉后不会扣住它，搜索框 focus() 是真实生效的。

  // 若独立窗口已开着（如 Alt+E → Alt+Q → Alt+E 的第二次）：激活它并把焦点设回搜索框，
  // 而不是关掉窗口——用户反复按 Alt+E 的意图是"打开并聚焦搜索"，不是 toggle 关闭。
  try {
    const stored = await chrome.storage.local.get('pinnedTabsWindowId');
    const existingId = stored && stored.pinnedTabsWindowId;
    if (typeof existingId === 'number') {
      let existing = null;
      try { existing = await chrome.windows.get(existingId); } catch (e) {}
      if (existing) {
        try { await chrome.windows.update(existingId, { focused: true }); } catch (e) {}
        // 通知窗口内的 pinned-list 页面把焦点设回搜索框。
        // 多时机通知：窗口刚激活时立刻 focus 可能被浏览器忽略，延迟补两次。
        const refocus = function () {
          try {
            chrome.tabs.query({ windowId: existingId }, function (tabs) {
              if (tabs && tabs.length) {
                chrome.tabs.sendMessage(tabs[0].id, { action: 'mtsFocusPinnedSearch' }, function () {});
              }
            });
          } catch (e) {}
        };
        refocus();
        setTimeout(refocus, 120);
        setTimeout(refocus, 350);
        return;
      }
      // 窗口已不存在，清理陈旧 id 后新建
      await chrome.storage.local.remove('pinnedTabsWindowId');
    }
  } catch (e) {}

  await openPinnedTabsWindow();
}

/**
 * 打开独立 popup 窗口（原有方案，作为降级路径保留）
 */
async function openPinnedTabsWindow() {
  const windowWidth = PINNED_TABS_CONFIG?.WINDOW_WIDTH || 400;
  const windowHeight = PINNED_TABS_CONFIG?.WINDOW_HEIGHT || 600;
  let screenWidth = 1920, screenHeight = 1080;

  try {
    const displays = await chrome.system.display.getInfo();
    if (displays?.length > 0) {
      const primaryDisplay = displays.find(d => d.isPrimary) || displays[0];
      screenWidth = primaryDisplay.workArea.width || 1920;
      screenHeight = primaryDisplay.workArea.height || 1080;
    }
  } catch (error) {}

  const newWindow = await chrome.windows.create({
    url: chrome.runtime.getURL('html/pinned-list.html'),
    type: 'popup',
    width: windowWidth,
    height: windowHeight,
    left: Math.round((screenWidth - windowWidth) / 2),
    top: Math.round((screenHeight - windowHeight) / 2)
  });

  await chrome.storage.local.set({ pinnedTabsWindowId: newWindow.id });
}

/**
 * 校验并执行「长期固定」/「取消长期固定」
 * 纯本地化：移除邮箱验证/体验期/VIP 判定，仅保留本地上限检查。
 * @param {string} url - 固定 tab 的 URL
 * @param {number} [tabId] - 固定 tab 的 tabId（可能为 undefined）
 * @param {boolean} isCurrentlyLongTermPinned - 当前是否已长期固定
 * @returns {Promise<{allowed:boolean, stop?:{toast:string}, applyToggle?:Function}>}
 */
async function resolveLongTermToggle(url, tabId, isCurrentlyLongTermPinned) {
  // 读取当前固定列表，找到目标条目
  const result = await chrome.storage.local.get('pinnedTabs');
  const pinnedTabs = result.pinnedTabs || [];
  const currentTab = pinnedTabs.find(t =>
    (url && t.url === url) || (tabId !== undefined && t.tabId === tabId)
  );

  // 额度检查与切换动作（在满足条件时执行）
  const makeApplier = (next) => async () => {
    const now = new Date().toISOString();
    // 写库前重新读取最新 pinnedTabs，缩小并发竞态窗口
    const freshResult = await chrome.storage.local.get('pinnedTabs');
    const freshTabs = freshResult.pinnedTabs || [];
    const updated = freshTabs.map(t => {
      if ((url && t.url === url) || (tabId !== undefined && t.tabId === tabId)) {
        return { ...t, isLongTermPinned: next, longTermPinnedAt: next ? now : null };
      }
      return t;
    });
    await chrome.storage.local.set({ pinnedTabs: updated });
  };
  const applySet = makeApplier(true);
  const applyCancel = makeApplier(false);

  // 仅做数量上限判定（本地常量）
  const limit = FEATURE_LIMITS.longTermPinned;
  const longTermCount = pinnedTabs.filter(t => t.isLongTermPinned).length;
  if (!isCurrentlyLongTermPinned && limit !== -1 && longTermCount >= limit) {
    return {
      allowed: false,
      stop: {
        toast: i18n.getMessage('pinnedTabsLimit', limit.toString()) || `长期固定标签页数量已达上限（最多${limit}个）`
      }
    };
  }

  return { allowed: true, applyToggle: isCurrentlyLongTermPinned ? applyCancel : applySet };
}

/**
 * 处理注入式弹窗的 tab 操作（closeTab / refreshTab / syncLongTerm）
 * @param {Object} message - 消息
 * @param {Function} sendResponse - 响应回调
 */
async function handlePinnedOverlayAction(message, sendResponse) {
  try {
    switch (message.op) {
      case 'closeTab': {
        const { tabId, tabUrl, isLongTermPinned } = message;
        let closed = false;
        if (tabId != null) {
          try {
            await chrome.tabs.get(tabId);
            await chrome.tabs.remove(tabId);
            closed = true;
          } catch (e) { /* tabId 无效 */ }
        }
        if (!closed && tabUrl) {
          const allTabs = await chrome.tabs.query({});
          const matches = allTabs.filter(t => t.url === tabUrl);
          if (matches.length > 0) {
            await chrome.tabs.remove(matches[0].id);
            closed = true;
          }
        }
        // 非长期固定的 tab：从列表中移除
        if (!isLongTermPinned) {
          const result = await chrome.storage.local.get('pinnedTabs');
          const pinnedTabs = (result.pinnedTabs || []).filter(t =>
            !((tabUrl && t.url === tabUrl) || (tabId != null && t.tabId === tabId))
          );
          await chrome.storage.local.set({ pinnedTabs });
        }
        sendResponse({ success: closed || isLongTermPinned });
        break;
      }

      case 'refreshTab': {
        try {
          await chrome.tabs.reload(message.tabId);
          sendResponse({ success: true });
        } catch (e) {
          sendResponse({ success: false, error: e.message });
        }
        break;
      }

      case 'syncLongTerm': {
        // 纯本地化：直接更新本地 pinnedTabs 的长期固定标记
        try {
          const result = await chrome.storage.local.get('pinnedTabs');
          const pinnedTabs = result.pinnedTabs || [];
          const updated = pinnedTabs.map(t => {
            if ((message.url && t.url === message.url) || (message.tabId != null && t.tabId === message.tabId)) {
              return { ...t, isLongTermPinned: message.isLongTermPinned, longTermPinnedAt: message.longTermPinnedAt || (message.isLongTermPinned ? new Date().toISOString() : null) };
            }
            return t;
          });
          await chrome.storage.local.set({ pinnedTabs: updated });
          sendResponse({ success: true });
        } catch (e) {
          sendResponse({ success: false, error: e.message });
        }
        break;
      }

      case 'toggleLongTerm': {
        // 完整复刻 pinned-list.js handleLongTermPinnedClick 的校验链后再执行切换。
        // 校验在 background 进行，因为 content script 无法访问这些服务层。
        const { tabId, url, isCurrentlyLongTermPinned } = message;
        try {
          const { allowed, stop, applyToggle } = await resolveLongTermToggle(url, tabId, isCurrentlyLongTermPinned);
          if (!allowed) {
            sendResponse({ success: false, blocked: true, toast: stop.toast });
            break;
          }
          await applyToggle();
          sendResponse({ success: true, toggleApplied: true });
        } catch (e) {
          console.error('[background] toggleLongTerm error:', e);
          sendResponse({ success: false, error: e.message });
        }
        break;
      }

      case 'syncTabOrder': {
        try {
          // 按新顺序重排服务器侧固定列表（全量 url 顺序）
          const result = await chrome.storage.local.get('pinnedTabs');
          const pinnedTabs = result.pinnedTabs || [];
          const urlSet = new Set(message.urls || []);
          const ordered = [];
          for (const url of message.urls || []) {
            const tab = pinnedTabs.find(t => t.url === url);
            if (tab) ordered.push(tab);
          }
          // 兜底：不在 urls 里的（新增未同步的）追加到末尾，避免丢数据
          for (const t of pinnedTabs) {
            if (!urlSet.has(t.url)) ordered.push(t);
          }
          if (ordered.length === pinnedTabs.length) {
            // 写入 sortOrder（索引即手动顺序），使后续同步合并能优先按此保序
            const withOrder = ordered.map((t, i) => ({ ...t, sortOrder: i }));
            await chrome.storage.local.set({ pinnedTabs: withOrder });
          }
          // 服务器同步：逐条 updateTab 队列成本高，v1 仅本地重排；
          // 服务器 API 不存 order 字段，跨设备顺序不同步；本地顺序靠 sortOrder 保住
          sendResponse({ success: true, reordered: ordered.length === pinnedTabs.length });
        } catch (e) {
          sendResponse({ success: false, error: e.message });
        }
        break;
      }

      default:
        sendResponse({ success: false, error: 'unknown op: ' + message.op });
    }
  } catch (error) {
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * 更新 pinned-list 中 tab 的 URL、tabId 和 title
 * @param {string} oldUrl - 旧的 URL（用于查找 tab）
 * @param {string} newUrl - 新的 URL
 * @param {number} newTabId - 新的 tabId
 * @param {string} [newTitle] - 新的标题（可选）
 */
async function updatePinnedTabUrlAndId(oldUrl, newUrl, newTabId, newTitle) {
  if (!oldUrl || !newUrl || newTabId === undefined || newTabId === null) {
    console.error('[background] updatePinnedTabUrlAndId: invalid params', { oldUrl, newUrl, newTabId });
    return;
  }

  // 如果 URL 没变，只更新 tabId 和 title
  if (oldUrl === newUrl) {
    await updatePinnedTabId(oldUrl, newTabId);
    return;
  }

  const result = await chrome.storage.local.get('pinnedTabs');
  const pinnedTabs = result.pinnedTabs || [];

  let updated = false;
  let updatedTab = null;
  const updatedTabs = pinnedTabs.map(t => {
    if (!updated && t.url === oldUrl) {
      updated = true;
      updatedTab = { ...t, url: newUrl, tabId: newTabId };
      if (newTitle) {
        updatedTab.title = newTitle;
      }
      return updatedTab;
    }
    return t;
  });

  if (updated) {
    await chrome.storage.local.set({ pinnedTabs: updatedTabs });
  }
}

/**
 * 仅更新 pinned-list 中 tab 的 tabId
 * @param {string} targetUrl - 目标 URL（用于查找 tab）
 * @param {number} newTabId - 新的 tabId
 */
async function updatePinnedTabId(targetUrl, newTabId) {
  if (!targetUrl || newTabId === undefined || newTabId === null) {
    console.error('[background] updatePinnedTabId: invalid params', { targetUrl, newTabId });
    return;
  }

  const result = await chrome.storage.local.get('pinnedTabs');
  const pinnedTabs = result.pinnedTabs || [];

  let updated = false;
  const updatedTabs = pinnedTabs.map(t => {
    if (!updated && t.url === targetUrl) {
      updated = true;
      return { ...t, tabId: newTabId };
    }
    return t;
  });

  if (updated) {
    await chrome.storage.local.set({ pinnedTabs: updatedTabs });
  }
}

chrome.runtime.onInstalled.addListener(async (details) => {
  const { reason } = details;
  if (reason === 'install') {
    console.log('[TabSearch] Extension newly installed');
    await clearAllStorage();
  } else if (reason === 'update') {
    console.log('[TabSearch] Extension updated');
  }
  await initializeAll();
});

chrome.runtime.onStartup.addListener(async () => {
  await initializeAll();
});

async function initializeAll() {
  try {
    await i18n.initialize();
    await initializeState();
  } catch (error) {
    console.error('[Background] Failed to initialize:', error);
  }
}

async function clearAllStorage() {
  try {
    await chrome.storage.local.clear();
  } catch (error) {
    console.error('[Background] Failed to clear storage:', error);
  }
}
