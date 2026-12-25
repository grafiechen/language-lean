# 09 分阶段交付计划

主仓 L 为 language-lean，插件仓 P 为 language-lean-mcp。文件均为建议位置，实际迁移号按合并时分配。MVP 提前实现第 4、7、8 阶段的窄切片。每阶段合入前复跑 [隔离测试](08-test-plan.md)。

|阶段/优先级|前置|仓库、拟新增或修改文件|风险与验证|交付和通过条件|
|---|---|---|---|---|
|0 当前|任务书|L docs/ai-integration/|静态走查，记录未检项|12 份设计文档，等待确认|
|1 P0 身份|确认域名与两个客户端|L backend/pom.xml、config/SecurityConfiguration.java、oauth/、db/migration/V*oauth*、frontend/src/pages/ConsentPage.vue|过滤器误匹配，测试两端授权、撤销和旧登录|可登录并单独断开连接，不影响 Sites|
|2 P0 只读|1|L mcp-server/src、tests、Dockerfile，backend 的 ai/ReadController.java、BridgeQueries.java，compose.mcp.yml|SDK 与受众，Inspector、契约及用户隔离测试|真实只读查询和统一回执基础|
|MVP P0 续练|2|L ai/SessionService.java、PracticeResultService.java、ContextService.java、db/migration/V*practice*、mcp-server/src/tools、Vue ConnectionPanel.vue|丢响应、误写正式状态，跑场景 2、5–8、10–12 的可用切片|一题续答、跨端回读、撤销及历史查看|
|3 P1 知识|MVP|L ai/KnowledgeService.java、InboxService.java、F/BridgeInbox.vue、bridgeInbox.ts、V*inbox*|快照争用和串词，跑场景 1、7|个人搜索、部分接受、正式 ID 回查|
|4 P1 训练|MVP、3|L ai/PracticeHistory.java、SessionService.java、mcp-server/src/tools/practice、V*focus*|提示偏差，跑 2、9、11、12|续练、历史修复链、版本更正|
|5 P1 评价|4|L ai/AssessmentService.java、CandidatePolicy.java、V*assessment*、F/AssessmentPanel.vue|跨标准混算，验证证据过滤和删除重算|分维度评价与长期重测|
|6 P1 计划教材|MVP|L ai/PlanService.java、ActivityService.java、ResourceService.java、V*plan*、F/DailyPlanPanel.vue|半提交、重复时长，跑 3、4、8|计划修订、资源阶段及活动原子写|
|7 P1 聚合|3–6|L ai/ContextService.java、StatisticsService.java、mcp-server/src/tools/context|越权及体积，跑 5、7、11|九种场景少量调用恢复|
|8 P1 管理|1–7|L frontend/src/pages/AiCenter.vue、ConsentPage.vue、StudyPage.vue、worker.ts、AccountClosureService.java|数据删除及跨账户缓存，移动端回归|连接、历史、计划、隐私管理和公开页面|
|9 P0 发布门槛|8|L compose.mcp.yml、mcp-server/tests、backend/src/test、运维说明|全套 12 场景、负载、流式代理和回滚演练|隔离环境报告，另获批准才部署|
|10 P2 目录|稳定合同后可并行准备，正式提交依赖 9|P plugin.json、mcp.json、assets、scripts、README|包格式、误带私密文件，ZIP 白名单及 5+3 实测|候选包、校验报告、演示材料，经确认再提交|

F 指 frontend/src/features/mobile。核心演示不依赖发布目录。风险阻断项为跨用户泄露、正式记录改变、授权撤销无效、旧版本覆盖或回执不可恢复。
