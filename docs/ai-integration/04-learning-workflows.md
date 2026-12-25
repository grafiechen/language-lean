# 04 六个闭环推演

以下为设计走查，尚未跑通。工具对应 [矩阵](03-mcp-tools.md)。每次写后检查回执，状态未知走文末恢复流程。

|闭环|读取、执行与写入|确认和下一次继续|断点与补救|
|---|---|---|---|
|计划|get_learning_profile → get_learning_progress → get_weak_points → get_learning_plan。AI 按可用分钟提议，用户确认后 save_learning_plan。实际执行后 update_learning_task 附依据|重读版本、已完成及未完。五项只完成两项即 2/5，次日按用户选择重排|当前无跨端版本，新增修订。冲突重读展示差异，不自动堆积旧任务，不因过日推断失败|
|知识|list_dictionaries → search_knowledge → get_knowledge_detail。缺「補足」则 import_learning，网站逐条编辑、接受或拒绝|get_inbox_status 拿正式 ID，换端查详情确认为未学习，再列入未测候选|现有整批缺 ID 映射。新增逐条决定和正式关联。歧义等待本人，不重置已学项|
|教学测试|get_due_reviews 只读参考，get_practice_candidates 取目标。record_practice_result 先存题面，再存真实答案和反馈|get_practice_history 查实际结果。错误进入抽查，后续新 attempt 关联旧题。复习日期不动|当前缺未答续练。中断后从 PENDING 恢复，不把未答当错误。无正式读取权限时用独立候选|
|教材活动|list_learning_resources，缺资源时 create_learning_resource。get_resource_progress 读阶段。实际汇报后 record_learning_activity 同事务更新指定阶段|get_learning_history 对账并重读阶段。EP7 只完成泛听与生词，下次仍显示 EP7 精听、跟读、复听|现有分钟数不足以定位阶段。阶段冲突整组回滚，重读再确认，禁止自动推进 EP8|
|能力评价|get_ai_assessments → get_practice_history → record_ai_assessment 关联实际答案。用户逐项核实|get_weak_points 按维度列证据，重测后对比。更正、删除立即重算|旧系统没有跨模型标准。按客户端、标准版本和证据分组。两 AI 评价同一答案仅一份作答，有争议排除|
|跨端|新会话 get_learning_context → get_learning_session，选已有会话或 start_learning_session。每题立即提交，submit_learning_session 可追加摘要和待办|get_submission_status 对账，同账户另一端按授权读具体事实和待办。缺摘要仍恢复五次作答|当前无业务会话。保留多个活动会话供选择。只发送已授权模块，无权读的历史不可从摘要旁路获取|

任务从 PENDING 进入 IN_PROGRESS、PARTIALLY_COMPLETED 或有证据的 COMPLETED。暂停 PAUSED 保留已做部分，显式恢复。SKIPPED、CANCELLED 必须留原因。改动终态需本人更正并留版本。计划不写正式复习状态。

~~~mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> ACCEPTED
  PENDING --> REJECTED
  PENDING --> DUPLICATE
  PENDING --> FAILED
  FAILED --> PENDING: 可重试
~~~

上图为单个收件项。整批混合接受与其他结果时为 PARTIALLY_ACCEPTED，并附各状态数。接受与正式 ID 创建在同一事务。重复返回原 ID。拒绝不产生正式记录。是否已学习只读实际学习事件。

## 长期记忆与再检测

按用户、目标义项、能力维度、任务类型分组。识别、读音、主动输出、听辨、语法理解与运用、助词、活用、阅读、口语、发音、句子组织、敬语、数字、日期和量词可独立配置，日常、IT、面试为场景。题型覆盖双向翻译、假名与汉字互转、选义、填空、接续、活用、造句、听写和朗读。所有结果含 task、skill、result、assistance、closedBook、evidenceType、errorTags、correction、nextCheckAt。无法取音频时不评价实际发音，听力须有真实听辨任务。未检测维度保持空值。模型未知留空。

候选从个人知识左连全部有效结果，按关注项、逾期未修复、反复错误、部分正确、已改待验证、长时间未测、最近学习未回忆、未测轮换。正式学习信号只在 reviews:read 下加入。优先级相同按建议检测日、最近检测时间及 ID 排序，每组保留探索名额。保留最近结果、检测次数、总错误、连续独立正确与连续错误。排除未答、争议、已撤销、照答案复述。同一题的 AI 评价不增加测试次数。

建议初始策略为首次出错次日抽查，提示后正确仍待独立验证，首次独立答对后 3 日复测，不同日期第二次独立正确进入已修复观察，14 日后可再抽查。复错重开。允许按用户偏好调整。历史未修复项不随 30 日报表窗口消失。客观题优先，主观建议与客观分数分列。与 docs/ai-observations.md 的薄弱标签分开，一次错即可再测，样本不足不贴长期薄弱标签。

## 请求与中断

~~~mermaid
sequenceDiagram
  participant C as 客户端
  participant S as Spring
  participant D as PostgreSQL
  C->>S: 原请求键及逐项事件键
  S->>D: 登记请求摘要和分组清单
  loop 按依赖处理每个原子组
    S->>D: 复核授权、版本、业务写入和逐项回执同事务
  end
  S--xC: 响应中断
  C->>S: get_submission_status
  S-->>C: 成功、失败、待处理、版本、是否可重试
  C->>S: 原键原体续跑未完成组
~~~

- requestId 在账户与连接内唯一。规范化后同键异体 409，同体返回已有回执。eventId 在账户与业务类型内跨工具和客户端防重，不能凭文本合并不同日期的真实练习。独立客户重建不同 ID 只提示疑似重复。客户端丢失请求键后按业务会话和最近回执发现，不猜测成功。
- 持久化 PROCESSING 及租约，进程退出后超时接管，以数据库唯一键兜底。批量先验结构，逐组验全部权限。活动和阶段、作答和各维度、收件决定与入库分别原子。评价依赖作答，父项未成则阻塞。独立组可以部分成功。含未解决失败不自动关闭会话。
- 结果 SUCCESS、PARTIAL_SUCCESS、DUPLICATE、REJECTED、CONFLICT、FAILED。返回已存、重复、失败、待定数量和逐项 ID、原因、版本、retryable。未知仅报告待确认。404 先核对身份与原键，再以相同 ID 重发。临时失败退避，冲突重读后新请求关联原事件，禁止覆盖。提交前尚未发送的离线答案无法凭空恢复。
