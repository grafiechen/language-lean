# MCP 本地验收记录

按 [验收计划](08-test-plan.md) 分项跟踪。环境为临时 PostgreSQL 17、Flyway V1–V30、Spring 随机端口、Node MCP 服务 0.1.0、SDK server 2.6.0。复现命令见 [MCP 服务说明](../../mcp-server/README.md)。测试使用合成数据与本机回环地址，OAuth 登录会话由测试夹具初始化。没有使用生产账户。

## 已验证范围

- [SDK 测试](../../mcp-server/tests/service.test.mjs)通过模拟网关检查完整授权可发现 31 个不同工具、只读授权不展示写工具、写工具要求请求编号。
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

## 剩余验收

仍需按十二个场景完成跨日、进程中断恢复、长期重测、分维度证据等验证。测试中使用本机 JWKS，真实代理、远程密钥轮换、Inspector、浏览器端授权与手机实测仍待验证。尚未逐工具比较旧版学习表和 FSRS 全部字段。发布条件见[开发路线](09-development-roadmap.md)。
