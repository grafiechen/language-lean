# 01 架构和学习事实

~~~mermaid
flowchart LR
  C[ChatGPT / Claude] -->|HTTPS| M[通用 MCP 资源服务]
  C -->|登录授权| A[Spring 授权服务]
  M -->|内网固定接口| G[Spring 集成入口]
  G --> A
  G --> Q[只读学习查询]
  G --> W[会话与 AI 记录]
  G --> I[待确认收件箱]
  S[Sites] --> B[现有 Bridge v1]
  U[Vue 网站] --> F[正式学习流程]
  U -->|本人确认| I
  I -->|网站确认后入库| F
  Q --> D[(PostgreSQL)]
  W --> D
  F --> D
  B --> D
~~~

在现有 Spring 进程内分权。MCP 负责协议协商、鉴权、白名单、Schema、取消和限流。Spring 负责最终归属、规则、版本和事务。Vue 保留独立学习，增加连接管理、AI 中心、计划、阶段、逐项收件和隐私控制。客户端负责教学，服务器按结构化事实计算。无模型密钥、无后台模型调用，MCP 不带数据库驱动。OpenAI 包独立。

## 事实边界

- 正式学习以网站最新已同步的有效事件为准，保留撤销、重置、方向和版本。显示数据截至时间或未知，首版不混入旧三档。AI 不参与正式排程。服务端统一调度单独立项，不能以此次接入改变已有学习行为。
- USER_REPORTED 为用户自述活动和理解程度。仅服务器按已知题库及版本化规则核验的答案可算 OBJECTIVE_TEST。自由判分和评语归 AI_ASSESSMENT。SYSTEM_CALCULATED 用于聚合。保留来源 ID，客户端不能自选权威级别。
- 收藏经网站确认，词入个人生词，句入个人句子收藏，保持未学习。语法、搭配、活用、助词、数字、日期、助数词、职场及面试表达按分类、标签和关联扩展。非词句先入个人笔记，不造卡。
- 语言、目标、时区、可用时间、能力维度、阶段、难度按账户配置。站点偏好作为默认，用户覆盖优先。

## 业务会话

MCP 传输、OAuth 授权、业务 sessionId 分离。多场活跃时由用户选择。每题独立保存，未答题只存题面及 PENDING，续练隐藏答案。摘要引用已存记录及待办，与事实冲突时以事实版本为准。关闭聊天不改变状态。显式结束允许携带未完事项。终态仅可追加关联更正。

~~~mermaid
stateDiagram-v2
  [*] --> ACTIVE
  ACTIVE --> PAUSED
  PAUSED --> ACTIVE
  ACTIVE --> COMPLETED
  ACTIVE --> ABANDONED
  PAUSED --> ABANDONED
~~~

get_learning_context 在同一只读快照内按 include 和授权取交集。DAILY_PLAN 取目标、空闲时间及未结任务，DAILY_PRACTICE 取候选与错因，VOCABULARY、GRAMMAR 按类型过滤，LISTENING、SPEAKING 取阶段，REVIEW 取正式到期，LEARNING_REPORT 取统计，SESSION_RESUME 取待答、最近提交和待办。每区默认 5 条，首屏 16 KiB，超出分页。返回 generatedAt、timezone、asOf、lastActivityAt、各区版本、来源、hasMore 和状态。无权限区不返回数量。

## 统计

按发生时账户日期计算今日、7 日、30 日和自定义区间。活动 ID 只计一次，任务、测试和会话仅引用。可靠时段按并集，纯时长重叠标记待核对。旧听力按原批次唯一映射。计划与实际分钟分列，null 未知、0 明确零。学习天数只计实际活动或作答日。完成率为已完成除以非取消任务，跳过单列。词与句按个人 ID，卡按 ID 加模式，正式复习按有效复习事件，AI 测试按作答 ID，投递与接受分列。分维度正确率只取可判定的独立作答，部分正确单列，分母为零返回未测试。趋势按同标准分组，带样本数和记录游标。
