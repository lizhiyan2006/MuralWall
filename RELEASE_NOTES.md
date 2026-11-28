# MURAL v{{VERSION}} — Windows 便携版

幕界 MURAL 的首个可发布 Windows 便携版。无需安装 Node.js，解压后双击 `MuralWall.cmd` 即可运行。

## 版本信息

- 版本：`v{{VERSION}}`
- 平台：`Windows {{ARCH}}`
- 内置运行环境：Node.js `{{NODE_VERSION}}`
- 构建时间：{{BUILD_DATE}}
- 源码提交：`{{COMMIT}}`

## 这个版本可以做什么

- 自由添加、复制、隐藏、删除屏幕，数量不限。
- 拖动屏幕自由摆放，靠近其他屏幕时自动吸附；重叠时提示。
- 设置对角线尺寸（24″、24.5″、27″、32″等）与长宽比，支持自定义小数比例。
- 同时设置尺寸与比例后，按面板比例计算实际虚拟宽高，横竖屏自动互换。
- 读取当前 Windows 电脑上已连接显示器的参数：分辨率、刷新率、EDID 物理尺寸、比例、方向。
  - 只读取参数，不读取桌面排列位置；位置由用户自行摆放。
- 导入 PNG / JPEG / WebP / AVIF / GIF，拖入或粘贴图片。
- 铺满、完整适应、居中、缩放、拖动构图，显示画布覆盖率。
- 纯净全屏效果预览。
- 导出 PNG / JPEG / WebP，质量 75%–100%。
  - 100% 为原图 1:1 裁切，不放大。
- 导出整张全景、每屏独立，或两者打包为 ZIP。

## 系统要求

- Windows 10 / Windows 11，64 位
- Windows PowerShell 5.1（系统自带）
- Chrome / Edge 等现代浏览器
- 无需安装 Node.js，运行环境已包含在 `runtime/` 中

## 使用方法

1. 将 ZIP 解压到任意目录（建议路径不含特殊符号）。
2. 双击 `MuralWall.cmd`。
3. 浏览器会自动打开 `http://127.0.0.1:4173`。
4. 关闭黑色命令行窗口即可停止服务。

首次打开会尝试读取本机屏幕参数；如果读取失败，会自动放置两块示例屏幕，也可以手动添加。

## 已知限制

- 自动读取屏幕仅支持 Windows。
- 软件只读取屏幕参数，不会复制 Windows 的显示器排列。
- 程序未进行代码签名，Windows SmartScreen 可能提示“未知发布者”；请核对 SHA-256 后运行。
- 端口被占用时服务会自动顺延到下一个端口。浏览器数据按端口隔离，建议保持 4173 端口。
- 图片与项目数据保存在浏览器 IndexedDB / localStorage 中，不随程序目录移动。
- 安装包不包含系统级卸载程序；直接删除解压目录即可。

## 校验

ZIP 旁提供 `.sha256` 文件：

```powershell
Get-FileHash .\MuralWall-v{{VERSION}}-win-{{ARCH}}.zip -Algorithm SHA256
```

## 源码与许可

- 源码：https://github.com/lizhiyan2006/MuralWall
- 项目许可：GNU GPL v3.0，见根目录 `LICENSE`
- 内置 Node.js 运行时的许可：见 `runtime/LICENSE-node.txt`
