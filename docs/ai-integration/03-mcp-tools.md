# 03 工具矩阵及参数合同

最终建议 29 个工具，按权限与阶段过滤 tools/list。原 26 项的摘要保存并入会话提交，阶段更新并入活动，另增会话开始、读取、批量提交、结果查询和资源创建。旧名只保留在 Sites。模型可选工具应按场景缩小，不提供自由路径或通用修改器。

## 通用 Schema

以下是设计级字段合同。路径统一加 /internal/ai/v1。R 为 GET 只读，A 为 POST 追加，U 为 POST 可更改既有业务状态。行为注解按 readOnlyHint、destructiveHint、idempotentHint、openWorldHint 排列，R 为 真/假/真/假，A 为 假/假/真/假，U 为 假/真/真/假。U 保守标注可能替换或取消，所有写的幂等性以原请求原键为限。服务只操作受控账户内数据。注解不授予权限。

- ID 为 UUID，旧词书 key 为不透明字符串 ≤160 字符。? 可省，[] 数组。范围为 from、to 两个 ISO 日期，默认近 7 日，上限 90 日。页为 cursor? 字符串 ≤512、limit? 整数 1–50。日期按学习账户时区，时间为带偏移 ISO。短文本 ≤160、题面/答案 ≤2000、说明 ≤1000、标签 ≤10 个。枚举仅允许约定值。严格对象拒绝多余字段和身份参数。
- 写必带 requestId、occurredAt、schemaVersion=1，学习过程带 sessionId，逐项带 eventId。更新传预期 version 整数。R 可安全重读，错误组 Q 含参数无效、无权限、资源不存在及暂不可用。A 加防重键与写错误组 W，U 另加版本冲突 C。所有写返回回执及版本。详见 [恢复规则](04-learning-workflows.md)。
- 输出统一为 structuredContent 包含 status、data、version、asOf、source、nextCursor?、issues?，另给简短文本。字段级最小披露。空集合 EMPTY、未产生 NOT_RECORDED、无权 FORBIDDEN、暂不可用 UNAVAILABLE、失败 FAILED、部分 PARTIAL。鉴权失败优先走 HTTP。表中“新”指 [新增表](05-database-design.md)，“现”指只读复用，无表变更。

|工具|何时用及输入|data 主要字段|scope|行为/错误|Spring 路径|复用及存储|
|---|---|---|---|---|---|---|
|1 get_learning_context|开场 scenario,date?,include[]?|sections[],pending[],lastActivityAt|learning:read 加各区读|R/Q|/context|新聚合，无专表|
|2 get_learning_profile|偏好，空对象|goals[],level,language,timezone,minutes,focus[]|profile:read|R/Q|/profile|站点偏好+新 profile|
|3 get_learning_plan|日周安排 范围,页|plans[],tasks[],revision|plans:read|R/Q|/plans|daily 展示+新计划|
|4 save_learning_plan|制定或调整 planId?,version?,范围,goals[],tasks[1..30],reason|planId,revision,taskIds[]|plans:write|U/WC|/plans/save|新计划及修订|
|5 update_learning_task|实际进度 taskId,version,state,evidence,actualMinutes?|taskId,state,version|plans:write|U/WC|/tasks/update|新任务及修订|
|6 get_learning_progress|执行情况 范围,planId?|completed[],open[],stages[]|learning:read 加对应读|R/Q|/progress|新任务与阶段聚合|
|7 list_dictionaries|选集合 kind?,页|key,name,kind,counts[]|knowledge:read|R/Q|/collections|现 books 加个人集合投影|
|8 search_knowledge|查重 query,kind?,key?,tags?,source?,state?,页|matches[id,reading,sense,type,state]|knowledge:read|R/Q|/knowledge|现词句+新索引|
|9 get_knowledge_detail|核对义项 id|term,reading,meaning,examples[],learningState,dimensions?|knowledge:read 加可选 practice:read|R/Q|/knowledge/{id}|同上+训练|
|10 import_learning|收藏 items[1..100]|batchId,itemIds[],pending|inbox:write|A/W|/inbox|复用 Bridge 校验+新批次|
|11 get_inbox_status|核对接受 batchId?,页|state,items[id,state,knowledgeId?]|inbox:read|R/Q|/inbox|新条目+旧决定映射|
|12 get_due_reviews|正式到期 mode?,key?,页|snapshotRevision,cards[id,mode,dueAt]|reviews:read|R/Q|/reviews/due|现快照，对照 due_now|
|13 get_review_history|历次自评 id,mode?,范围,页|events[at,mode,rating],epoch|reviews:read|R/Q|/reviews/history|现 active 语义|
|14 get_practice_candidates|下一题 skill?,reason?,limit?|targets[],reasons[],suggestedAt|practice:read 加 knowledge:read|R/Q|/practice/candidates|新题目与策略聚合|
|15 record_practice_result|出题或实答 attemptId,phase,question?,answer?,dimensions[],followUpOf?|attemptId,state,resultIds[]|practice:write|U/WC|/practice/results|新题目及结果|
|16 get_practice_history|续答 sessionId?,targetId?,skill?,范围?,页|attempts[],pending[],changes[]|practice:read|R/Q|/practice/history|新题目及结果|
|17 list_learning_resources|选教材 type?,parentId?,页|resources[id,title,type,parent]|resources:read|R/Q|/resources|新资源|
|18 create_learning_resource|新增教材 title,type,parentId?,stages[0..30]|resourceId,stageIds[]|resources:write|A/W|/resources|新资源及阶段|
|19 get_resource_progress|续学 resourceId,页|stages[],lastActivity,currentVersion|resources:read|R/Q|/resources/{id}/progress|新进度|
|20 record_learning_activity|自述 type,minutes?,resourceId?,stageChanges[]?,speed?,repeats?,note?|activityId,progressVersions[]|activities:write，有阶段另需 resources:write|U/WC|/activities|新活动+进度|
|21 get_learning_history|回顾 范围,type?,resourceId?,页|activities[],minutesKnown,unknownCount|activities:read|R/Q|/activities|新活动与旧听力去重|
|22 get_ai_assessments|分标准趋势 targetId?,skill?,范围,页|assessments[],evidenceLevel,groups[]|assessment:read|R/Q|/assessments|新评价|
|23 record_ai_assessment|评价 evidenceIds[1..20],rubric,revision,dimensions[1..10],context|assessmentId,state|assessment:write 加 practice:read|A/W|/assessments|新评价及证据|
|24 get_weak_points|解释薄弱项 skill?,范围,页|targets[],samples,reasons[],lastSeen|practice:read，加评价时需 assessment:read|R/Q|/weak-points|新结果动态计算|
|25 get_learning_stats|报告 范围,metrics[]?|counts,durations,denominators,traceCursor|statistics:read 加各明细权限|R/Q|/stats|BridgeQueries+新聚合|
|26 start_learning_session|开始 scenario,planId?,resourceId?|sessionId,state,version|sessions:write|A/W|/sessions|新会话|
|27 get_learning_session|续学或列表 sessionId?,state?,页|sessions[],pending[],summary?,checkpoints[]|sessions:read 加内容读|R/Q|/sessions|新会话与关联|
|28 submit_learning_session|阶段保存 sessionId,groups[0..20],summary?,pendingActions[]?,transition?,version?|receipt,groupResults[],sessionVersion|sessions:write 加逐项写|U/WC|/sessions/submit|新回执，复用单项服务|
|29 get_submission_status|超时对账 originalRequestId|state,counts,results[],retryable|任一原写权限，仅本连接且逐项过滤|R/Q|/submissions/{id}|新请求及逐项回执|

## 约束和消歧

- 搜索汉字、假名、中文、原表达，按词义与类型分候选。只读查询不创建收藏。投递沿用 kind、word、reading、meaning、example，扩展 subtype、context、tags。读音、词义或语境有歧义交本人决策。禁止用收藏推导已学。
- 计划项含标题、priority 1–5、预计分钟 0–1440、目标、资源和知识引用。新建无需版本，修改必传。任务状态不允许经 save 绕开证据。学习活动时长 0–1440 或未知，倍速 0.25–4，次数 1–100。阶段变更最多 20 项，须含 stageId、version、明确完成依据。只确认阶段时创建时长未知的阶段事件。
- 练习 phase 为 PRESENTED 或 ANSWERED。前者需题面与目标，后者需实际答案及题目版本，可一次附题面和答案。维度字段见 [流程](04-learning-workflows.md)。未答禁止判分。历史读取不默认带原答案。
- submit 的 group 类型仅允许上述投递、作答、活动含阶段、任务、评价、摘要。单项优先调用对应工具。仅总结可传空分组，禁止全空。批量不可调用任意 API。暂停、继续、结束、放弃经 transition 且带版本，纯查询不恢复状态。更正、删除、接受入库和偏好编辑只在网站完成。
