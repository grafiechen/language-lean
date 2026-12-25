# MCP 本地验收记录

按 [验收计划](08-test-plan.md) 分项跟踪。环境为临时 PostgreSQL 17、Flyway V1–V36、Spring 随机端口、Node MCP 服务 0.1.0、SDK server 2.6.0。复现命令见 [MCP 服务说明](../../mcp-server/README.md)。测试使用合成数据与本机回环地址，OAuth 登录会话由测试夹具初始化。没有使用生产账户。

## 已验证范围

- [SDK 测试](../../mcp-server/tests/service.test.mjs)通过模拟网关检查完整授权可发现 36 个不同工具、只读授权不展示写工具、写工具要求请求编号。
- [Spring 联调](../../mcp-server/tests/spring.mjs)对接真实网关。创建计划、更新任务、创建教材、记录活动、提交评价均可凭原连接的 requestId 查询保存结果。查询其他连接的请求返回 NOT_RECORDED。相同计划请求改标题重放失败。
- 两个授权客户端读取五项计划的同一版本，并发将同一任务改为暂停和进行中。只有一个写入成功，另一端收到冲突且无成功回执。重读后可见胜方的状态和原因。使用新版本提交完成后，两个任务完成，三个任务待处理。
- 同一 EP7 泛听活动重放、换请求编号、换连接再提交，历史仅一条 12 分钟。过期版本写入失败后精听仍未完成。仅授权活动读取的客户端可以看分钟数，无法看到教材和阶段 ID。
- [账户测试](../../backend/src/test/java/com/languagelean/accounts/AiOAuthIntegrationTest.java)用独立 Cookie 和 OAuth 连接验证第二个账户查询他人批次、计划和教材返回 404，回执查不到，确认请求不创建学习快照。伪造网页账号头返回 403。
- 投递两个条目，接受一个、忽略一个。重放相同决定成功，改变决定返回冲突。确认前快照和版本不变，确认后仅增加一张卡，复习与撤销记录保持一致。另测新账户首次接收、已归档跳过和已有句子关联。

## 上下文恢复联调

Node 工具测试、临时 PostgreSQL 17 全迁移联调及 H2 回归均已通过。五项计划有两项完成，按次日截止日查出三项未结并预览前两项，按计划前一天查询为空。EP7 完成泛听后 LISTENING 返回精听。随后分别增加一条未填分钟和一条零分钟的活动，LEARNING_REPORT 返回三次活动、已知 12 分钟、一次时长未知。未授权计划读取的连接不在输入枚举中看到 DAILY_PLAN。未执行真实客户端聊天删除测试。

## P0-A 内部请求与旧版复习隔离

- 真实授权连接直接请求 Spring learning，活动命令分别夹带 ownerId、rating、due、interval、stability 和 difficulty 时返回 400。创建计划时将评分对象塞进任务列表也返回 400。活动、计划版本和学习回执表均未增加记录。
- practice 的 weak、context、history、resume、candidates、status 携带 rating 时返回 400。该测试绕过 Node，验证 Spring 自己拒绝额外字段。
- 仅在临时 PostgreSQL 中建立个人词条、带稳定度和难度的旧版学习卡及一条 GOOD 事件。按账户序列化 user_learning_item 和 learning_review_event 的完整行，断言基线两行。执行 MCP 联调和网页练习管理后比较一次，网页确认词句后再比较一次，两个检查点均与基线相同。尚未逐工具检查中间状态，也未实测旧版调度器重算。

## P0-A 活动事件登记

PostgreSQL 17 从空库应用 31 个迁移。联调三次有效活动，按 owner_id、event_id 联查 ai_event 与 ai_activity，三条学习日、时区和实体引用符合预期，三条成功审计。重复事件和阶段冲突无额外登记。H2 测试在 V30 后放入一条旧活动再应用 V31，原始接收时间和日期保留，旧时区和指纹为空。原事件换请求号重发返回 409，未新增活动或回执。尚未在带历史数据的 PostgreSQL 副本上验证升级。

## P0-B 通用会话生命周期

PostgreSQL 17 全部 32 个迁移、Node SDK 测试、H2 回归通过。跨连接暂停与继续、同目标重复创建冲突、旧请求重试返回原版本、过期版本拒绝、终态拒绝恢复、同目标重新开始和放弃均通过。按授权隐藏关联 ID。H2 另测第二账户读取或修改第一账户已完成会话均返回 404。V33 后续验证见下。

## V33 活动关联与待办

临时 PostgreSQL 17 全迁移通过。暂停期间关联活动被拒绝；恢复后用旧会话版本提交阶段和活动，教材版本不变。正确版本提交及原请求重放后仅有一条会话关联，会话从版本 3 变为 4。详情显示三项未结任务与剩余精听阶段。另一个有活动读取权限但无教材读取权限的连接看到 12 分钟记录，没有阶段字段。无活动和计划权限的连接没有活动或任务字段。测试请求分配到两条写授权连接，未修改运行时限流配置。

## V34 分组回执

PostgreSQL 17、H2 回归和 Node 测试通过。混合提交关联计划任务、7 分钟活动、未授权教材关联和未来日期活动，依次得到 SAVED、SAVED、MISSING_SCOPE 和 INVALID_ARGUMENT，批次 PARTIAL，会话版本从 1 到 3。相同请求重放、原连接回查均得到相同结果，跨连接回查 NOT_RECORDED，改组数重放失败。核对计划版本、活动事件、审计和关联数未重复增加。批量收件和中断恢复见下方 V35 验证。

## 剩余验收

仍需按十二个场景完成跨日、混合批次中断恢复、长期重测、分维度证据等验证。测试中使用本机 JWKS，真实代理、远程密钥轮换、Inspector、浏览器端授权与手机实测仍待验证。尚未逐工具比较旧版学习表和 FSRS 全部字段。发布条件见[开发路线](09-development-roadmap.md)。

## V35 跨连接批量收件

AiOAuthIntegrationTest.verifyInboxRetry 使用同一账户的两个 OAuth 连接直接调用 Spring 内部网关。第一端在 GRAMMAR 会话提交 10 词 1 句，第二端以新请求编号、组名和最新会话版本重发同一事件。验证 reused=true、仅投递权限无法取得复用批次 ID、版本保持 2、相同请求重放一致、改译文返回 CONFLICT、待确认明细仍为 11 条。对比 mobile_study 全量快照与旧学习记录，均未变化。H2 回归、临时 PostgreSQL 17 全量迁移与联调通过。Node 测试覆盖协议及编译，以上跨连接用例未经过真实外部客户端。

历史 V34 收件仍按原连接原请求查询，勿以新事件编号重投。

## V35 批次中途失败恢复

AiOAuthIntegrationTest.verifyBatchRecovery 在隔离库给 ai_submission_event 临时添加只拒绝第二组 UUID 的约束。提交 3 分钟和 4 分钟两组播客活动。第二组已执行活动写入，在保存事件回执时触发约束。ApiExceptionHandler 将数据库完整性异常转换为 HTTP 409。通过 batchGet 核对 PROCESSING、版本 2、第一组 SAVED、第二组 PENDING，逐个事件检查 ai_activity、ai_event、ai_session_link、ai_submission_event 四表，第一组各 1 行，第二组全为 0。finally 解除约束后原样重发，批次 SAVED、版本 3。再次读取和重放结果一致，四表每事件各 1 行。临时 PostgreSQL 17 与 H2 均通过。

## V35 服务进程中断恢复

执行 mcp-server/tests/postgres.ps1 时，AiOAuthIntegrationTest.verifyBatchRecovery(true) 额外启动 BatchCrashWorker 独立 JVM。它启动完整 Spring 测试服务，连接同一临时 PostgreSQL，通过本机 HTTP 提交两组活动。服务密钥、合成账户访问令牌和请求通过标准输入传递。测试进程共享同一个临时签名密钥文件。生产代码没有故障开关。

测试库的触发器只在指定的第二组插入 ai_submission_event 时等待事务级咨询锁。父进程观察到 pg_locks 中对应锁的等待者才强制终止该子 JVM，确认退出后释放锁，删除触发器和测试函数。未到达等待点或子进程提前退出都会导致测试失败。

仍运行的另一 Spring 实例用同一连接查询回执，得到 PROCESSING、SAVED、PENDING 和版本 2。按前节四表核对第一组均有一条、第二组均为零。两个工作线程在同一屏障释放后同时发送原请求，均得到相同的 SAVED 回执和版本 3，两组在每张表中均各有一行。覆盖单一写入实例异常终止和另一实例接管。整套服务冷启动、数据库停机、真实客户端断网、混合题目和评价的恢复仍待验证。

## V36 作答引用、评价和混合批次

Node SDK 通过 Spring 验证七组部分成功，含有效作答引用、跳过题 NOT_FOUND、缺评价权限 MISSING_SCOPE。另一连接读取会话摘要。内部网关另验评价成功、重复关联 CONFLICT 和同请求重试。网站排除作答后摘要为空，删除练习后关联清除。

verifyBatchRecovery 现有九组。前两组仍为播客活动，后续是一组十个待确认词、五组作答引用和一组评价。测试通过 Spring 练习接口对同一词连续作答五次（一错四对），不直接插入作答。第二组回执写入时中断，首组已提交。两个并发重试都应得到 SAVED、版本 10，收件组为 SUBMITTED。再次回查与重放后，收件增加十条、引用增加五条、评价增加一条，作答总增量仍为五。整份 mobile_study 和旧版学习快照保持不变。中断点位于收件和评价写入之前。 H2 约束失败、临时 PostgreSQL 17 约束失败及写入 JVM 退出均验证通过。

## 无聊天上下文的跨连接续练

AiOAuthIntegrationTest.verifyColdResume 通过三个全新 Node 进程运行 tests/resume.mjs。进程只从标准输入取得网关端口、服务凭据和本次连接令牌。没有传递会话 ID、题号、版本、历史答案或上一进程输出。每次先调用 get_learning_context 的 SESSION_RESUME。

1. 连接 one 在 START 时从候选开始，连续作答五次后退出，保留会话。
2. 连接 two 收到 NEXT 和五次判定，重练第一题的词，出第六题后退出。
3. 连接 one 收到 ANSWER，回答已有 PENDING 题并结束。再次读取返回 START，默认未结束会话列表为空。

H2 与临时 PostgreSQL 17 均通过。数据库只增加一个练习会话，题数增量依次为 5、6、6。正式学习快照和旧表不变。PostgreSQL 联调另验只读工具描述与授权范围一致。以上使用本地 MCP HTTP 和合成账户，真实客户端删除聊天、重新授权及多设备操作仍需验收。
