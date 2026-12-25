# MCP 本地试点合同

本页记录可执行版本。早期矩阵是目标设计。当前共 36 个工具，含额外的 present_practice_question。实际可见工具取客户端令牌与当前有效授权的交集。逐项权限由 Spring 再次核验。站点登录、MCP、Sites 使用各自的认证通道。主仓提供服务，公开插件仓只依赖 HTTPS 入口和下列工具。

## 通用会话

- start_study_session 需 sessions:write，传 requestId、scenario 和可选 planId、resourceId。关联计划需 plans:read，关联教材需 resources:read。场景为 DAILY_PLAN、DAILY_PRACTICE、VOCABULARY、GRAMMAR、LISTENING、SPEAKING、REVIEW 或 LEARNING_REPORT。同账户相同场景与关联 ID 组合只允许一条未结束会话。
- get_study_session 需 sessions:read。默认列出进行中或暂停的会话，按最近更新时间分页，每页 10 条，offset 从 0 开始。可按 state 筛选或单独指定 sessionId。未授权计划或教材读取时隐藏相应 ID。
- change_study_session 需 sessions:read、sessions:write，传 requestId、sessionId、version、action。PAUSE 从 ACTIVE 转 PAUSED，RESUME 反向恢复，COMPLETE 和 ABANDON 分别转入 COMPLETED 和 ABANDONED 终态。写入返回 id、version、state、requestId、status。旧版本冲突时重新查详情。相同请求重试返回原回执，不能据此推断最新版本。
- V32 仅负责会话生命周期和计划、教材引用。完成会话不自动完成任务、阶段或单独的汉字读音练习。V33 支持活动关联与当前待办查询，独立待办尚待实现。当前 SESSION_RESUME 仍仅恢复读音练习，通用会话需显式调用 get_study_session。

### 关联活动与跨端待办

record_learning_activity 可同时传 sessionId、sessionVersion，另需 sessions:read 和 sessions:write。仅 ACTIVE 且版本一致时可写。会话绑定教材后需传相同 resourceId 并具备 resources:read。教材阶段更新用 version，会话用 sessionVersion。成功后返回新 sessionVersion，同一请求重试返回原回执。活动、阶段、事件、成功审计、会话版本、关联和回执同事务提交。旧版无会话调用保持独立。

get_study_session 按 sessionId 查详情时，按权限提供 planVersion 和 pendingTasks、resourceVersion 和 pendingStages。待办来自关联对象最新版本，即使会话已结束也不能视为结束时的历史快照。有 activities:read 时返回 recentActivities 和 hasMoreActivities。最多五条，按会话写入顺序倒序，仅含事件 ID、日期、类型和已填分钟数。无对应权限时整个区块省略。列表不含这些详情。

## 跨会话恢复

get_learning_context 需要 learning:read。工具发现仅列出当前令牌有权使用的场景。场景名大小写敏感。无可用场景时不注册此工具。

|scenario|额外权限|入参与现有响应|
|---|---|---|
|SESSION_RESUME|knowledge:read、practice:read、sessions:read|仅传 scenario。返回最近的 sessions 和 next。没有活动会话时 next 为 START，即使包含最近关闭的会话也不能继续往其中写|
|DAILY_PLAN|plans:read|可选 date 截止日及 offset。按最近更新扫描计划，排除晚于截止日的计划和已终结任务。不传日期时不筛选日期。取当前版本，不能用来还原历史某日状态|
|LISTENING|resources:read|可选 offset，仅列 podcast 和 video 中未完成阶段。返回的阶段顺序不代表用户已经听到某处|
|LEARNING_REPORT|activities:read|必传 date，禁止 offset。source 为 PLUGIN_ACTIVITIES。groups 按 type 汇总 events、knownMinutes 与 unknownDuration。空日返回空数组，未合并网站或 Sites 时长|

后两类列表 DAILY_PLAN、LISTENING 按原始计划或教材每页扫描 5 项，再过滤。因此 entries 为空时仍要查看 hasMore。继续查询使用 nextOffset。每项含 id、version、title、updatedAt、openCount 和最多两条 pending 预览。详情通过 get_learning_plan 或 get_resource_progress 读取。分页期间若数据变更需重读首页。除了 SESSION_RESUME，其他三类均带 generatedAt。当前未实现多模块 include 和一致性水位。

## 词库及投递

- knowledge:read 允许 list_dictionaries、search_knowledge 和 get_knowledge_detail。详情参数 id 为词句 UUID，返回词句、假名、释义、例句及快照版本，不返回个人备注。
- inbox:write 允许 import_learning。参数 requestId 为新的 UUID，items 是 1 至 100 个条目，输入总大小还受 256 KiB 限制。kind 为 word 或 sentence，word、reading、meaning 必填，example 可选。服务器生成 batchId 和依次对应的 itemIds。SUBMITTED 表示等待网站确认。超时后在原连接用原请求号、原内容重试，禁止换号重复投递。
- inbox:read 允许 get_inbox_status，按 batchId 返回待处理或已决定以及逐条结果。另有 knowledge:read 才返回可用的 knowledgeId。不同授权连接可按同一站内账号核对决定。
- 在首页插件收件箱同步后勾选接收，未选项会忽略。新增词句分别进入个人生词和句子收藏，不生成复习事件。按类型、原文、读音、释义进行 NFKC 规范化去重，同一词不同义项可共存。已有卡只关联，归档卡不恢复。确认事务提交后即可从插件读取结果。
- V30 用 ai_inbox_batch 和 ai_inbox_item 独立保存建议。每账户最多 50 批待处理。投递和整批忽略均不更新学习快照。相同连接重试相同 requestId 与内容返回原回执，内容不同返回冲突。
- 网页通过登录会话、CSRF 和 X-Learning-Account 调用 POST /api/v1/oauth/inbox，读取待处理总数、最早一批及快照版本。POST /api/v1/oauth/inbox/{batch}/decide 接受 revision 和 selected 条目 ID 数组。空数组忽略整批。有选中项时校验快照版本，过期返回 409。相同选择可重试，已决定后更改选择返回 409。
- 确认时按类型、文本、读音和释义做 NFKC 规范化匹配。新词加入个人生词，新句加入句子收藏。已有卡只补缺少的词单关联，保留原学习进度。归档卡跳过。决定与快照更新在同一事务中完成，清除建议原文，保留回执。插件无法调用网页确认操作。待处理内容和回执的保留期限仍需确定。

## 正式复习和练习

### 网站活用练习的可见范围

网页把活用作答保存在移动学习快照的 `conjugation.events`。现有 Sites 统计与开发版 `get_learning_stats` 共用 `BridgeQueries.statsFor`，只按有效 `reviews` 聚合评分，另计外部播客分钟数。两者均未统计活用作答。网页显示已同步时，客户端仍应将活用题量表述为「当前接口未提供」，不能据此推断用户当天做了零题。

后续建议单独提供按学习时区、日期和形式汇总的只读统计，分别统计正确、错误、不会、跳过和待确认。保持原统计口径和 Sites 响应不变。默认不返回用户原答、题目全文、测试答案或调度参数。验收需覆盖只有活用作答且常规复习为零、跨日、重复同步、撤权及跨账户隔离。

- reviews:read 允许 get_due_reviews、get_review_history。仅查询当前周期未撤销记录，排除已归档条目。到期按每张模式卡最新有效记录的 after.due 排序，不重算 FSRS，不含新卡。填空的实际可用性还需由学习客户端分词确认。历史按 id 查，最新在前。支持 mode、offset、limit，默认 20、最大 50，翻页须回传 revision，到期查询还要回传 asOf。
- [九项基础练习工具与网站纠错](15-plugin-practice.md)之外，get_weak_points 需 practice:read 和 knowledge:read。聚合有效、未排除的作答，按不一致次数列出至多 20 项。目标 ID、题面及读音必须与现有词库一致。不会推断掌握等级。
- record_ai_assessment 需 practice:read 和 assessment:write，以已答 attemptId 和 advice 保存单条 kana-v1 复测建议。每客户端每题限一次。get_ai_assessments 需 practice:read 和 assessment:read，每页 20 条。排除证据后停止返回，删除会话级联删除。建议禁止收录用户原答和敏感信息。尚未做跨维度评分。
- get_learning_stats 需 statistics:read，使用同步自评和已确认外部听力。插件单独记录的学习活动经 get_learning_history 查询，避免与已有统计重复相加。

## 学习计划与教材

- get_learning_profile 需 profile:read，返回日语、快照时区及已配置的每日额度。不猜测用户水平与目标。
- save_learning_plan 需 plans:write，创建 title、date 与 1 至 30 个 tasks 标题组成的日计划。get_learning_plan 需 plans:read，可指定 planId，或每页查询最近 10 个计划。update_learning_task 需 plans:read/write，提交 planId、taskId、version、state 及用户提供的 reason。完成、取消、跳过是终态。get_learning_progress 需 learning:read 与 plans:read，以 planId 查完成数与总数。
- create_learning_resource 需 resources:write，创建 title、type 和最多 30 个 stages。type 为 podcast、book、video、course 或 other。list_learning_resources 需 resources:read，按更新时间每页 10 条。get_resource_progress 同权限，按 resourceId 返回阶段 ID 和当前 version。
- record_learning_activity 需 activities:write。传独立 eventId、date、type，可附 minutes 和 note。未知时长省略。带 resourceId 另需 resources:read，完成阶段另需 resources:write、version 及 completedStages，更新和记录同事务。get_learning_history 需 activities:read，from 至 to 最多 90 天，每页 20 条。只反映用户记录的活动。缺少 resources:read 时省略 resourceId 和 completedStages。不得把 Sites 已计入的同一次听力再次投递。
- 上述列表用 offset，更新后从首页重读。计划和教材写入新版本。新写操作带独立 requestId，响应丢失时在原授权连接以完全相同的参数重试。get_submission_status 当前仅用于练习回执。不同连接重复 eventId 会被拒绝。终态修订、长期历史清理及网站计划管理界面仍待开发。

## 分组提交试点

submit_study_batch 和 get_study_batch 均需 sessions:read、sessions:write。只查询原连接的 requestId。分组输入示例见 [18 的 5.1 节](18-implementation-spec.md)。每次请求需活动会话的 sessionId、version、全新 requestId 和 1–20 个 groups。每组含唯一 groupId（1–64 个英数字、下划线或连字符）、eventId、kind、data。总计至多 100 条，内部请求上限 128 KiB。当前支持以下五类。

|kind|data|额外权限及结果|
|---|---|---|
|activity|与 record_learning_activity 相同，去掉 requestId、eventId、sessionId、sessionVersion|沿用活动、教材权限。成功返回 SAVED 和活动 ID|
|task|与 update_learning_task 相同，去掉 requestId|需 plans:read、plans:write。仅更新会话关联的计划，data.version 是计划版本|
|inbox|items，沿用 import_learning|需 inbox:write。成功返回 SUBMITTED 和 batchId（字段 id），用户仍需在网页确认|
|reference|attemptId|需 practice:read。返回作答 ID，同一会话再次用新事件引用同一作答返回 CONFLICT|
|assessment|attemptId、advice（最多 500 字符）|需 practice:read 和 assessment:write。返回评价 ID，不自动创建引用|

两组均只接受本人已有的 MATCH 或 MISMATCH 读音作答。只关联或评价，不新增作答，不改变 FSRS。具备 practice:read 时，会话详情返回 recentAttempts（最多 5 条，含 attemptId、practiceSessionId、verdict）及 hasMoreAttempts。排除后隐藏，删除练习时级联清理引用。

每批采用账户锁与逐组乐观版本校验。每个首次成功的组推进一次 sessionVersion，同时写入组回执。若另一客户端中途修改会话，后续组可能冲突。不存在占用会话的长期租约。当前实现有别于 18 中建议的整批只推进一次版本。SAVED 表示全部组均已处理成功，不能据此推断收件内容已入库。PARTIAL 或 FAILED 需逐组检查 code，失败组修正后以新 requestId 和当前版本单独补交。原批次同内容重放跳过已有结果；不同内容返回冲突。查询结果 PROCESSING 表示有 PENDING 组，需原连接用原始请求重发。NOT_RECORDED 仅表示本连接查不到。

V35 起，批量提交按账户、kind、eventId 唯一。另一客户端须先读当前会话版本，使用新 requestId，保留原 eventId、会话和完整 data（含业务版本）。对象键顺序可变，数组顺序保留。服务端核验对应写权限后，比对带密钥的内容摘要。同内容返回原成功状态及 reused=true，不推进版本。缺少 inbox:read 时复用收件组省略 id。SUBMITTED 只代表曾投递，最新决定请从原连接回执取得 batchId 后凭读取权限查询。换会话或改内容返回组级 CONFLICT。失败组不占用事件编号。V34 历史组缺少独立摘要，只用原连接和原请求重试。独立投递、Sites 与批量投递之间不承诺去重。活动组写入进程中断后可由另一实例接管，见 17。V36 已验证混合批次在第二个活动组中断后的接管，收件及评价事务内部的进程中断仍待演练。

## 辅助学习写入回执

get_learning_receipt 使用 learning:read，输入原 requestId。查询仅限原授权连接，并检查原操作所需权限。SAVED 返回 operation、id 和适用时的 version，仅代表提交时的结果。后续状态以对应查询工具为准。operation 取 studyStart、studyChange、savePlan、task、createResource、activity 或 assess。

NOT_RECORDED 表示当前连接查不到该回执。切换客户端、删除练习或并发写入尚未提交时都可能出现。UNAVAILABLE 表示旧回执缺少可核验的操作类型。两者均应先查对应列表或历史，避免换编号重复写入。活动重试同时保留 eventId 和 requestId。收件箱继续按 batchId 调用 get_inbox_status。

## 验收边界

V29 增加独立辅助记录表，V28 存练习。插件工具默认依赖 OAuth 配置，原有 Docker 部署不会自动开启 OAuth，但 Flyway 正常升级会运行新增迁移。测试方法见[服务说明](../../mcp-server/README.md)。本地 HTTP、H2 与临时 PostgreSQL 17 联调不代表真实 ChatGPT 插件、生产 PostgreSQL、代理或目录审核通过。
