# 00 项目核查 · Phase 0

基线 a7b2f58 加当前工作树。以下为静态检查，01 至 11 为方案或待验项。建议先读 [最小版本](10-mvp-scope.md)、[工具矩阵](03-mcp-tools.md)、[路线](09-development-roadmap.md)。本组文档更新旧草案中的接口命名、授权与顺序，保留线上 Bridge 合同。

路径 B 为 backend/src/main/java/com/languagelean，F 为 frontend/src/features/mobile，V 为 backend/src/main/resources/db/migration。仓库未找到单独 AGENTS.md，按会话提供的本机约束执行。入口为 README.md、docs/integration-design.md、docs/bridge-sites.md、docs/bridge-inbox-sites.md、docs/阶段能力评估与学习分析.md。未提交的练习、统计和设计稿不代表线上版本。

|能力|实际代码、接口和表|复用与缺口|
|---|---|---|
|身份|B/config/SecurityConfiguration.java、B/accounts/AccountSessionFilter.java、LoginSessions.java、AuthController.java，GET /api/v1/auth/me、/csrf。V2 user_account，V25 login_session 以 token_digest 为键，含 security_version、expires_at|复用登录主体、CSRF、禁用及改密检查。网页会话没有 OAuth 受众、客户端与同意范围。注销扩展 AccountClosureService|
|接入|B/integration/IntegrationSecurity.java 的 Order(1) 独立链，IntegrationController.java 的 GET /api/integration/ping 和 POST /api/integration/echo。B/accounts/BridgeGrants.java 的 /api/v1/bridge/code、status、revoke 与 /api/integration/v1/bind|保留服务 Bearer 和 X-Learning-Grant。issue 调 revoke 按账户清空，status 仅一条。内存码 5 分钟，授权 30 天，重启失效。不能承担公共多客户端授权|
|新版学习|B/accounts/MobileStudyController.java 的 GET/POST /api/v1/learning/mobile。V23 mobile_study 每用户一行，revision UUID、payload TEXT。save 锁账户并校验 base 与历史。F/study.ts 的 active、rate、dailyUsage，frontend/src/pages/StudyPage.vue|复用有效事件和模式定义。四档 ts-fsrs 在网页算 after，服务端存已同步事实。离线未上传不可见，尚未完成服务端调度。AI 绝不能写整份快照|
|旧学习及辞书|V3、V8、V9、V12。B/learning/LearningController.java、ReviewService.java、FsrsScheduler.java、UserLearningItem.java。wordbook、wordbook_learning_item、user_learning_item、learning_review_event、personal_custom_entry|旧三档历史与新版分离。ix_learning_review_history 按 learning_item_id、completed_at 查询。借鉴归属和防重测试，不按同名合并|
|查询|B/accounts/BridgeQueries.java，GET /api/integration/v1/books、/stats，过滤撤销、按时区计算四档、模式及听力|提取只读领域函数。词单摘要不能替代义项搜索。缺逐条历史、多用户正式到期与活动对账|
|收件箱|B/accounts/BridgeInbox.java 的 POST /api/integration/v1/inbox，materials 内 bridge-batch-1、bridge-decision-1。F/bridgeInbox.ts 的 fingerprint、decide，BridgeInbox.vue、BridgePanel.vue|复用校验、展示和重复提示。同 ID 同体重放、异体冲突、100 条及 50 批待办。整批决定和可选词书不满足逐项分流。收件与复习争用 revision|
|计划与训练|F/daily.ts 的 parsePlan、acceptPlan、periodSummary，F/courses.ts、diagnosis.ts 的 diagnose。B/accounts/PracticeController.java 的 /api/v1/practice、PracticeProvider.java，V24 practice_usage|复用统计展示和题型。预算流水只有价格和用量，不能充当答题证据。新链路不调用模型供应商。缺跨端续答、关联活动及教材阶段的结构化记录|
|已有 MCP|progress-mcp/package.json、server.mjs、service.mjs、read-only.sql、service.test.mjs、database.test.mjs|Node 22+、SDK 1.32.2、JWT 和内省。daily_progress、due_now 绑定单一 subject/client/owner，直读 public.ll_progress_source。保留原服务，移植边界测试和到期对照样例，放弃固定身份及 pg 访问方式|
|构建发布|backend/pom.xml 为 Java 21、Boot 4.1.1、Flyway。compose.yml 的 web、api 绑定回环，db 有健康检查。frontend/nginx.conf 同源转发，frontend/wrangler.jsonc、worker.ts 为另一静态入口|沿用容器和 HTTPS 入口。仓库不能证明线上 SSE 与缓存策略。防止 SPA 回退吞掉发现文档|

高风险依次为认证链串用、跨账户引用、快照覆盖、批次结果不明和重复计时。对应方案见 [权限](02-oauth-design.md) 与 [迁移](05-database-design.md)。

未检查独立 Sites 源码、生产数据库、OCI 主机、Cloudflare 控制台、客户端私有配置或审核后台。未逐行审查全部迁移、音频、备份、词库及离线分支。未运行服务或业务测试。

## 范围冲突及决定

docs/language-learn-spec.md 开头曾取消教材和章节进度。本次任务书重新提出资源阶段。按新需求仅规划可选的个人资源与阶段，不恢复旧版全局教材排期、固定周测和 28 天复测。B/learning/LearningController.java 的 GET /api/v1/learning/wordbooks 属旧模型，不作为新版词库入口。既有 docs/mcp-multi-client-design.md 的托管授权设想改为优先评估 Spring 内置授权组件，旧 docs/ai-observations.md 的观察写入由教学结果与评价两个合同承接。

## 导航

[01 架构](01-architecture.md) · [02 授权](02-oauth-design.md) · [03 工具](03-mcp-tools.md) · [04 闭环](04-learning-workflows.md) · [05 数据库](05-database-design.md) · [06 安全](06-security.md) · [07 部署](07-deployment.md) · [08 验收](08-test-plan.md) · [09 路线](09-development-roadmap.md) · [10 MVP](10-mvp-scope.md) · [11 插件仓库](11-openai-plugin.md)
