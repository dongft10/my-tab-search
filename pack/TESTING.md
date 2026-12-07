# 测试打包脚本

本地优先(Local-First)方案，扩展无后端依赖。以下为三个生产打包脚本的验收用例。

## 测试 1: pack_prod.bat - CWS 正式发布（去 key，压缩）
```batch
.\pack\pack_prod.bat
```
等价命令：
```bash
node build.config.js --env=prod && npm run package
```
预期结果：
- 执行压缩步骤，输出 "Compressing files..."
- 生成 `pack/out/my-tab-search-v{version}.zip`（无 key，version=manifest 版本）
- 产物 manifest：`key` 字段被移除、无 `host_permissions`、无 `optional_permissions`
- 含 `downloads` 权限（备份导出需要）

## 测试 2: pack_pre_prod.bat - 预发布本地测试（留 key，压缩）
```batch
.\pack\pack_pre_prod.bat
```
等价命令：
```bash
node build.config.js --env=prod --keep-key && npm run package
```
预期结果：
- 执行压缩步骤
- 生成 `pack/out/my-tab-search-v{version}.zip`（含 key，扩展 ID 稳定）
- 产物 manifest：`key` 字段保留、无后端权限、含 `downloads`

## 测试 3: pack_edge_prod.bat - Edge Add-ons 发布
```batch
.\pack\pack_edge_prod.bat
```
等价命令：
```bash
npm run sync-version && node build.config.js --env=prod && copy manifest.edge.json pack\out\build\manifest.json && npm run package
```
预期结果：
- 先同步版本号到 manifest.edge.json / package*.json
- 构建后应用 edge manifest 再打包
- 生成 `pack/out/my-tab-search-v{version}.zip`
- 产物 manifest：无 key、无后端权限、含 `downloads`、无 `optional_permissions`

## 验证要点

1. ✅ 三个脚本产物都应：
   - 在 `pack/out` 生成带版本号的 `.zip`（必要时含 `.crx`）
   - **无后端残留**：产物内不含 auth/trial/vip/sync-queue/device/oauth 等文件，manifest 无 `host_permissions`
   - 含 `downloads` 权限（备份功能依赖）

2. ✅ 差异仅在于 `key`：
   - `pack_prod`：移除 key（商店分配 ID）
   - `pack_pre_prod`：保留 key（本地测试，ID 稳定）
   - `pack_edge_prod`：应用 edge manifest（无 key）

3. ✅ 均已删除后端时代的 dev/qa 脚本：
   - `pack_dev.bat`、`pack_qa.bat`、`pack-no-compress.bat`、`test_qa.bat` 已移除
   - dev/qa 环境依赖后端，本地化后无意义

## 手动校验命令

检查产物 zip 内 manifest：
```bash
python -c "import zipfile,json;m=json.loads(zipfile.ZipFile('pack/out/my-tab-search-v{version}.zip').read('manifest.json'));print('key:',bool(m.get('key')),'host:',m.get('host_permissions'),'perm:',m['permissions'])"
```