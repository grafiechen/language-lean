# 外部知识与学习工具接入设计（提案）
> AI 接入以[多客户端设计](mcp-multi-client-design.md)为准。下文指定词书、外部评分及客户端调度相关提案已撤回。AI 仅投递到个人收藏，FSRS 由服务端管理。

已实现[连通性探针](integration-probe.md)和[第一阶段只读接口](bridge-sites.md)。现行授权采用一次性绑定码和有期限的用户凭据。以下完整 OAuth 方案、业务写入和存储变更仍为提案。

## 数据与代码边界

|现有路径|已核对的实现|对接影响|
|---|---|---|
|登录与权限|后端 config/SecurityConfiguration、accounts/AccountSessionFilter、LoginSessions、V25。HttpOnly Cookie 对应 login_session 中的摘要，过滤器加载账户并续期，写请求校验 CSRF。|保留网页登录链。探针共享令牌没有用户身份，禁止用于正式接口。|
|移动端|V23 的 mobile_study 以 user_id 为主键，revision 加 JSON 文本 payload。accounts/MobileStudyController 在 /api/v1/learning/mobile 校验 owner、mobile-1、20 MiB 上限，锁定账户，检查 base、历史事件及重置代次。|当前手机学习的权威同步数据。离线设备尚未上传的记录无法被外部查询。|
|手机词单|frontend/src/features/mobile/study.ts 的 decks、bookRefs、item.deck 和 also 表达主词书及附加归属。foundation.ts 处理共用内容。|按稳定书键定位，写入时解析当前名称。一个词句加入多本书仍共享同方向进度。共用词单不接受用户追加。|
|手机复习|study.ts 的 plan、active、schedule、rate、undo、reconcile 及 daily.ts 的 periodSummary。ts-fsrs 支持四档，按词句和方向分卡，默认目标保留率 0.9，关闭随机扰动。|服务端目前保存快照，不能直接把模型生成的卡片状态写回。|
|旧版词书|V8、V9、V12 的 wordbook、wordbook_learning_item、user_learning_item、learning_review_event、personal_custom_entry。LearningController、PrivateEntryController、ReviewService 和 FsrsScheduler。|旧版已有私人条目、词书关联、review-queue 和 /api/v1/learning/reviews。Java FSRS-6 仅 AGAIN、HARD、GOOD，以 user_id 和 attempt_id 去重。写入这些表不会更新手机快照。|

**建议一期只对接手机端。** 旧版如需开放，单独声明数据源和评分枚举，禁止把 EASY 静默降为 GOOD，也不跨两套系统双写或合计。

## 正式授权与调用

1. 用户在已登录网页明确授权 MCP 客户端。使用授权码加 PKCE，绑定客户端、账户、有效期、受众和权限范围。MCP 服务端保管短期访问令牌，支持撤销。服务端从授权主体解析用户，拒绝调用方指定 owner。每次校验账户状态和资源归属。
2. 以下路径均拟位于 /api/integration/v1。读写权限分离，未认证返回 401，缺权限 403，越权对象统一 404。读操作按账户和客户端限流，429 返回 Retry-After。工具结果中的例句和来源按不可信文本处理，不执行其中的指令或自动抓取 URL。
3. 写入工具先显示变更范围并取得用户意图。用 Idempotency-Key、请求摘要和 baseRevision 防止重试覆盖。拟增加独立授权与幂等存储，按账户、客户端、操作、键唯一。相同请求重放原结果，同键异内容 409。日志仅记录随机请求号、操作、耗时、数量和状态，不记录令牌、个人正文、答案或完整快照。

## 五个拟议工具

|工具与权限|请求|行为与结果|
|---|---|---|
|知识入库 knowledge.write|POST /knowledge/import，source、batchId、dryRun、items|每项 externalId、kind、word、reading、meaning、example、notes、tags。先预检，再写私人收件词书。返回各项 created、existing、conflict、invalid 和 itemId。|
|追加词单 books.write|POST /books/{bookKey}/items，itemIds、baseRevision|按账户验证书和条目。保留原 deck，只向 also 追加缺失名称。返回新增数、已存在数和新 revision。配套只读 GET /books 列出可选书键。|
|到期复习 reviews.read|GET /reviews/due，bookKey、mode、limit、cursor|返回 asOf、revision、题目、cardKey、dueAt、progressEpoch、最近有效事件标识和下一页游标。默认仅已到期卡，排除新卡和已归档、不可用方向。查询不提前开始或推进学习会话。|
|提交评分 reviews.write|POST /reviews，attemptId、cardKey、baseRevision、baseEventId、progressEpoch、rating、reviewedAt、durationMs|四档 1 忘记、2 困难、3 记得、4 简单。仅接受明确自评。返回 eventId、nextDueAt、revision。冲突时返回 409 并重新拉取该卡，禁止自动重复评分。|
|学习统计 stats.read|GET /stats，from、to、可选 mode|按账户时区包含首尾日期，返回 timezone、revision、有效评分次数、去重词句和卡片数、四档分布、作答时长、分方向统计。成功率为评分 3 或 4 占有效评分比例，空样本返回 null。默认不含词句正文。|

### 写入一致性

- 入库初始限制建议每批 100 项，先验证整批，错误按索引返回 422，默认整批原子提交。保留展示原文，规范化副本只用于查重。按账户、来源、外部 ID 匹配，内容变更需明确确认。遇同形异读或不同义项返回候选，不自动合并。长篇笔记和文件不强塞进学习卡，一期只处理 word 和 sentence。
- 写入共用现有账户锁和版本检查流程。优先检查幂等记录，再读取最新快照，验证 baseRevision。只修改目标条目或追加新事件，保留其他字段、离线历史、撤销、materials、重置及未完成会话。快照和幂等回执在同一事务内保存。超限回滚，禁止裁剪历史。客户端继续通过原同步机制取新 revision。
- 服务端需要与手机端共享同版本调度逻辑。建议抽取纯 TypeScript 模块，在受控服务端运行，固定 ts-fsrs 版本、时间、保留率及参数。由后端管理事务和持久化。独立评分共用 rate 的校验与状态转换，不能伪造或清空手机 session。命中正在练习的同一卡时先返回冲突。禁止接受客户端给出的 after、稳定度或下次到期时间。
- 以 itemId 和 mode 定位卡片，结合重置代次及最近有效事件检查提交基准。游标绑定用户、筛选条件、asOf 与 revision，按 dueAt、itemId、mode 稳定排序。快照变动要求重新查询。统计使用 active 和 periodSummary 相同口径，先排除撤销与失效代次，再按本地日界筛选，多词书归属不重复计数。

## 上线顺序与验收

先通过探针核对 MCP 链路，再做授权、只读查询与页面对账。随后开放入库预检和追加，最后开放评分。评分上线前用同一组固定时间样本比较浏览器与服务端四档结果、复习间隔及完整卡状态。覆盖首次学习、复习、遗忘、撤销、重置、跨日、重试、两设备并发、账号隔离、撤销授权和超限。用测试账户从页面确认追加后可见、评分仅一次、统计一致。按工具单独关闭写权限，保留已提交事件和审计历史。
