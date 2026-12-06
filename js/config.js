/**
 * 扩展配置文件
 * 集中管理所有可配置项
 *
 * == 纯本地化改造 ==
 * 已移除全部后端/API/OAuth 配置（config 不再依赖任何服务端）。
 * 保留：ENV_TYPE（环境徽章）、PINNED_TABS_CONFIG（窗口尺寸）。
 * 新增：FEATURE_LIMITS（功能上限本地常量）、BACKUP_VERSION（备份文件版本）。
 * 语言偏好已收敛到 chrome.storage.local。
 */

// 环境配置（仅用于 popup 环境徽章显示）
export const ENV_TYPE = globalThis.ENV_TYPE || 'dev';

export const PINNED_TABS_CONFIG = {
  MAX_PINNED_TABS: 100,
  WINDOW_WIDTH: 516, // 与 popup 弹窗 body 500px 视觉一致（+16px 窗口边框）
  WINDOW_HEIGHT: 800
};

export const SEARCH_CONFIG = {
  DEBOUNCE_DELAY: 150,
  MAX_RESULTS: 100
};

export const UI_CONFIG = {
  TOAST_DURATION: 3000,
  SCROLL_ANIMATION_DURATION: 100
};

/**
 * 功能上限（本地常量，替代原 feature-limit 服务端拉取）
 * -1 表示不设限；>0 表示上限个数；0 表示不开放。
 */
export const FEATURE_LIMITS = {
  pinnedTabs: 100,      // 固定标签上限
  longTermPinned: 100,  // 长期固定标签上限
  searchHistory: -1,    // 不设限
  contentSearch: -1,    // 完全放开
  theme: 1              // 允许切换主题
};

/**
 * 备份文件 schema 版本（backup.service 读取/写入时校验）
 */
export const BACKUP_VERSION = 1;

export default {
  PINNED_TABS_CONFIG,
  SEARCH_CONFIG,
  UI_CONFIG,
  FEATURE_LIMITS,
  BACKUP_VERSION,
  ENV_TYPE
};