/**
 * 备份/恢复服务
 * 负责导出/导入用户本地数据（pinnedTabs 等），支持覆盖与合并两种导入策略。
 * 纯本地，无任何服务端依赖。
 */

import { BACKUP_VERSION, FEATURE_LIMITS } from '../config.js';

// 备份涉及的 storage key 清单
export const BACKUP_KEYS = ['pinnedTabs', 'searchMatchMode', 'language', 'theme'];

class BackupService {
  constructor() {
    this.appId = 'my-tab-search';
  }

  /**
   * 生成带时间戳的文件名：mytabsearch-backup-YYYYMMDD-HHmmss.json
   * @returns {string}
   */
  buildFilename() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const ts =
      `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    return `mytabsearch-backup-${ts}.json`;
  }

  /**
   * 收集当前本地数据，组装备份对象
   * @returns {Promise<{version, exportedAt, app, data}>}
   */
  async collectData() {
    const stored = await chrome.storage.local.get(BACKUP_KEYS);
    return {
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      app: this.appId,
      data: {
        pinnedTabs: Array.isArray(stored.pinnedTabs) ? stored.pinnedTabs : [],
        searchMatchMode: stored.searchMatchMode || '1',
        language: stored.language || '',
        theme: stored.theme || ''
      }
    };
  }

  /**
   * 导出备份到用户下载目录
   * @returns {Promise<{success: boolean, filename?: string, error?: string}>}
   */
  async exportBackup() {
    try {
      const backup = await this.collectData();
      const json = JSON.stringify(backup, null, 2);
      const dataUrl = 'data:application/json;charset=utf-8,' + encodeURIComponent(json);
      const filename = this.buildFilename();

      if (typeof chrome.downloads === 'undefined') {
        // 无 downloads 权限：降级为复制到剪贴板
        await navigator.clipboard.writeText(json);
        return { success: true, fallback: 'clipboard', filename };
      }

      await chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
      return { success: true, filename };
    } catch (error) {
      console.error('[Backup] Export failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * 校验备份文件结构是否合法
   * @param {object} backup - 解析后的 JSON
   * @returns {{valid: boolean, reason?: string}}
   */
  validate(backup) {
    if (!backup || typeof backup !== 'object') {
      return { valid: false, reason: '备份文件内容为空或格式错误' };
    }
    if (backup.app !== this.appId) {
      return { valid: false, reason: '不是 my-tab-search 的备份文件' };
    }
    if (backup.version !== BACKUP_VERSION) {
      return { valid: false, reason: `备份版本不受支持（当前支持 v${BACKUP_VERSION}）` };
    }
    if (backup.data && !Array.isArray(backup.data.pinnedTabs)) {
      return { valid: false, reason: '备份数据缺少有效的 pinnedTabs 列表' };
    }
    return { valid: true };
  }

  /**
   * 执行导入
   * @param {object} backup - 已校验的备份对象
   * @param {'overwrite'|'merge'} strategy - 导入策略
   * @returns {Promise<{success: boolean, strategy: string, added?: number, error?: string}>}
   */
  async importBackup(backup, strategy) {
    try {
      const data = backup.data || {};
      if (strategy === 'merge') {
        return await this.mergeImport(data);
      }
      // 默认覆盖
      return await this.overwriteImport(data);
    } catch (error) {
      console.error('[Backup] Import failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * 覆盖导入：整体替换本地数据
   */
  async overwriteImport(data) {
    // 覆盖导入同样截断到 FEATURE_LIMITS.pinnedTabs，与 merge 上限保持一致性
    let pinnedTabs = Array.isArray(data.pinnedTabs) ? data.pinnedTabs : [];
    const maxPinned = FEATURE_LIMITS.pinnedTabs;
    if (maxPinned !== -1 && pinnedTabs.length > maxPinned) {
      pinnedTabs = pinnedTabs.slice(0, maxPinned);
    }
    const writeObj = {
      pinnedTabs,
      searchMatchMode: data.searchMatchMode || '1'
    };
    if (data.language) writeObj.language = data.language;
    if (data.theme) writeObj.theme = data.theme;
    await chrome.storage.local.set(writeObj);
    return { success: true, strategy: 'overwrite' };
  }

  /**
   * 合并导入：pinnedTabs 以 URL 为主键增量合并，偏好设置以备份为准
   */
  async mergeImport(data) {
    // 读取本地现有 pinnedTabs
    const result = await chrome.storage.local.get(['pinnedTabs']);
    const localTabs = Array.isArray(result.pinnedTabs) ? result.pinnedTabs : [];
    const localMap = new Map(localTabs.map(t => [t.url, t]));

    let added = 0;
    const backupTabs = Array.isArray(data.pinnedTabs) ? data.pinnedTabs : [];
    const maxPinned = FEATURE_LIMITS.pinnedTabs;

    for (const serverTab of backupTabs) {
      const localTab = localMap.get(serverTab.url);
      if (!localTab) {
        // 本地没有 → 追加
        localMap.set(serverTab.url, {
          ...serverTab,
          tabId: serverTab.tabId,
          isLongTermPinned: !!serverTab.isLongTermPinned,
          longTermPinnedAt: serverTab.longTermPinnedAt || null
        });
        added++;
      } else {
        // 双方都有 → 保留较新一方，长期固定标记取"任一为 true"
        const localTime = new Date(localTab.longTermPinnedAt || localTab.pinnedAt || 0).getTime();
        const serverTime = new Date(serverTab.longTermPinnedAt || serverTab.pinnedAt || 0).getTime();
        let merged = localTime >= serverTime ? { ...localTab } : { ...serverTab, tabId: localTab.tabId };
        if (serverTab.isLongTermPinned || localTab.isLongTermPinned) {
          merged.isLongTermPinned = true;
          merged.longTermPinnedAt = (localTime >= serverTime ? localTab : serverTab).longTermPinnedAt || null;
        } else {
          merged.isLongTermPinned = false;
          merged.longTermPinnedAt = null;
        }
        localMap.set(serverTab.url, merged);
      }
    }

    // 重算有序、截断到上限
    let mergedArr = Array.from(localMap.values());
    mergedArr.sort((a, b) => {
      const hasA = a.sortOrder !== undefined;
      const hasB = b.sortOrder !== undefined;
      if (hasA && hasB) return a.sortOrder - b.sortOrder;
      if (hasA) return -1;
      if (hasB) return 1;
      return new Date(a.pinnedAt || 0) - new Date(b.pinnedAt || 0);
    });
    if (maxPinned !== -1 && mergedArr.length > maxPinned) {
      mergedArr = mergedArr.slice(0, maxPinned);
    }
    mergedArr = mergedArr.map((t, i) => ({ ...t, sortOrder: i }));

    const writeObj = {
      pinnedTabs: mergedArr,
      searchMatchMode: data.searchMatchMode || (await chrome.storage.local.get('searchMatchMode')).searchMatchMode || '1'
    };
    if (data.language) writeObj.language = data.language;
    if (data.theme) writeObj.theme = data.theme;
    await chrome.storage.local.set(writeObj);

    return { success: true, strategy: 'merge', added };
  }

  /**
   * 判断本地是否已有数据（用于导入分流）
   * @returns {Promise<boolean>}
   */
  async hasLocalData() {
    const result = await chrome.storage.local.get(['pinnedTabs', 'searchMatchMode']);
    return Array.isArray(result.pinnedTabs) && result.pinnedTabs.length > 0;
  }
}

const backupService = new BackupService();
export default backupService;