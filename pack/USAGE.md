# 打包脚本使用说明

本地优先(Local-First)方案：扩展无后端依赖，数据全部存于本地。

## 📦 三个打包脚本

### 1. pack_prod.bat - Chrome Web Store 正式发布（压缩）
**用途**：打包去除 manifest key 的正式发布包，扩展 ID 由商店分配。

**使用方法**：
- 双击 `pack\pack_prod.bat`
- 或在命令行运行：`.\pack\pack_prod.bat`

**特点**：
- ✅ 移除 manifest key（CWS 正式发布，商店分配稳定 ID）
- ✅ 压缩所有 JS / CSS 文件
- ✅ 生成 CRX 和 ZIP 文件

---

### 2. pack_pre_prod.bat - 预发布 / 本地测试（压缩，保留扩展 ID）
**用途**：与正式版相同，但**保留 manifest key**，使扩展 ID 保持稳定，
适合商店上架前在本机实测、校验快捷键与数据迁移（不依赖已删除的后端）。

**使用方法**：
- 双击 `pack\pack_pre_prod.bat`
- 或在命令行运行：`.\pack\pack_pre_prod.bat`

**特点**：
- ✅ 保留 manifest key（扩展 ID 稳定）
- ✅ 压缩所有 JS / CSS 文件
- ✅ 生成 CRX 和 ZIP 文件

---

### 3. pack_edge_prod.bat - Microsoft Edge Add-ons 发布（压缩）
**用途**：使用与主 manifest 同步的 `manifest.edge.json`（无后端权限）打包，
用于 Edge Add-ons 上架。

**使用方法**：
- 双击 `pack\pack_edge_prod.bat`
- 或在命令行运行：`.\pack\pack_edge_prod.bat`

**特点**：
- ✅ 自动同步版本号到 edge / package 文件
- ✅ 应用 Edge 专用 manifest（已对齐本地化）
- ✅ 生成 ZIP 文件

---

## 🎯 推荐使用方式

### Windows 用户（推荐）
双击批处理文件即可：
- 🚀 **CWS 正式发布** → `pack_prod.bat`
- 🧪 **上架前本地实测** → `pack_pre_prod.bat`（扩展 ID 稳定）
- 🌐 **Edge 上架** → `pack_edge_prod.bat`

### 手动命令（等价）
```bash
# CWS 正式发布（去 key）
npm run build && npm run package

# 预发布本地测试（留 key，扩展 ID 稳定）
node build.config.js --env=prod --keep-key && npm run package

# Edge 发布
npm run sync-version && npm run build && copy manifest.edge.json pack\out\build\manifest.json && npm run package
```

---

## 📂 输出文件

打包完成后，输出文件在 `pack/out/` 目录：
- `my-tab-search-v{version}.crx` - 用于本地安装
- `my-tab-search-v{version}.zip` - 用于商店发布

---

## ⚠️ 注意事项

1. **PEM 密钥文件**：需要将 `my-tab-search.pem` 文件放置在项目根目录或 pack 目录
2. **Node.js**：确保已安装 Node.js
3. **依赖安装**：首次运行会自动安装依赖
4. **权限提示**：扩展使用 `downloads` 权限用于备份导出，使用本地固定数据无需任何后端请求

---

## 🔍 三个脚本对比

| 特征 | pack_prod | pack_pre_prod | pack_edge_prod |
|------|-----------|---------------|----------------|
| 目标商店 | Chrome Web Store | 本地测试/预发布 | Edge Add-ons |
| manifest key | 移除 | 保留（ID稳定） | 使用 edge manifest |
| 压缩 | ✅ | ✅ | ✅ |
| 后端依赖 | 无 | 无 | 无 |
| 用法场景 | 正式上架 | 上架前实测 | Edge 上架 |