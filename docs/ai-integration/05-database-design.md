# 05 PostgreSQL 变更草案

只做增量设计，不含可执行迁移。现有 V1–V25 保持原样。以合并时下一个可用 Flyway 版本分批实施。复用 user_account.id、mobile_study 及旧表引用。不改 login_session、旧三档表、practice_usage 和正式评分列。第一阶段不需要 ALTER 现有表。

## 表约定

自建业务表默认 id UUID 主键、user_id UUID 外键指向 user_account、version BIGINT、created_at/updated_at TIMESTAMPTZ。跨表引用以 UNIQUE(user_id,id) 和复合外键保证同账户。事实另含 occurred_at、received_at、zone_id、study_day、source_type、connection_id、session_id（允许无会话补录）、event_id。按 (user_id,study_day DESC,occurred_at DESC,id) 游标分页，约束非负分钟、合法枚举、有效状态组合，扩展元数据才用有界 JSONB。下列短名均为拟定物理表名。

|阶段与表|关键列和关联|索引与约束|
|---|---|---|
|1 oauth2_registered_client、oauth2_authorization、oauth2_authorization_consent|按选定 Spring JDBC 版本转为 PG DDL，客户端、代码、令牌及授权范围。组件表遵从组件键类型，主体映射 UUID|client_id 唯一、授权按主体与客户端查，授权码及令牌到期清理。令牌材料按组件兼容方式加密保护|
|1 ai_connection|client_id、authorization_ref、scope_set、security_version、grant_version、last_used、expires_at、revoked_at|授权引用唯一，账户和客户端活动索引，重授权不激活旧票据|
|2 integration_request、integration_request_item|连接、request_id、operation、payload_digest、state、lease_until、session_id。子项含 group_id、event_id、业务类型、record_id、version_after、error_code、retryable|唯一(user_id,connection_id,request_id) 与 (request_fk,event_id)，租约索引。业务事实表按 user_id,event_id 唯一，更新命令另用下行防重|
|2 integration_event、integration_audit_log|事件含 kind、event_id、digest、target_id、version_after。审计仅 trace、连接代号、动作、结果、耗时、时间|事件唯一(user_id,kind,event_id)，事务内登记，按时间清理审计|
|MVP learning_session、learning_session_summary|scenario、status、started_at、ended_at、plan_id?。摘要含 session_id、revision、text、pending_actions、来源权限标签|活动会话按账户与最近时间查，摘要唯一(session_id,revision)，不限制一人一场|
|MVP knowledge_ref、knowledge_relation|source_kind、source_key、sense_key、language、kind、规范化词形、读音、释义索引、snapshot_revision、archived。关联表含 from_id、to_id、relation|唯一(user_id,source_kind,source_key)，索引账户+词形/读音，关系三元唯一。个人 ID 稳定，搜索投影可重建|
|MVP practice_result、practice_result_item|题含 attempt_id、session_id、question、answer?、reference、task、hint、closed_book、status、follow_up_of、answered_at。子项含 knowledge_id 或临时目标、skill、outcome、error_code、reason、correction、next_check_at、rule_version|账户+attempt_id 唯一，同题目标维度唯一，按目标维度和时间、待测日期索引。未答无结果|
|3 learning_inbox、learning_inbox_item、knowledge_note|批次含来源和可选 legacy_batch_id。条目含 batch_id、ordinal、kind、proposal、edited、decision、knowledge_id、decided_at。笔记保留自定义分类正文|旧批 ID 按账户去重，批内序号唯一，待办部分索引。词句原文仍由现有个人库维护|
|4 practice_focus、learning_correction|关注与延后含 target、skill、priority、until。更正含事实类型、事实 ID、原版本、替代记录、理由、操作者|关注按账户目标维度唯一，更正按原版本唯一，目标归属在事务内验证|
|5 ai_assessment、ai_assessment_dimension、assessment_evidence|评价含 rubric、rubric_version、model?、context、status。维度含 skill、level、score?、confidence、suggestion。证据关联实际 result_item|按账户、标准、场景、客户端与时间索引，同一评价维度唯一，证据对唯一|
|6 learning_profile、learning_plan、learning_plan_task、learning_plan_revision|偏好含 language、level、goals、availability。计划含起止、周期和目标。任务含优先级、预计/实际分钟、状态、进度和证据。修订含计划、序号、差异和理由|每账户语言一份偏好，按日期状态查任务，计划+修订号唯一|
|6 learning_resource、learning_resource_stage、learning_resource_progress|资源含 parent_id、type、title、ordinal。阶段含 resource_id、name、ordinal。进度含 stage_id、state、completed_at、activity_id|同父排序，禁止环，进度每账户阶段唯一，活动保留历史|
|6 learning_activity、learning_link|类型、起止、实际分钟可空、倍速、次数、理解自述、备注、legacy_batch_id。关联表连接会话、任务、教材、活动、知识和证据|活动旧批次部分唯一，按资源及日期检索。关联采用各类型可空复合 FK 与类型检查，限制有效组合与重复边|

候选、薄弱项和趋势由有效明细聚合。慢查询有实测后才引入可重建投影。模糊匹配首版在账户内限定候选及分页，精确优先，再前缀和包含，过滤读音、释义、语境、词单、标签、状态与来源，误匹配不自动合并。

## 迁移和恢复

1. 在脱敏副本检验版本、行数、最大快照、备份还原。先建新表和权限，后按账户启用。初始化 knowledge_ref 只读解析 mobile-1，以词句 ID 绑定，revision 变化则重取。投影落后时实时读取或报告陈旧。损坏记录隔离，不回写猜测值。
2. 旧 Sites 留在 materials，按原 eventId 合并展示，旧决定仅原路径处理。新批次仅进新表。历史无条目映射时标记未知。禁止同批双写。确认新词句由网站专用服务锁账户、重验快照版本及词义、用现有兼容格式追加个人条目、写决定和正式 ID，单事务提交。离线旧 base 冲突需重读合并，绝不覆盖 reviews。上线前用网页 Zod 和恢复测试验证。
3. 统一锁序为账户、连接、会话、按 ID 排序的业务行。变更带预期版本并检查影响行数，0 行返回冲突。修订与事件台账同事务。旧 UUID revision 不与数字版本比较。跨日补录用发生日，保留当时区和接收时间。
4. 关闭新写开关、排空请求、导出未处理回执再回退应用，保留增量表和已接受数据，不逆向改历史、不回退撤销状态。灾难恢复需演练后独立批准。注销清理组件授权及关联业务表，删除个人证据同时清理摘要、投影和可识别审计。
