# Language Learn MCP 开发交接入口

**当前主线是独立运行的通用 MCP 服务和 GPT 插件。** 继续按 [19 实施与验收](19-delivery-plan.md) 推进。服务仍在主仓 `mcp-server/`，插件仓只放客户端材料。第 20、21 篇是后续知识库设计，不排入当前开发或插件首发验收。

给 Claude、Codex 或接手开发者。先读本页，再按任务打开对应设计。可直接复制下面这段作为新会话的第一条消息。

> 在 language-lean 当前工作树继续通用 MCP 开发。先读 docs/ai-integration/README.md、18-implementation-spec.md、19-delivery-plan.md、16-mcp-contract.md 和 17-mcp-local-verification.md。核对 git status、未跟踪文件、迁移号和现有测试，按 19 的首个未通过里程碑实施并实际测试，更新验收记录。保留其他未提交改动。Sites 继续正常使用，不能改其接口或凭证。MCP 服务在主仓，插件包在独立 language-lean-mcp 仓。AI 不能评分写入 FSRS。未经单独授权不要动正式服务器、推送或提交审核。不要在聊天或日志里索要、输出密钥。

## 交接前先确认文件齐全

主仓开发分支为 `dev/mcp-learning`，从 `feature/mobile-study` 的 `a7b2f58` 切出。新机器可运行 `git clone --branch dev/mcp-learning https://github.com/grafiechen/language-lean.git`。已有工作树先核对状态，不要覆盖本地改动。开发分支包含 MCP 服务、网站改动、测试和设计文档。个人导入 JSON、密钥、构建产物及本机运维资料不随分支分发。

~~~powershell
git status --short
git log -1 --oneline
Get-ChildItem backend/src/main/resources/db/migration/V2*.sql,backend/src/main/resources/db/migration/V3*.sql
Get-ChildItem backend/src/main/java/com/languagelean/accounts/Ai*.java
Get-ChildItem mcp-server/src,mcp-server/tests
~~~

至少应有 AiOAuthConfiguration、AiOAuthFilter、AiAuthorizations、AiConnectionController、AiReadGateway、AiReviewController、AiInboxController、AiPracticeController、AiLearningController，V26–V35，AiOAuthIntegrationTest，mcp-server，compose.oauth.yml，compose.mcp.yml，AiConnections.vue 和 PluginInbox.vue。检查修改过的 pom、登录、StudyPage、nginx 和安全配置。若缺失，先定位正确工作树。不要按旧文档从零生成第二套服务。

## 信息优先级

1. 用户最新明确决定和仓库 AGENTS 指令。当前先完成交接设计，后续开发优先 MCP。原任务书最后一章的 Phase 0 是当时的阶段要求，后续已开展本地开发。部署、审核和公开发布另行授权。
2. [原始任务书](original-brief.md)保留目标、六个闭环、原始验收场景和提交材料。第八章有 26 项逻辑能力，另含会话补充需求。工具数量不能证明闭环完成。
3. 实际代码、迁移和测试决定现状。[16 当前合同](16-mcp-contract.md)、[17 验收记录](17-mcp-local-verification.md)说明已落地边界。[18 详细设计](18-implementation-spec.md)、[19 实施与验收](19-delivery-plan.md)描述接下来的工作。发生偏差时先实测并修订文档。
4. 早期方案是设计参考。尤其不要照旧表名重复创建 V26–V35 已实现的表，也不要把原型发布为正式版。

## 资料索引

|需要确认的内容|资料|
|---|---|
|现有学习记录、多学科知识库、设备同步与逐库授权|[20 个人知识库与各类学习记录接入 MCP](20-personal-knowledge.md)|
|技术笔记、排障案例、版本和跨库面试练习|[21 技术知识库扩展设计（仅规划）](21-technical-knowledge.md)|
|旧系统、账号和两条学习路径|[00 代码分析](00-current-state-analysis.md) · [01 架构](01-architecture.md)|
|授权、令牌和网站连接管理|[02 OAuth](02-oauth-design.md) · [12 授权试点](12-phase1-local.md) · [06 安全](06-security.md)|
|工具、业务流程和模型|[03 初始矩阵](03-mcp-tools.md) · [04 流程](04-learning-workflows.md) · [05 数据库草案](05-database-design.md) · [15 读音练习](15-plugin-practice.md)|
|范围和质量门槛|[08 十二场景](08-test-plan.md) · [09 路线](09-development-roadmap.md) · [10 MVP](10-mvp-scope.md)|
|隔离运行、发布和插件仓|[服务说明](../../mcp-server/README.md) · [07 部署](07-deployment.md) · [11 插件](11-openai-plugin.md)|
|独立后续项目|[13 第三方登录](13-third-party-login.md) · [14 OpenAI 生成](14-openai-sentence-practice.md)|

## 不可越过的边界

- 用户身份只取服务端认证主体。不同客户端分别授权及撤销。禁止从聊天、模型参数或自报邮箱绑定。Google、微软登录以后关联已有内部账号，不能替代 MCP 授权。
- AI 可以依据实际回答给教学建议。MCP 没有正式评分工具，禁止写入评级、间隔、到期时间、难度、稳定度、复习次数及已掌握标记。正式调度归学习系统管理。现有移动快照和旧后端仍有不同路径，不能声称已统一成服务端 FSRS。
- 词句进单独收件箱，网站用户确认后才新增未学卡片。单词归个人生词，句子归句子收藏。已有卡保留原 ID、原词单和历史。语法暂用标签和例句，不擅自新增正式卡型。
- Sites 继续使用原 Bridge。MCP 不读写 Sites 令牌、收件事件或授权码。正式网站可独立运行。主链不要求 OpenAI API 或数据共享额度。V27 属于独立生成试点。
- 不进行生产操作。不要把项目外的 SSH、密钥、服务端配置或原始运行日志写入仓库。正式插件仓只放客户端描述、使用指引、素材、打包校验和公开文档。
