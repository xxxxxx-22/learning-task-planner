# 智能学习任务规划平台

本项目以 OpenTutor 为底座，使用一个真实的学习计划场景验证 AI 辅助的软件开发工作流。学习者说明目标、基础和时间，审阅模型草稿后确认首版，再用学习记录和作答结果预览调整。规则校验时间、资源与版本，用户明确确认后更新生效计划。

上游为 [OpenTutor](https://github.com/zijinz456/OpenTutor)，基线提交为 `3afba67fb809e85559d904ee4e901869d60f5eb9`。复用课程、用户和运行框架，课程项目实现协商规划、官方资源关联、错答补练、周期检查和版本确认。保留上游 MIT 许可证。

## 工具链与流程

| 环节 | 工具与产出 |
| --- | --- |
| 需求与任务 | GitHub Issues 记录验收标准，README 和 [AI 协作契约](prompt_contract.md)保存规则 |
| 原型与开发 | VS Code、Git、Codex，使用本机 Python/FastAPI、Next.js 和 SQLite |
| 版本与协作 | GitHub 特性分支和 PR，按需求拆分 Conventional Commits |
| 测试与流水线 | Vitest、TypeScript、GitHub Actions，独立隔离浏览器验收补充关键业务路径 |

![从需求契约到验收的工作流](docs/workflow.svg)

五阶段的 AI 职责、负责人审核点和通用需求契约模板见 [任务 1 工作流设计](docs/AI工作流设计.md)。

工具链配置和验收见 [任务 2 工具链](docs/工具链配置.md)。VS Code 的「规划模块：单测与类型检查」和 GitHub Actions 都执行同一条命令。首次安装和本地执行如下：

```sh
cd apps/web
npm ci --no-audit --no-fund
npm run check:planning
```

## 需求契约与验收

| 需求 | Given | When | Then |
| --- | --- | --- | --- |
| PL-01 生成与确认 | 用户提供目标、基础、完成标准和时间 | 用户主动请求规划并审阅草稿 | 草稿可以预览，只有明确确认才生成生效版本 |
| PL-02 预算保护 | 第一天已安排60分钟，日预算也是60分钟 | 基于错答拟加30分钟补练 | 草稿显示超预算，确认仍被拦截 |
| PL-03 版本保护 | 另一项调整已从 v1 生效为 v2 | 接受基于 v1 的旧建议 | 系统报告冲突，当前计划保持 v2 |
| PL-04 函数扩展 | 已启用函数，题目引用对应官方资源 | 打开函数练习并作答 | 展示原答与评分依据。未知或禁用主题由服务端拒绝 |

## 最终提交时补入的链接

发布前用实际 URL 填入 Issue 或看板、特性 PR、主分支合并提交和通过的 Actions 运行。补齐从干净副本运行完整项目的说明及本机无凭据方案。将负责人审阅后的反思置于 `docs/Reflection.md`。此 README 为候选草案，部署及 GitHub 执行状态以上述实际证据为准。
