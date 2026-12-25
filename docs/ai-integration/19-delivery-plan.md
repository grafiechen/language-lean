# 19 数据库、工程实施与验收清单

本页供接手者安排开发。按 [18 详细规格](18-implementation-spec.md) 执行。每一项完成时记录真实命令、环境、失败项、覆盖范围和版本，更新 [17 验收记录](17-mcp-local-verification.md)。不把配置解析通过当作部署成功。

## 1. 代码导航与当前基线

|领域|主仓位置或类|改动边界|
|---|---|---|
|MCP 入口|mcp-server/src/index.ts、server.ts|HTTP、令牌校验、工具发现、网关调用、错误裁剪。保留只读工具及兼容输入|
|练习与计划|mcp-server/src/practice.ts、learning.ts|Zod schema、scope、annotations。get_learning_context 注册在 learning.ts，SESSION_RESUME 由 server.ts 转回 practice|
|Spring 认证|backend/src/main/java/com/languagelean/accounts 下 AiOAuthConfiguration、AiOAuthFilter、AiAuthorizations、AiConnectionController|授权、同意页、撤销、刷新重放。原 integration/IntegrationSecurity 路径单独回归|
|内部读取|AiReadGateway、AiReviewController、BridgeQueries|/internal/ai/v1 下 access、collections、knowledge、detail、stats、reviews/due、reviews/history。禁止开放至公网|
|内部写入|AiPracticeController、AiLearningController、AiInboxController|practice 和 learning 为 POST 命令分派；inbox 支持 GET 查询和 POST 投递。保留服务端归属和权限核验|
|网页|frontend/src/pages/StudyPage.vue、LoginPage.vue，features/mobile/AiConnections.vue、PluginInbox.vue、pluginInbox.ts|保留 BridgePanel、BridgeInbox 与离线缓存。登录账号切换时清除旧页面状态|
|学习数据|MobileStudyController、frontend/src/features/mobile/study.ts、store.ts|仅网页确认收件可改收藏关系。其他 MCP 业务禁止写学习快照及旧正式表|
|联调|backend/src/test/java/com/languagelean/accounts/AiOAuthIntegrationTest.java，mcp-server/tests/service.test.mjs、spring.mjs、postgres.ps1|模拟网关、真实 Spring 回环、临时 PostgreSQL 各有不同覆盖范围|

### 现有迁移

- V26 OAuth 与 ai_connection、ai_refresh_history。连接 ID 是字符串，撤销和级联会影响回执。业务事实关联 owner，不能以连接为唯一归属。
- V27 shared_generation 独立试点。不要挪用编号或在 MCP 测试中开启真实模型请求。
- V28 ai_practice_session、ai_practice_attempt、ai_practice_receipt。原答未持久化。attempt 通过 session 关联 owner，不能假设其已有 owner_id 或作答时间。
- V29 ai_learning_version、ai_activity、ai_reading_assessment、ai_learning_receipt。计划和教材按 owner_id、kind、object_id、version 追加版本，payload 为文本 JSON。不要对旧表直接使用 JSONB 运算符。活动主键为 owner_id、event_id。
- V30 ai_inbox_batch、ai_inbox_item。确认清除 proposal，保留决定。与 Sites 存储隔离。

- V31 已创建 ai_event 和 ai_action_audit，先覆盖 activity。AiActivityService 复用 AiLearningVersions，AiEventService 要求外层事务。事件以 owner_id、kind、event_id 为复合主键。旧数据只回填可核验的标识、日期和接收时间。审计目前只登记成功保存，不含业务内容。后续需补其他模块、失败审计、清理策略和密钥版本轮换，不能重复建 A 表。

- V32 已创建 ai_study_session。AiStudySessions 处理开始、查看、暂停、继续和终态。V33 已建 ai_session_link，按 owner_id、kind、event_id 引用事件，待办从计划和教材实时派生。尚缺独立待办，V34 已建 ai_submission、ai_submission_group，按组提交并推进会话版本。V35 新增 ai_submission_event，复用同账号跨连接批量事件的成功回执。V36 新增 ai_session_attempt，批次支持引用有效读音作答和单独提交评价。当前实现细节以 16 为准。保留当前 active_key 唯一约束。

## 2. 增量迁移设计

以下编号为当前建议，开工前检查最新 Flyway 历史。只新增迁移，已执行脚本不可改。主库使用 PostgreSQL，H2 快速测试需同步更新资源加载。现有 AiOAuthIntegrationTest 在 H2 显式加载 V28–V30，再写入历史活动并运行 V31，PG 运行完整 Flyway。新增表需要兼顾测试数据、账户删除和撤销后保留语义。

约定：新业务实体使用 id UUID、owner_id UUID 外键 user_account(id) ON DELETE CASCADE、created_at TIMESTAMPTZ、UNIQUE(owner_id,id)。外键引用其他业务实体用复合 owner_id、目标 id，避免跨账户串联。可变聚合使用 version BIGINT 正数。所有来源连接均不得携带原始令牌。短名按此表拟定。

|顺序|表与必要字段|约束及索引|
|---|---|---|
|A 事件|ai_event，kind、event_id、fingerprint、key_version、entity_id、entity_version、occurred_at、received_at、study_day、zone_id|唯一(owner_id,kind,event_id)，按(owner_id,study_day,received_at,id)查历史。目标为多态引用，事务内必须核归属|
|A 审计|ai_action_audit，trace_id、client_alias、action、outcome、duration_ms、created_at|仅保留最少元数据，按 created_at 清理。禁止参数、原答、Cookie 和密钥|
|B 会话|ai_study_session，scenario、state、version、target_key、updated_at、ended_at、active_batch_id|状态见 18。按(owner_id,state,updated_at,id)排序。锁账户后检查活跃目标唯一。结束才有 ended_at|
|B 关联|ai_session_link，session_id、event_row_id、relation；ai_pending_action，session_id、kind、target_id、source_version、state、due_day|唯一(owner_id,session_id,event_row_id,relation)。待办按(owner_id,state,due_day)查询，仅存结构化引用|
|C 批次|ai_submission，connection_id、request_id、session_id、base_version、fingerprint、key_version、status、lease_epoch、lease_until、finished_at|唯一(connection_id,request_id)，按(status,lease_until)接管。连接失效时先终止处理并释放会话占位。保留业务事实，按策略清理回执|
|C 组|ai_submission_group，submission_id、group_key、position_no、kind、event_id、fingerprint、status、entity_id、version_after、error_code、retryable|唯一(submission_id,group_key)和(submission_id,position_no)。不存原请求。仅同账户组可关联批次|
|D 证据|ai_attempt_evidence，attempt_id、target_key、content_version、skill、rubric_version、hint、result、answered_at、study_day、source、revision、supersedes_id|一题一条当前有效证据。旧题通过 session 核 owner，新增复合约束前先检查孤儿。唯一(owner_id,attempt_id,revision)，按(owner_id,target_key,skill,answered_at,id)重放|
|D 原答|ai_answer_private，evidence_id、ciphertext、key_version、expires_at、consent_version|显式选择后才写，密钥外置；每证据最多一条。撤回、到期和删除清理，默认关闭|
|E 评价|ai_assessment_dimension，skill、rubric_version、source_client、verdict、confidence、advice、state；ai_assessment_evidence，assessment_id、evidence_id|证据对唯一。无有效证据的评价不参与统计。旧 kana-v1 只映射读音，不能填补其他维度|
|E 复测|ai_retest_projection，target_key、content_version、skill、rubric_version、policy_version、state、next_day、last_error_at、correct_days、evidence_watermark|唯一(owner_id,target_key,content_version,skill,rubric_version,policy_version)，按(owner_id,next_day,state)取候选。可由证据重建|
|F 目标与更正|ai_study_profile，language、goals、minutes_available、version；ai_fact_revision，kind、target_id、base_version、reason、patch、effective_at|每账户语言一份。每目标基准版本只允许一个后继。计划与教材继续使用 V29 版本表，修正事件不得双算|

迁移实施要求：先建表和可空关联，再部署读写兼容适配器。回填分批按稳定主键推进，记录水位和失败数。能确定真实发生日期和来源的才参与长期统计；旧数据缺失时间或提示等级时标未知，不能用迁移时间顶替。对照新旧条数、重复键、孤儿和跨账户引用都通过后再切读。禁止清空生产数据解决迁移冲突。回滚优先关闭新能力、恢复兼容镜像并保留新增事实。不可逆步骤前在隔离副本演练恢复。

## 3. 实施顺序和每项完成定义

### P0-A 首个开发包：事件兼容与不可变性测试

1. 新建 AiEventService 与 AiActivityService，从 AiLearningController 抽出 activity、append、current 的必要逻辑。保留已有 URL、op、字段、授权及旧回执路径。先写红测覆盖同请求异体、不同连接同事件、撤销与并发、阶段失败无孤立活动。
2. 新增迁移 A。对现有 ai_activity 先按 owner_id、event_id 查询。能验证相同内容则引用旧记录；不同内容返回冲突，不能修改原时长。保留旧单项接口对新请求号重复事件返回冲突的合同。批量适配器可将核验一致的旧事实返回 REUSED。
3. 为每个 MCP 写操作加入测试前后快照比较，覆盖 mobile_study.revision 和完整 payload、user_learning_item、learning_review_event、到期列表及有效事件。准备至少一张有旧版复习历史的合成卡，避免空表恒等误判。对网站确认单独使用允许字段差异清单。
4. 核查权限负例。直接绕过 Node 发送未知命令或嵌套正式调度字段仍必须被拒绝。当前 Node 严格对象与部分 Spring 命令校验覆盖程度不同，逐个检查。通过后再做 B。

### P0-B 会话与批量

- 按 B 建上层会话和引用，先做读写状态机、跨端分页、撤销后保留历史。旧读音会话通过显式关系关联，不能按日期猜测归属。再按 C 建批次、独立组事务和租约恢复。加入新的 Node 模块及工具发现测试，更新目录数量和权限矩阵。
- 验收需两连接同一版本竞争、写后丢响应、提交一半停止服务再恢复、用户撤权和账号删除。逐项断言业务数与回执；批次中已存五题不能生成第六题。模拟无客户端记忆，从新连接读事实完成续练。

### P1-C 训练、复测与用户控制

- 按 D、E 建证据和复测，先做读音、使役和被动的确定性夹具，再做用户造句评价。音频能力未接通时明确 UNTESTED。以可注入 Clock 测跨日和窗口外复发。
- 页面增加按维度查看证据、排除误判、恢复或删除、保留原答的单独设置。跨来源评价不可相加。删除流程覆盖回执、密文、评价、缓存和会话引用。旧客户端看不到已删除内容。

### P1-D 计划、教材、统计和聚合

- 按 F 增加学习目标和修订。完成九个场景的范围裁剪、稳定分页、首屏体积限制和详情查询。保留当前四种 scenario 的兼容响应。补录、跨午夜、重复活动及统计口径见 18。
- 用户能在网站查看并操作计划、资源阶段、活动纠错和下次继续事项。手机端验证长文本、离线、账号切换、返回前台与多标签页。用户未确认的推荐不能改变正式进度。

### P0-E 正式开放门槛

- 发布前必须完成 OAuth 令牌保护、签名密钥轮换和旧密钥验证窗口、授权与资源端错误语义、按账户和连接限流、审计脱敏、请求大小、代理流式响应、超时与撤销竞态。拒绝公网访问 /internal/ai/。覆盖登录、改密、停用、账号删除和独立撤销。
- 使用临时库和测试域名验证 Docker、代理、Inspector、两种真实 AI 客户端及浏览器完整回跳。关闭 OAuth/MCP 后网站与 Sites 独立可用。比较部署前后相邻服务状态。未获批准不得直接发布。
- 插件仓候选包按 [11](11-openai-plugin.md) 白名单构建，核对最新官方要求和开发者资格，准备可复位演示账户、公开隐私和支持页面、域名验证、正反例及实际审核测试证据。不得将服务器代码、演示密码、日志或任何内部 URL 放入插件包。

## 4. 网站页面与 API

当前网页接口均要求用户登录，POST 带 CSRF 及 X-Learning-Account。沿用 shared/api.ts 的调用方式。查询返回 Cache-Control: no-store，实际响应头需浏览器核验。新增管理接口建议集中在 /api/v1/oauth/study 下。

|页面|已有接口或拟议命令|页面状态和失败处理|
|---|---|---|
|授权管理|已有 POST /api/v1/oauth/connections、/{id}/revoke|显示应用、范围、到期；单独撤销，失败保持原状态，刷新确认|
|练习历史|已有 POST /api/v1/oauth/practice、/{session}/exclude/{attempt}、/{session}/delete|操作带原版本；排除后旧评价退出统计，删除前显示影响范围|
|插件收件箱|已有 POST /api/v1/oauth/inbox、/{batch}/decide|首批勾选、确认数量、409 重读；离线或本地积压时禁用。新增编辑需新版本请求，保存最终内容摘要防异体重放|
|学习中心|拟 POST /study/overview，date、modules、cursor|分开展示正式复习和 AI 活动，卡片可追到来源；无数据、无权限、网络失败分开显示|
|计划与资源|拟 POST /study/plans、/study/resources、/study/revise|列表和详情共用 ID，写入带 requestId、原版本、原因和字段白名单；冲突显示服务器新值|
|隐私|拟 POST /study/privacy、/study/export、/study/delete|导出和删除需近期重新认证、范围预览和确认。删除不默认连带正式卡片或 FSRS。审计不留正文|

拟议路径表中 /study 相对 /api/v1/oauth。界面不缓存用户间共享的学习 JSON。请求完成时比对当前账号和组件生命周期，切换账号时取消旧请求、清空内存，不展示旧用户数据。网站权限不能靠客户端隐藏按钮实现。

## 5. 复现命令

PowerShell 从主仓根目录执行。Node 22.12+、JDK 21、Maven、PostgreSQL 17。先检查本地安装与依赖缓存。缺 node_modules 时在对应目录 npm ci。PG 脚本使用 Maven 离线模式，先准备 Maven 依赖。不要并行运行两个写入 backend/target 的测试。

~~~powershell
Push-Location mcp-server
try { npm test } finally { Pop-Location }
Push-Location backend
try {
  mvn "-Dai.mcp.e2e=true" "-Dtest=AiOAuthIntegrationTest,AuthIntegrationTest,IntegrationProbeTest,DictionaryIntegrationTest" test
} finally { Pop-Location }
./mcp-server/tests/postgres.ps1 -PgBin 'C:\Program Files\PostgreSQL\17\bin'
Push-Location frontend
try {
  npm run build
  npm test
} finally { Pop-Location }
git diff --check
~~~

逐步核验退出码，PG 路径替换为本机真实 bin。PG 脚本会创建临时库并自动关闭，仅跑 AiOAuthIntegrationTest。Node 测试构建 dist 后再做跨栈联调。普通 mvn test 未传 ai.mcp.e2e 时跳过 Node 子进程。不要用全部测试绿灯掩盖跳过项。新增未跟踪文件需另查，git diff --check 不覆盖它们。

## 6. 十二个验收场景的剩余证据

完整输入依据[测试计划](08-test-plan.md)。下表按原编号追踪，均按合成数据测试。

|编号|现有切片|还需证明|
|---|---|---|
|1|电话词条接收、忽略句子、详情回查|補足从网页操作到另一客户端候选，原进度和旧表逐项比较|
|2|读音错答和续答|使役与被动混淆、隔日作答、原答许可及纠错链|
|3|EP7 泛听、过期版本失败、精听待办|生词整理阶段独立完成，失败事务无孤立活动|
|4|五项计划完成两项，次日截止日查询三项未结|可控时钟跨日后仍未结，无虚构错题|
|5|多连接和网站确认|同时写不同模块、次日换端一次恢复并按权限裁剪|
|6|到期、撤销过滤和独立读音答对|混入评分字段的全链拒绝、旧表与正式查询双重比对|
|7|单项请求幂等、跨连接重复事件和五类回执，十词五次作答一评价混合批次在第二个活动组中断后跨实例恢复|真实断网、收件与评价事务中断、整套服务冷启动恢复|
|8|同版本竞争一胜一冲突，重读后成功|批次与网页并发、撤权等待锁和大批量压力|
|9|按错误次数查询|长期错点独立于报表窗口，复测重开|
|10|模拟连接单独撤销、刷新重放、改密失效|两种真实客户端、旧票据和代理缓存验证|
|11|两个连接、三个独立进程从五题已答恢复至第六题待答并结束，见 17|真实客户端删除聊天后换端续练|
|12|仅读音建议|识字正确、听辨错误、发音未测的独立证据和重算|

## 7. 用户决策与交接记录

不阻塞本地开发的默认选择：原答留存关闭、只用合成数据、插件仓不公开推送、网站用户确认新卡、正式调度只读、业务无外部付费模型依赖。公开前需由负责人确认展示主体与支持邮箱、域名及回调、客户端注册方式、数据保留期限和删除政策、演示账号、是否允许原答保存。任何真实密钥只通过服务端安全配置。

交接时逐项写明本轮任务、涉及文件、迁移版本、执行命令、测试样本和断言、未验证部分、下一项工作。若测试未通过，附脱敏的首个错误与复现命令。严禁将原始 Cookie、OAuth 令牌、个人学习数据和服务器连接资料粘贴到交接记录。
