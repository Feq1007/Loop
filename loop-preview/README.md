# Loop 2.0 交互原型

直接打开根目录的 `Loop-Preview.html`，或使用 [分文件入口](index.html)。旧版入口仍在根目录的 index.html。

支持记录灵感、任务排期、冲突提示、归档复用和工时统计。浏览器本地保存体验数据。创建目录、复制文件和启动外部工具均为模拟。

[产品方案](../docs/Loop-2.0-PRD.md) · [手机预览](phone.png) · [排期](week.png) · [成果库](library.png) · [统计](stats.png)

![首页](home.png)

## Windows 本地版

建议安装 Node.js 22.13 或更高版本。创建目录不依赖 agy，只有手动点击「启动 agy」时才需要在 PATH 中安装 agy.exe。任务列表、详情和成果卡的文件夹按钮可以直接打开 Windows 文件资源管理器。双击仓库根目录的 Start-Loop.cmd，保留服务窗口。也可以运行 node loop-preview/local.cjs 后访问 http://127.0.0.1:47832/ 。

默认在用户主目录下的 Loop 中建任务，启动前可设置环境变量 LOOP_ROOT。开发、设计、内容、调研分别生成 AGENTS.md、设计简报.md、创作大纲.md、调研计划.md，以及目标.md 和对应目录。启动 agy 使用新目录作为工作目录，不自动发送指令。任务记录保存在用户目录的 .loop-workspace/loop.sqlite。首次升级请用原来的浏览器和地址打开，空库会导入该浏览器的旧任务。旧记录保留在浏览器。

运行 node loop-preview/test.cjs 检查模板。附加 --agy 时需要 Playwright 和 Chrome，会在临时目录实际启动 agy。


### 本地工作空间

- 在「设置与备份」修改新建任务根目录。每天首次写入前对已有记录做 JSON 备份，也可立即备份。恢复会替换任务记录和根目录设置，恢复前另存当前数据。项目文件及扫描历史不在备份内。
- 在「导入项目」粘贴绝对路径，可导入单个目录或勾选一级子目录，不移动或写入原文件。编辑名称和分类只改索引。外部移动后在任务详情的编辑页重新关联路径。
- 「文件动态」监听已关联项目，包括归档项目。启动和每 60 秒复查一次，界面每 4 秒刷新。记录路径、大小、修改时间与最近八项变化，不读取文件内容。跳过链接、.git、node_modules、.venv、__pycache__ 和 .cache。根目录新增项目仅提示，不自动导入。文件重命名按移除和新增展示。扫描不能捕捉两次采样间已消失的变化。
- 回收站不删除磁盘文件。暂停或重新打开后请检查日程。多窗口编辑有版本冲突时先刷新再重试。
- 开发测试使用 node loop-preview/store.test.cjs 和 node loop-preview/workspace.test.cjs。后者需要 Playwright 和 Chrome。LOOP_DATA 可指定独立数据目录，设置 LOOP_ROOT 而未设置 LOOP_DATA 时数据库路径为该根路径追加 .loop-data。
