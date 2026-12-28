# Loop 2.0 交互原型

直接打开根目录的 `Loop-Preview.html`，或使用 [分文件入口](index.html)。旧版入口仍在根目录的 index.html。

支持记录灵感、任务排期、冲突提示、归档复用和工时统计。浏览器本地保存体验数据。创建目录、复制文件和启动外部工具均为模拟。

[产品方案](../docs/Loop-2.0-PRD.md) · [手机预览](phone.png) · [排期](week.png) · [成果库](library.png) · [统计](stats.png)

![首页](home.png)

## Windows 本地版

安装 Node.js 22。创建目录不依赖 agy，只有手动点击「启动 agy」时才需要在 PATH 中安装 agy.exe。任务列表、详情和成果卡的文件夹按钮可以直接打开 Windows 文件资源管理器。双击仓库根目录的 Start-Loop.cmd，保留服务窗口。也可以运行 node loop-preview/local.cjs 后访问 http://127.0.0.1:47832/ 。

默认在用户主目录下的 Loop 中建任务，启动前可设置环境变量 LOOP_ROOT。开发、设计、内容、调研分别生成 AGENTS.md、设计简报.md、创作大纲.md、调研计划.md，以及目标.md 和对应目录。启动 agy 使用新目录作为工作目录，不自动发送指令。任务索引仅保存在当前浏览器，清空站点数据不会删除磁盘文件。

运行 node loop-preview/test.cjs 检查模板。附加 --agy 时需要 Playwright 和 Chrome，会在临时目录实际启动 agy。

