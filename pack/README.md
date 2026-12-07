# 打包说明

本目录包含用于打包 Chrome 扩展的相关工具和文件。

## 快速开始

要打包 Chrome 扩展程序，请执行以下步骤：

1. 确保已安装 Node.js
2. （可选）如需生成 CRX 格式，安装 crx 工具：

```bash
npm install -g crx
```

3. 在项目根目录下运行以下命令：

```bash
npm install
npm run build
```

4. 构建完成后，您将在 `pack/out` 目录中找到打包好的文件：
   - 如果安装了 crx 工具：`my-tab-search-v{version}.crx` 文件（其中 {version} 是 manifest.json 中定义的版本号）
   - 如果未安装 crx 工具：`my-tab-search-v{version}.zip` 文件（作为备选方案，其中 {version} 是 manifest.json 中定义的版本号）

## 打包脚本

本地优先(Local-First)方案，扩展无后端依赖。提供三个生产打包脚本：

```batch
# Chrome Web Store 正式发布（去除 key，商店分配扩展 ID，压缩）
.\pack\pack_prod.bat

# 预发布 / 本地测试（保留 key，扩展 ID 稳定，压缩）
# 用于商店上架前本机实测与数据迁移校验
.\pack\pack_pre_prod.bat

# Microsoft Edge Add-ons 发布（应用 edge manifest，压缩）
.\pack\pack_edge_prod.bat
```

### 等价 npm 命令

```bash
# CWS 正式发布（去 key）
npm run build && npm run package

# 预发布本地测试（留 key，扩展 ID 稳定）
node build.config.js --env=prod --keep-key && npm run package

# Edge 发布
npm run sync-version && npm run build && copy manifest.edge.json pack\out\build\manifest.json && npm run package
```

## 目录结构

- `run-packaging.ps1` - 主要打包脚本，用于通过 Node.js 工具链压缩和打包扩展
- `PACKAGING.md` - 详细的打包说明文档
- `out/` - 打包输出目录
- `my-tab-search.pem` - 私钥文件，用于保持扩展的唯一标识符（**必须手动放置**到项目根目录或 pack 目录，不会自动生成）

## 使用方法

运行便捷脚本进行打包（推荐）：

```powershell
# 从项目根目录运行
.\pack\run-packaging.ps1
```

或直接使用 Node.js 命令：

```bash
npm install
npm run build
```

### 清理输出目录

如果需要清理 `pack/out` 目录中的旧构建文件，可以运行：

```bash
npm run clean
```

这将删除 `pack/out` 目录中的所有内容，为您提供一个干净的构建环境。