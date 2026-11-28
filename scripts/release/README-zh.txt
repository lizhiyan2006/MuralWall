幕界 MURAL v{{VERSION}} · Windows {{ARCH}} 便携版
================================================

感谢使用幕界 MURAL —— 面向多显示器组合的壁纸裁切与预览工具。

快速开始
--------
1. 将整个文件夹解压到任意位置；
2. 双击 MuralWall.cmd；
3. 浏览器会自动打开 http://127.0.0.1:4173 ；
4. 关闭命令行窗口即可停止本地服务。

不要单独移动 MuralWall.cmd。它需要同目录下的 app/ 和 runtime/ 文件夹。

本版本包含
----------
- 屏幕数量自由添加、拖动摆位、吸附与重叠提示
- 24 / 24.5 / 27 / 32 英寸等预设及任意英寸输入
- 16:9 / 16:10 / 21:9 / 32:9 / 4:3 / 3:2 与自定义比例
- 自动读取 Windows 本机屏幕参数（仅参数，不读取排列位置）
- 图片构图、覆盖率提示、全屏效果预览
- 全景 / 每屏独立 / 两者 ZIP 导出
- PNG / JPEG / WebP，质量 75%–100%，100% 为原图裁切

系统要求
--------
- Windows 10 / 11，64 位
- 系统自带 Windows PowerShell 5.1
- Chrome / Edge 等现代浏览器
- 无需安装 Node.js

运行信息
--------
- 版本：v{{VERSION}}
- 运行时：Node.js {{NODE_VERSION}}（位于 runtime/node.exe）
- 构建时间：{{BUILD_DATE}}
- 源码提交：{{COMMIT}}
- 源码：https://github.com/lizhiyan2006/MuralWall

数据与停止方式
--------------
- 项目与图片保存在浏览器本地（IndexedDB / localStorage）。
- 浏览器数据按端口隔离，通常请保持 4173 端口。
- 关闭运行中的命令行窗口即可停止服务。
- 程序不包含卸载器，直接删除解压目录即可。

安全提示
--------
本程序未进行代码签名，Windows SmartScreen 可能显示“未知发布者”。
请使用同目录下 .sha256 文件校验 ZIP：

  Get-FileHash .\MuralWall-v{{VERSION}}-win-{{ARCH}}.zip -Algorithm SHA256

许可
----
- 项目：GNU GPL v3.0，见 LICENSE
- 内置 Node.js：见 runtime/LICENSE-node.txt
