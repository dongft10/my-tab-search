# my-tab-search 纯本地化改造方案设计（Local-First Migration）· 定稿版

> 状态：**定稿，待评审通过后进入实施**
> 基线：`main` 分支 `b66af70`（本地与 origin/main 一致）
> 目标：移除后端依赖与用户注册登录，全部数据落在本机 `chrome.storage.local`，提供本地导出/导入备份。
> 本次为**设计文档定稿**，未改动任何业务代码（仅新增本文件）。

---

## 0. 已确认决策（董总拍板）

| # | 决策点 | 结论 |
|---|--------|------|
| 1 | 商业化 / VIP / 体验期 | **彻底取消**，定位免费本地工具。删除 trial / vip 全部逻辑与 UI。 |
| 2 | `contentSearch` / `searchHistory` | **完全放开**，本地不设限（`-1`）。 |
| 3 | 备份文件名格式 | 确认：`mytabsearch-backup-YYYYMMDD-HHmmss.json`。 |
| 4 | 导入策略 | **分流 + 三选**：全新安装（无本地 `pinnedTabs`）→ 直接覆盖；已有数据 → 弹窗让用户选「完全覆盖 / 合并 / 取消」。（详 §5.3、§5.4） |
| 5 | 备份历史管理 | **不管理份数**。命名含年月日时分秒（`YYYYMMDD-HHmmss`），手动导出天然不重名，无需保留策略。 |

---

## 1. 目标与范围

### 1.1 目标
1. **移除用户注册登录**：静默注册、邮箱验证、OAuth(Google/Microsoft)、JWT、token 刷新、登出。
2. **移除后端同步链路**：跨设备 pinned-tabs 同步、同步队列、VIP/体验期判定、功能限制服务端拉取。
3. **数据本地化**：全部长期数据落 `chrome.storage.local`（本机磁盘）。
4. **备份能力**：导出备份 JSON 到用户磁盘 + 导入恢复，覆盖"卸载重装数据找回"。
5. **上限本地常量**：固定 100 条等，不再依赖服务端。

### 1.2 非目标
- 不做跨设备同步。
- 不做多账号 / 设备管理。
- 保留全部纯本地功能：tab 搜索、切换、固定、长期固定、拼音/子序列匹配、明暗主题。

---

## 2. 现状盘点（基于 main 实测）

### 2.1 好消息：业务数据本就在本地
| 数据 | key | 位置 |
|------|-----|------|
| 固定标签 | `pinnedTabs` | `storage.local` ✓ |
| 搜索匹配模式 | `searchMatchMode` | `storage.local` ✓ |
| 主题 | `theme` | `localStorage` ✓ |
| 语言 | `language` | **`storage.sync` ⚠️ 需迁移** |
| 用户身份 / VIP / 体验期 / featureLimits | `userId`/`vipStatus`/`trialStatus`/`featureLimits` 等 | `storage.local`，认证产物，删除 |

> **核心结论**：改造 = **拆后链路 + 上限本地化 + 语言收敛**，业务数据零迁移。

### 2.2 待删除的后端耦合服务
| 文件 | 职责 |
|------|------|
| `js/services/auth.service.js` | 认证全流程 |
| `js/services/trial.service.js` | 体验期 |
| `js/services/vip.service.js` | VIP 状态 |
| `js/services/feature-limit.service.js` | 权限/上限（服务端拉取） |
| `js/services/pinned-tabs-sync.service.js` | 跨设备同步 |
| `js/services/sync-queue.service.js` / `.core.js` / `.common.js` | 同步队列 |
| `js/services/device.service.js` | 设备管理 |
| `js/api/auth.js` / `client.js` / `client-enhanced.js` | API 客户端 |
| `js/oauth-config.js` | OAuth 配置 |

### 2.3 前端 HTML 层耦合（settings.html 实测）
- `#account-section` 账户信息卡片（头像 / 邮箱 / VIP 徽章）
- 登录 / 注册按钮 `#btn-login`、退出登录 `#btn-logout`
- `#vip-status` VIP 状态区、`#trial-status` 体验期状态区、`#btn-extend-trial` 延展按钮
- `#login-modal` 登录弹窗（邮箱验证码 / OAuth 两套）
- **全部移除**，改造为"本地偏好 + 数据备份"两个设置区。

---

## 3. 目标架构

```
本机磁盘
└── chrome.storage.local
    ├── pinnedTabs          # 固定标签主数据
    ├── searchMatchMode     # 搜索匹配模式
    ├── language            # 语言（sync→local 收敛）
    ├── settings            # 其余用户偏好收敛
    └── 运行时状态(curTabId/preTabId/tabHistory/helpTourCompleted…)
         └─ 手动导出 → mytabsearch-backup-YYYYMMDD-HHmmss.json
```

### 3.1 Storage Key 规划
| Key | 类型 | 说明 |
|-----|------|------|
| `pinnedTabs` | Array | 固定标签主数据 |
| `searchMatchMode` | String | 搜索模式，默认 `'1'` |
| `language` | String | 迁移到 local |
| `theme` | String | 保留 localStorage |
| `settings` | Object（可选） | 新偏好统一收敛 |
| `helpTourCompleted` | Bool | 引导标记 |

---

## 4. 功能限制本地化

删除 feature-limit.service 后，在 `js/config.js` 定义常量：
```js
export const FEATURE_LIMITS = {
  pinnedTabs: 100,      // 固定标签
  longTermPinned: 100,  // 长期固定
  searchHistory: -1,    // 不设限
  contentSearch: -1,    // 放开
  theme: 1,             // 允许切换
};
```
- `pinned-tabs.service.js` 的 `addPinnedTab` / `setLongTermPinned` 上限判定改为读常量。
- `background.js` 的 `resolveLongTermToggle()` 移除邮箱验证/体验期/VIP 分支，仅保留数量上限。

---

## 5. 导出 / 导入备份设计

### 5.1 文件格式（versioned JSON）
```json
{
  "version": 1,
  "exportedAt": "2026-12-06T23:10:00.000Z",
  "app": "my-tab-search",
  "data": {
    "pinnedTabs": [ { "tabId": 123, "url": "…", "title": "…", "pinnedAt": "…", "isLongTermPinned": true, "longTermPinnedAt": "…", "sortOrder": 0 } ],
    "searchMatchMode": "1",
    "language": "zh_CN",
    "theme": "dark",
    "settings": {}
  }
}
```

### 5.2 导出流程（手动触发）
1. 用户点「导出备份」。
2. 读取上述各 key，组装 versioned JSON。
3. `chrome.downloads.download({ url: dataUrl, filename: mytabsearch-backup-${YYYYMMDD-HHmmss}.json })` 落用户磁盘。
4. 成功 toast。
> 命名含秒 → 手动导出天然不冲突，**无需版本管理**（决策 5）。

### 5.3 导入流程（分流 + 三选交互 · 决策 4）
1. 用户点「导入恢复」→ `<input type=file>` 选 JSON。
2. 读取文件 → 校验 `app==='my-tab-search'` 且 `version` 支持。
3. **分流**：
   - 若本地**无 `pinnedTabs`（全新/未使用）** → 直接整体写入，静默完成。
   - 若本地**已有数据** → 弹确认框，提供**三选项**：
     - **「完全覆盖」**：以备份文件整体替换本地 `pinnedTabs` 等数据，不可撤销。
     - **「合并」**：按 §5.4 合并策略，将备份与本地数据融合。
     - **「取消」**：放弃本次导入，本地数据不改变。
4. 用户选择后执行对应策略；版本迁移 `version:1` 按字段直接映射。
5. 完成后通知刷新/重建，并 toast 本次结果（覆盖/合并/取消）。

### 5.4 合并策略（新增）
- 以 **URL 作为合并主键**（`pinnedTabs` 每项含 `url`，与现有 sync 的 merge 逻辑一致）。
- 逐项处理备份数据：
  - 备份中**本地没有的 URL** → 追加到本地列表尾部（`sortOrder` 置为本地最大 +1）。
  - **双方都有**的 URL → 保留 `longTermPinnedAt` / `pinnedAt` **较新**的一方，并保留较新的 `title`/`url`；长期固定标记（`isLongTermPinned`）取"任一为 true 则为 true"。
  - 本地独有项 → 原样保留，不受影响。
- 合并后重新计算 `sortOrder` 保证顺序稳定；整体条目仍受 `FEATURE_LIMITS.pinnedTabs`（100 条）上限约束，若超出在合并结果中提示并可截断（保留最新 100 条）。
- `searchMatchMode` / `language` / `theme`：**以备份文件为准**（合并仅针对主数据 pinnedTabs，偏好设置采用"覆盖"语义）。

> 说明：合并是"以备份为增量注入 + 冲突取新 + 本地保留"，避免覆盖丢失本地后加的新标签。

### 5.5 容错
- 文件损坏/结构不符 → 报错中止，**不触碰现有数据**。
- 无 downloads 权限降级：复制到剪贴板 / 提示手动保存。
- 合并后如需截断到 100 条，二次确认后再执行。

---

## 6. 数据迁移与兼容
- 老用户 `pinnedTabs` 已存在、格式不变 → **零数据迁移**。
- `language`：启动时若 sync 有值而 local 无 → 搬迁到 local，删除 sync（一次性）。
- 卸载 → 数据丢；靠「导出备份」承载"找回"。Settings 显著提示定期备份。

---

## 7. 改动清单

### 7.1 删除文件（9 服务 + 3 API + oauth 配置 + sync-queue 3 个）
见 §2.2 表 + `oauth-config.js`。

### 7.2 删除/改造 HTML（settings.html / popup.html / index.html / about.html）
- **settings.html**：删 `#account-section`、`#btn-login`、`#btn-logout`、`#vip-status`、`#trial-status`、`#btn-extend-trial`、整个 `#login-modal`。新增「数据备份」区（导出/导入按钮 + 说明）。
- 其余页面若有登录/升级引导 DOM 一并清理。

### 7.3 改造 JS
- `js/config.js`：删 API 配置，增 `FEATURE_LIMITS`、`BACKUP_VERSION=1`。
- `js/background.js`：移除 auth/trial/vip/sync 初始化、`performSilentRegistration()`/`periodicTokenRefresh()`/`alarms tokenRefresh`/`initializeSyncQueue()`；`resolveLongTermToggle` 改本地上限。
- `js/settings.js`：删登录/账号/邮箱/体验期/VIP 逻辑；新增导出/导入调用。
- `js/pinned-tabs.service.js`：上限用常量。
- `js/index.js` / `js/popup.js` / `js/pinned-list.js` / `js/about.js`：清理耦合。
- `js/i18n.js`（及 background 内 i18n）：`storage.sync` → `storage.local`（含一次性搬迁）。

### 7.4 新增文件
- `js/services/backup.service.js`：导出/导入/校验/版本。
- `js/services/preferences.service.js`：统一设置存取（language/searchMode/theme）。

### 7.5 manifest.json
- 移除 `identity` optional 权限、后端 `host_permissions`。
- **新增 `downloads` 权限**。
- （可选）收窄 `web_accessible_resources`。

### 7.6 文案（_locales）
- 增：备份/导入/导出/覆盖确认等。
- 删：登录/注册/邮箱验证/VIP/体验期相关文案。

---

## 8. 风险与权衡
| 风险 | 影响 | 应对 |
|------|------|------|
| 卸载/清浏览器数据丢数据 | 高 | 导出备份 + settings 醒目提示 |
| sync.language 遗留 | 低 | 启动一次性搬迁 |
| 无商业化路径 | 业务 | 本版免费本地工具，已确认 |
| API 引用残留 | 中 | 删服务后全仓 grep 清理 |
| downloads 权限审批 | 低 | MV3 标准权限，Chrome/Edge 均支持 |

---

## 9. 实施阶段
1. **P1 阻断后端**：删 API/服务，background 去注册/token/同步，manifest 去后端权限。验证零后端请求。
2. **P2 上限本地化**：feature-limit→常量，删 trial/vip。
3. **P3 设置收敛**：language sync→local。
4. **P4 备份能力**：backup.service + Settings 导出/导入。
5. **P5 UI/文案**：去登录/升级入口，补备份提示。
6. **回归**：`node build.config.js --env=prod --keep-key`（本地测试构建）通过 + 全功能回归（dev/qa 环境已随后端一并移除）。

---

## 10. 下一步
- 依据本定稿按 **P1→P5** 分阶段编码实施。
- 每阶段可独立验证，建议先出 P1 阻断后端 + 冒烟。