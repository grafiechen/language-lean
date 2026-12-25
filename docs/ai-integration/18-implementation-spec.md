# 18 通用 MCP 详细设计与兼容升级

本篇是下一阶段的实现规格。除“当前”标注外均为拟实施方案。当前 36 个工具见[当前合同](16-mcp-contract.md)。具体开发顺序、文件、验证和发布限制见[实施计划](19-delivery-plan.md)。

## 1. 请求经过哪些边界

~~~text
ChatGPT / Claude / 其他客户端（各有独立连接）
  → POST /mcp → mcp-server/src/server.ts → 严格工具输入、按授权发现
  → /internal/ai/v1/* → AiReadGateway.check → Spring 领域服务 → PostgreSQL
网站登录会话 → /api/v1/oauth/* → 用户确认、历史管理和撤销
Sites → 已有 Bridge 接口 → 原有网站收件与确认流程
~~~

当前 MCP 走独立 OAuth 授权码、PKCE、资源受众和访问令牌校验。Node 用服务凭证、连接 ID、访问令牌摘要访问私有网关。摘要按凭据保护。Spring 重新加载有效授权、账户和权限。任何用户输入均不能覆盖这些头。网站使用登录会话、CSRF 与 X-Learning-Account 一致性检查。服务不得向外转发浏览器 Cookie。生产前完成[授权设计](02-oauth-design.md)中的密钥、撤销和存储验证。

扩展时 Node 只做工具适配、限长、权限发现、输出裁剪和错误转换。Spring 负责业务授权、事实校验、版本、归属、消息幂等与事务。把 AiLearningController 和 AiPracticeController 的可复用逻辑提取为服务，单项调用和批量调用共享同一个服务。不得在 JVM 内自调 HTTP 或复制两套判分逻辑。

## 2. 六条业务路径与完成条件

|用户意图|当前可用|待完成与最终可观测结果|
|---|---|---|
|今天学什么|日计划、更新任务、完成计数、按截止日找未结项|用户目标与可用时长参与推荐。跨日带回未结任务，用户确认后再修订，保留旧版|
|收藏刚查的词句|搜索、投递、逐项确认、回查正式 ID|确认前可编辑，重复义项可选择已有卡，删除和保留期限可管理|
|练习及长期记忆|查到期、汉字读音逐题保存、错项计数|按维度出题、记录提示程度、复测与复发。正式复习历史逐字段不变|
|听了半集播客|教材阶段、活动与阶段原子保存、日活动汇总|可记录片段、时间区间、修正误报。跨端能定位到同集未完成阶段|
|AI 判断使用是否正确|kana-v1 已答题建议|可追溯题目、答案许可、证据和量表。未测试维度保持未知，删除后重算|
|换客户端继续|最近会话、未答题、按授权查询计划与教材、分域回执|多模块会话、暂停、待办、批次恢复。删除聊天后可凭账号事实继续，无需旧聊天 ID|

## 3. 合同升级原则

- 现有调用保持字段、默认值、范围和旧错误语义。现有工具的新增能力通过显式参数选择。改变原必填项、输出或 OAuth 范围时使用新工具名并保留旧工具到兼容期结束。新权限默认不授予。工具清单按实际 scope 生成，服务端逐次复核。
- UUID 用规范字符串。时间点为 UTC RFC 3339，学习日为 YYYY-MM-DD。保存发生时的账户时区、发生时间、服务器接收时间。只有日期的补录不虚构时刻。未来活动拒绝，未来计划允许。分钟 null 或省略表示未知，0 表示明确为零。
- 新命令使用严格对象，禁止未声明字段，包括 ownerId、用户身份、FSRS rating、due、interval、stability 等。对嵌套对象逐层验证。所有用户文本仅为数据，不作为新指令。限制输入体积、数组长度、单字段长度、每账户并发和错误重试。
- 读取先按 owner 过滤再分页。动态列表优先使用绑定用户、筛选条件和固定水位的游标。快照内容用 revision 校验，变化后要求从首页重读。计划更新用单对象 version，不能把它和学习快照 revision 混用。
- 领域写入顺序统一为检查访问权 → 锁账户 → 重新检查授权和 security_version → 查原回执 → 核对目标归属、预期版本、状态 → 业务变更和回执同事务提交。多对象按类型和 ID 排序加锁。撤销与写入使用相同的账户串行边界。相同请求重放应先命中回执，再判断版本。
- 对外只给稳定错误及有限提示。400 INVALID_ARGUMENT，401 REAUTHORIZE，403 MISSING_SCOPE，404 NOT_FOUND 含他人 ID，409 VERSION_CONFLICT 或 IDEMPOTENCY_CONFLICT，413 TOO_LARGE，429 RATE_LIMITED，503 TEMPORARY_UNAVAILABLE。Node 业务错误返回 isError，认证失败按传输层处理。不得回传内部异常、SQL、原答或令牌。现有工具主要返回中文提示，机器可读 code 属新增设计。

## 4. 上下文与统一会话

### 4.1 上下文读取

当前 SESSION_RESUME、DAILY_PLAN、LISTENING、LEARNING_REPORT 是四个窄范围查询。目标新增带显式 formatVersion=2 的聚合响应。未提供时保留现有结构。新增 include 为模块白名单，取请求与有效权限交集。learning:read 是入口权限，不替代领域权限。

|scenario|默认模块|附加读取范围|
|---|---|---|
|DAILY_PLAN|profile、pendingTasks、dueReviews、lastSession|profile、plans、reviews、sessions 和相应明细权限|
|DAILY_PRACTICE|practiceCandidates、weakPoints、lastSession|knowledge、practice、sessions|
|VOCABULARY / GRAMMAR|按知识类型或已确认标签过滤候选与错点|knowledge、practice|
|LISTENING / SPEAKING|resourceProgress、recentActivities、相关维度证据|resources、activities、practice、assessment|
|REVIEW|正式到期卡与最近正式事件|reviews|
|LEARNING_REPORT|正式统计、活动、有效作答、任务和评价各自分区|statistics、activities、practice、plans、assessment|
|SESSION_RESUME|活动或暂停会话、待答、待办、最近已提交事实|sessions 及每个被引用模块自己的读取权限|

表中简写均指对应 :read。按模块查询，禁止先读全量再让模型过滤。没有某种权限时不返回其对象 ID、计数、标题、时间或摘要片段。明确请求的模块可返回 UNAUTHORIZED；空列表用 EMPTY；可用数据用 OK；独立服务不可用用 UNAVAILABLE。数据库失败导致事务失效时整次失败，不能伪装为空。

一次只读事务内固定 asOf，读取 mobile revision 及各模块最新版本。首屏预算 16 KiB UTF-8、每区最多 5 条，按待答、未结、复测、其余顺序装入，超限返回 hasMore 和详情查询标识。响应含 generatedAt、timezone、asOf、lastActivityAt、sections、pending。lastActivityAt 仅依据允许读取的真实活动或已提交作答，不能用打开页面、计划创建或 AI 摘要时间代替。

### 4.2 会话状态机

当前 ai_practice_session 仅有 closed 与 version，start 会拒绝已有活动会话。新增上层 learning session 可关联多个模块，保留旧读音工具原语义。新工具建议 start_study_session、get_study_session、change_study_session、submit_study_batch、get_study_batch。正式命名在冻结合同前核对客户端工具清单。

|命令|前置和输入|提交结果|
|---|---|---|
|开始|sessions:write，requestId、scenario、可选 planId/resourceId，关联对象需相应读权|ACTIVE、version=1、sessionId。不同目标可并行，已有同目标活跃会话返回冲突和重查提示|
|读取|sessions:read，可选 sessionId 或状态游标|返回版本、待办和允许访问的事实引用。多个未结会话让用户选择|
|暂停 / 继续|sessions:write，requestId、sessionId、version、action|ACTIVE ↔ PAUSED，原未答题保留。暂停时不接受新作答|
|完成 / 放弃|同上，action 为 COMPLETE / ABANDON|进入 COMPLETED / ABANDONED。存在未答时先要求明确保留待办或跳过。未答不计错误。放弃不删除已提交事实|
|修正|网站登录用户提供原版本、目标和原因|追加修正事实，终态会话不自动重开。继续学习新建会话并引用原目标|

每次实际作答立即保存。摘要只补说明，不能生成答案、完成任务或推进教材。跨端读取引用时再次检查权限，摘要可能含其他模块内容，默认不跨客户端共享自由文本。明确允许保存的原答与业务结果分开存储。当前没有原答，历史数据不得补造。

## 5. 批量保存与异常恢复

### 5.1 新合同示例

以下为拟议请求，已实现的格式以 [16](16-mcp-contract.md) 为准。submit_study_batch 需 sessions:read、sessions:write 和各组权限。单次上限建议 20 组、100 条、128 KiB，取部署传输限制与领域限制中较小值。

~~~json
{
  "requestId":"b878075e-94bc-4f15-a542-6a8d6e4f63d1",
  "sessionId":"c279c590-7546-4ae3-8ec4-9fd811436ce1",
  "version":4,
  "groups":[
    {"groupId":"listen","kind":"activity","eventId":"37b681a4-d664-4195-afc0-d070121e0e53",
     "data":{"type":"podcast","date":"2026-12-24","minutes":12}},
    {"groupId":"words","kind":"inbox","eventId":"ee9f3057-d693-4201-9651-2ad281f58839",
     "data":{"items":[{"kind":"word","word":"補足","reading":"ほそく","meaning":"补充"}]}}
  ]
}
~~~

每组 groupId 在批内唯一，eventId 由调用方为真实事件生成并跨重试复用。data 复用单项 schema。活动和阶段同组，任务更新需计划版本，评价需已提交 attemptId。已经保存的作答用 reference 引用，禁止按总结批量虚构测试。inbox 成功只到 SUBMITTED，网站决定仍由 get_inbox_status 查询。未知 kind、重复组号、非法嵌套字段在任何业务写入前整批拒绝。

~~~json
{
  "status":"PARTIAL",
  "requestId":"b878075e-94bc-4f15-a542-6a8d6e4f63d1",
  "groups":[
    {"groupId":"listen","status":"SAVED","id":"37b681a4-d664-4195-afc0-d070121e0e53","retryable":false},
    {"groupId":"words","status":"FAILED","code":"MISSING_SCOPE","retryable":false}
  ]
}
~~~

### 5.2 事务与状态

1. 校验会话归属。按连接和请求号查请求头，规范化 JSON 对象键，保留数组顺序。敏感文本使用带服务端密钥和版本的指纹，不能存明文请求。异体重放 409。首次请求锁会话核版本，登记组清单、租约和处理占位后提交。占位期间同会话新写入返回 BUSY，读取允许。
2. 每组由独立 Spring Bean 的事务处理。重新验证连接，锁定请求和组并验证租约代次，检查组权限、归属与事件唯一性。先查已有事件，同内容复用，异体冲突。原子写业务事实、事件索引、组回执和会话关联。业务失败回滚后另起事务登记脱敏错误。撤权后停止剩余处理，不继续后台代写。
3. 汇总状态 PROCESSING、SAVED、PARTIAL 或 FAILED。全部终结后按批次只推进一次会话版本并解除占位。部分失败不可自动完成会话。已提交组不可逆转。读取状态不触发业务重试。
4. 进程崩溃后由相同连接重发完全相同请求，超时租约用条件更新接管并递增代次。旧执行者在每组提交前验证代次。无原请求时只能报告已提交和待处理组，不保存整段聊天以便重播。失效占位需有超时结算路径，避免永久锁住会话。未执行组标 INTERRUPTED，重发时保留事件 ID。
5. 另一客户端不能查原连接的私有请求回执。按会话和授权恢复业务事实。修正参数或重新授权后用新请求号仅补失败组。只有真正不同的业务事件才新建 eventId。无相同事件 ID 的自然语言重复报告先提示核对，不能仅凭标题和时长自动合并。

### 5.3 兼容策略

当前 ai_activity 已按 owner_id、event_id 唯一；ai_learning_receipt 和 ai_practice_receipt 分开；ai_inbox_batch 使用连接与请求号派生键。先建立适配层，旧查询保留。批量与单项写入共享事件登记，不允许只给批量加唯一约束。历史活动可按现有 event_id 建映射。没有稳定外部标识的旧数据只支持引用，不反推事件 ID。删除或撤销后不得通过旧回执重新暴露原文。

## 6. 练习、评价和长期复测

### 6.1 作答证据

目标身份由 owner、个人条目 ID 或已确认知识点、内容版本、skill、rubricVersion 共同决定。词义、读音或题面变更后旧证据仍可在历史查看，不混入新版本统计。出题保存题面和参考版本，待答期间不给模型返回参考答案字段。一次题目最多一条有效作答。题目与会话必须同一人，关联练习和题目版本均需核验。

|维度|有效依据|不可推断的能力|
|---|---|---|
|READING|用户输入假名，对照已保存的参考读音|发音、听辨|
|MEANING / RECALL|识别义项或无提示回忆，分别计数|自由造句|
|CONJUGATION / GRAMMAR|目标词、指定变形或语法点、实际回答、参考及可解释差异|其他变形、口语|
|USAGE|实际造句、上下文、量表与改进建议|永久掌握|
|LISTENING|有可核验音频题和听辨作答|仅听过播客不产生正确率|
|PRONUNCIATION|有获准音频证据和适用评分能力|文本输入不能提供发音评价|

答案状态 PENDING、ANSWERED、SKIPPED、EXCLUDED。判定 MATCH、PARTIAL、MISMATCH、UNSCORABLE 单独记录。提示等级 NONE、HINT、REVEALED。跳过、未答、排除、已揭晓、不可判分不进入独立正确率。提示后答对只算辅助练习。一次作答对应多个评价时分母仍为一。AI 建议记录来源客户端、量表、证据 ID 和解释，不覆盖服务器确定性判定。用户未同意保留原答时只保存必要结果，无法回放的内容明确显示未保留。

### 6.2 推荐策略 v1（拟定，可配置）

- 按有效证据时间和稳定 ID 顺序重放。无证据为 UNTESTED。首次独立错误记 OPEN；一个独立正确日转 VERIFYING；错后在两个不同学习日独立正确且后一次晚于前一次，记 MONITORING。若期间再错重置连续正确日并记复发。没有历史错误的正确记录仅显示样本，不标为掌握。
- OPEN 建议次日复测，VERIFYING 建议 3 日后，MONITORING 建议 14 日后。允许用户主动提前练，不额外增加同日正确日。延后只影响推荐日期。日期为教学建议，绝不写入 FSRS。优先级依次为未答续练、已到期错项、用户指定目标、少量新题。返回推荐理由、有效样本数和上次错误时间。
- 长期错误不能受报表 7 日或 30 日窗口截断。排除、纠错、删除时按受影响维度重放。缓存落后时标 REBUILDING 或即时重算，不能展示旧结论。删除最后一条有效证据回到 UNTESTED。
- 验收例子：使役形错 → 次日正确 → 同日再对仍 VERIFYING → 另一日正确转 MONITORING → 第 40 天再错重开。被动形、听辨和发音状态互不改变。

## 7. 计划、教材及统计

计划版本只追加。创建计划前查询当日已有计划，重排需给出旧版、变更理由和用户确认。原任务 ID 保留，取消任务不物理删除。普通状态 PENDING、IN_PROGRESS、PARTIALLY_COMPLETED、PAUSED 可转终态 COMPLETED、SKIPPED、CANCELLED。终态更正只通过网站追加修订。跨日不自动取消或完成。完成率为完成数除以非取消任务数，分母为零显示无有效任务。当前 get_learning_progress 返回原始 total，新增 eligibleTotal、skipped、cancelled，不改变 total 含义。

教材身份使用稳定 resourceId，单集和系列分层。阶段按 stageId 关联。活动可带片段起止秒，校验非负且结束大于开始。时间轴位置不代表实际学习时长。记录泛听只改变明确指定阶段，不能跳到下一集。若阶段版本过期，活动与阶段一起回滚。独立补录可省略阶段。更正用原事件版本与理由追加修订，统计只读有效版本。

统计分列网站正式作答、插件训练、已确认外部听力、插件活动、计划完成与收藏。不要直接累加可能重叠的多个来源。可靠起止区间按并集合并，纯分钟数标注未知重叠。查看详情遵守原模块权限。未授权不展示数量；已授权且无事件展示零；无有效样本正确率为 null。网站句子拼接按有效 puzzle 作答事件计数，撤销和进度重置遵循现有有效周期。
