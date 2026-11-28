# 幕界 MURAL

为多显示器壁纸裁切与预览制作的快捷工具

你可以在 https://lizhiyan2006.github.io/MuralWall/ 试一下

把一张壁纸按真实屏幕尺寸与摆放关系裁切，支持不同尺寸、不同比例、任意数量的显示器。本项目为 vibecode 项目，基于 Node.js。

![界面预览](screenshot-final.png)

## 启动

需要 Node.js 18 或更高版本（只用内置模块，无需安装依赖）。

- 双击 `start-mural.cmd`
- 或在当前目录运行 `npm start`
- 只想启动服务、不自动打开浏览器：`npm run serve`

默认地址为 <http://127.0.0.1:4173>，端口被占用时会自动顺延。关闭命令行窗口即可停止服务。

建议使用 Chrome / Edge。所有图片处理均在本机浏览器内完成。

## Windows 便携发布版

如果不想要求使用者安装 Node.js，可以生成自带 Node 运行时的 Windows 便携包：

```powershell
npm run build:release
```

生成：

```text
dist/
├─ MuralWall-v1.0.0-win-x64.zip
├─ MuralWall-v1.0.0-win-x64.zip.sha256
└─ RELEASE_NOTES.md
```

ZIP 包含：

- `MuralWall.cmd`：双击启动；
- `app/`：服务端与完整前端；
- `runtime/node.exe`：内置 Node.js 运行时；
- `README.txt`、`LICENSE`、`version.json`；
- `runtime/LICENSE-node.txt`：Node.js 再分发许可。

发布包无需安装 Node.js，解压后双击 `MuralWall.cmd` 即可使用完整本机版本（包括自动读取屏幕）。

推送 `v*` 标签时，[release.yml](.github/workflows/release.yml) 会在 Windows Runner 上构建 ZIP，并创建 **draft GitHub Release**；确认后再手动发布。发布文案模板见 [RELEASE_NOTES.md](RELEASE_NOTES.md)。

## 功能

### 屏幕组合

- 自由添加、复制、删除、隐藏屏幕，数量不限。
- 每块屏幕可独立设置对角线英寸数：常用尺寸预设（24″、24.5″、27″、32″等）或手动输入。
- 长宽比预设（16:9、16:10、21:9、32:9、4:3、3:2）与自定义比例（支持小数，如 21.5:9）。
- 横向 / 纵向方向切换。
- 同时设置对角线和长宽比后，按面板比例实时计算实际虚拟尺寸：
  - 设对角线为 `d`，横纵比为 `r = W / H`
  - 宽 `W = d × r / √(r² + 1)`，高 `H = d / √(r² + 1)`
  - 竖屏时面板宽高互换。
- 画布中直接拖动屏幕摆位，支持边缘/中心吸附、数值坐标输入、方向键微调。
- 检测屏幕重叠并在画布与属性面板中提示。

### 读取本机屏幕

- 点击「读取屏幕」调用本机显示服务，读取当前启用的显示器参数：
  - 当前分辨率、刷新率、主屏标记
  - EDID 物理尺寸、对角线英寸
  - 面板比例与横竖方向
  - 显示器名称、厂商、型号
- **只读取参数，不读取桌面排列位置。** 导入后屏幕按一行自动摆放，位置完全由你在画布上决定。
- Windows 下通过 PowerShell + Win32 API + EDID 读取；不依赖第三方工具，也不上传任何数据。
- 某些显示器不报告 EDID 物理尺寸时，对角线会使用可编辑的默认值；重新导入会更新参数但保留你的摆放位置。

### 壁纸构图

- 导入 PNG / JPEG / WebP / AVIF / GIF，或直接拖入、粘贴图片。
- 铺满画布、完整适应、居中；缩放滑杆；在「构图」模式直接拖动画面。
- 所有屏幕共享同一张源图，保持画面跨屏连续。
- 实时显示画面覆盖率；未覆盖区域使用可自定义的画布背景色。
- 原图和项目自动保存在本机（IndexedDB + localStorage），刷新页面不会丢失。

### 预览与导出

- 「效果预览」以纯净模式查看最终屏幕显示效果，可切换屏幕边界。
- 整张全景：一张覆盖全部屏幕的图片，适合 Windows 背景的「跨越」模式。
- 每屏一张：按每块屏幕的位置分别裁切，适合在系统中为显示器单独设置壁纸。
- 全景 + 分屏：打包为 ZIP，包含图片、`manifest.json` 布局说明和 `README.txt`。
- 图片质量 **75%–100%**：
  - **100% = 原图裁切**：1 个源像素对应 1 个输出像素，不放大。
  - 75% 为最低档，输出线性分辨率为 75%。
  - PNG 无损，百分比只控制分辨率；JPEG / WebP 同时控制压缩质量。
- 导出前会显示实际输出像素、图片数量和是否超出浏览器安全尺寸。

## 快捷键

| 快捷键 | 操作 |
| --- | --- |
| `V` | 布局模式（拖动屏幕） |
| `C` | 构图模式（拖动壁纸） |
| `0` | 适合窗口 |
| `+` / `-` | 缩放画布 |
| 空格 + 拖动 | 平移画布 |
| 滚轮 | 缩放画布 |
| `Alt` + 滚轮 | 在构图模式下缩放壁纸 |
| 方向键 | 以 0.5 cm 微调屏幕；`Shift` 为 2 cm |
| `Delete` | 删除选中屏幕（可撤销） |
| `Ctrl + O` | 导入壁纸 |
| `Ctrl + E` | 打开导出 |
| `Ctrl + D` | 复制选中屏幕 |
| `Esc` | 退出预览 / 关闭弹窗 |

## 托管到 GitHub Pages

GitHub Pages 只能托管 `public/` 静态前端，不能运行本地 Node 服务或 PowerShell 屏幕读取脚本。部署后会进入静态模式：手动添加屏幕、尺寸/比例设置、摆放、预览、导出全部可用，但「读取本机屏幕」不可用。

项目已经包含：

- 适配子路径的相对资源路径；
- 静态模式标记与手动屏幕回退；
- `.github/workflows/pages.yml` 自动部署工作流；
- `public/.nojekyll`。

完整步骤、限制说明和常见问题见 **[GITHUB-PAGES.md](GITHUB-PAGES.md)**。

如果只需要本机完整功能，继续使用 `npm start` / `start-mural.cmd`。

## 项目结构

```text
MuralWall/
├─ server.js                 本地静态服务 + 屏幕检测 API
├─ scripts/get-displays.ps1  Windows 屏幕参数读取（EDID + 分辨率）
├─ public/                   GitHub Pages 发布的静态站点
│  ├─ index.html
│  ├─ styles.css
│  ├─ .nojekyll
│  └─ js/
│     ├─ app.js              状态、交互、面板与流程
│     ├─ geometry.js         尺寸/比例/坐标/输出计算
│     ├─ renderer.js         画布渲染与预览
│     ├─ exporter.js         全景与分屏裁切、ZIP 打包
│     ├─ sample.js           内置示例壁纸生成
│     └─ zip.js              无依赖 ZIP 写入
├─ .github/workflows/pages.yml    GitHub Pages 自动部署
├─ .github/workflows/release.yml  Windows 发布包工作流
├─ scripts/build-release.ps1      便携发布包构建脚本
├─ scripts/release/README-zh.txt  发布包使用说明模板
├─ RELEASE_NOTES.md               发布说明模板
├─ GITHUB-PAGES.md                托管说明与限制
├─ test/geometry.test.js          计算与裁切单元测试
└─ start-mural.cmd
```

## 测试

```bash
npm test
```

单元测试覆盖：屏幕物理尺寸计算、竖屏互换、自定义比例、检测尺寸取整、自动摆位、重叠检测、100% / 75% 输出分辨率。

## 隐私

- 图片、屏幕参数和项目数据只保留在本机。
- 本地服务仅监听 `127.0.0.1`，不连接外部网络。
- 导出的图片由浏览器直接下载，不会上传到任何服务器。
