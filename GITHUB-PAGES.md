# 托管到 GitHub Pages

## 先看结论

GitHub Pages 只能托管**静态文件**，不能运行 `server.js`，也不能执行 `scripts/get-displays.ps1`。

所以部署到 Pages 后：

| 功能 | 本机 `npm start` | GitHub Pages |
| --- | --- | --- |
| 自由添加屏幕、摆位、吸附 | ✅ | ✅ |
| 设置英寸数、比例、方向 | ✅ | ✅ |
| 导入壁纸、构图、全屏预览 | ✅ | ✅ |
| 全景/分屏导出、75%–100% 质量 | ✅ | ✅ |
| 自动读取本机屏幕参数 | ✅ | ❌ |

「自动读取本机屏幕」不是配置问题：任何公网页面都没有权限枚举访客电脑的显示器，更无法读取 EDID。这个能力必须运行在用户本机，因此只能在本地版（或桌面客户端）中使用。

**GitHub Pages 版本会自动进入静态模式：**首次打开放置两块示例屏幕，并提示手动添加；其他全部功能正常。

## 项目里已经做好的适配

- 所有前端资源改为相对路径（`./styles.css`、`./js/app.js`、`./favicon.svg`），因此可以部署在 `https://<user>.github.io/<repo>/` 子路径下。
- `index.html` 带有运行模式标记：
  ```html
  <meta name="mural-runtime" content="local" />
  ```
  本地版使用 `local`；GitHub Actions 在发布前把它替换为 `static`。
- 静态模式下不再请求 `/api/displays`，避免 404；点击「读取屏幕」会显示静态托管说明和「手动添加屏幕」按钮。
- 已加入 [`.github/workflows/pages.yml`](../.github/workflows/pages.yml)，推送到 `main` 或 `master` 会自动构建并发布 `public/`。
- 已加入 `public/.nojekyll`，避免 GitHub Pages 的 Jekyll 处理干扰静态文件。

## 部署步骤

### 1. 把 `MuralWall` 作为仓库根目录

推荐直接进入 `MuralWall` 目录建立 Git 仓库，这样工作流中的 `public/` 路径不需要修改。

```bash
cd MuralWall
git init
git add .
git commit -m "Initial MURAL multi-display wallpaper studio"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

如果仓库已经存在，只需把当前目录作为仓库根目录，按正常流程提交并推送。

### 2. 在 GitHub 开启 Pages

打开仓库：

**Settings → Pages → Build and deployment → Source**

选择 **GitHub Actions**。

不需要选择 `Deploy from a branch`，因为工作流会自己上传并部署 `public/`。

### 3. 等待 Actions 完成

打开仓库的 **Actions** 页，应该看到 `Deploy MURAL to GitHub Pages`。

工作流会：

1. 检出代码；
2. 把 `mural-runtime` 从 `local` 改为 `static`；
3. 上传 `public/`；
4. 部署到 Pages。

完成后，部署地址通常是：

```text
https://<你的用户名>.github.io/<仓库名>/
```

如果仓库名就是 `<你的用户名>.github.io`，地址则是：

```text
https://<你的用户名>.github.io/
```

### 4. 打开站点

第一次打开会看到两块示例屏幕和「静态托管模式」提示。点击「手动添加屏幕」，或者直接使用示例屏幕设置尺寸、比例和位置。

想快速看效果，点击画布底部的「试用示例壁纸」。

## 自定义域名

Pages 设置中的 **Custom domain** 支持自定义域名。项目的资源路径和 API 路径都使用相对地址，因此自定义域名、根路径、子路径都能正常工作。

配置步骤：

1. 在 **Settings → Pages → Custom domain** 填入域名；
2. 按 GitHub 提示配置 DNS；
3. 等待 HTTPS 证书签发。

工作流不需要因为自定义域名而修改。

## 备选方案：从分支的 `/docs` 部署

如果不想使用 GitHub Actions，也可以手动发布：

```bash
# 在仓库根目录
mkdir docs
cp -r public/* docs/
touch docs/.nojekyll
# 把 docs/index.html 中的 mural-runtime 改为 static
```

然后把 `docs/` 提交并推送，在：

**Settings → Pages → Build and deployment → Source → Deploy from a branch**

选择 `main` 分支和 `/docs` 目录。

缺点是每次修改前端都要重新复制一次 `public/` 到 `docs/`，容易遗漏。推荐还是用自带的工作流。

## 常见问题

### 页面 404

- 确认 **Settings → Pages → Source** 已选择 **GitHub Actions**；
- 确认 Actions 中部署任务成功，而不是只有构建成功；
- 访问地址末尾建议带 `/`，例如 `https://user.github.io/repo/`。

### CSS / JS 加载失败，页面只有文字

项目已经使用相对路径；如果你曾经手动改过 `index.html`，检查不要使用 `/styles.css`、`/js/app.js` 这类根路径。GitHub Pages 子路径部署时必须使用 `./`。

### 「读取屏幕」不可用

这是静态托管版本的预期行为。要读取当前电脑上的显示器：

```bash
cd MuralWall
npm start
```

打开 <http://127.0.0.1:4173>，即可使用 PowerShell + EDID 自动读取本机屏幕。

### 工作流权限失败

检查：

- 仓库 **Settings → Pages** 已经开启；
- **Settings → Actions → General → Workflow permissions** 没有被限制为只读导致 Pages 部署失败；
- 工作流文件中的 `pages: write` 和 `id-token: write` 没有被组织策略覆盖。

### 本地项目和 Pages 项目不共享

浏览器按 Origin 隔离 `localStorage` 和 IndexedDB。本机 `http://127.0.0.1:4173` 上的项目和 `https://<user>.github.io/...` 上的项目是两份独立数据，不会自动同步。

图片处理和导出都在浏览器本地完成，不会上传到 GitHub。

## 如果一定要在公网页面读取本机屏幕

技术上没有可靠的纯网页方案。可行方向只有：

1. **桌面客户端**：Electron / Tauri，把 PowerShell 读取能力打包进去；
2. **本地伴侣程序**：Pages 负责界面，用户另外安装一个本地服务，浏览器通过 localhost 与其通信。HTTPS 页面访问本地 HTTP 会涉及混合内容与 Private Network Access 限制，体验和兼容性都较差，不建议作为默认方案；
3. **仅本地使用**：保留 `npm start`，Pages 只作为展示页。

对于这个项目，最实用的组合是：**GitHub Pages 作为在线演示和手动工作台，本机版保留完整的屏幕读取能力。**
