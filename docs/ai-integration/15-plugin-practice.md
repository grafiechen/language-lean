# 插件读音练习本地试点

工具经内部 POST /internal/ai/v1/practice 分派。客户端仅使用 MCP 工具名。旧连接不会自动获得新权限。以下约定覆盖早期矩阵中的同名试点工具。跨客户端指同一用户两条独立授权，本地测试使用模拟客户端和隔离库。

|工具|输入与行为|权限|
|---|---|---|
|get_practice_candidates|每页 20 个含汉字和单一假名读音的个人词。hasMore 为真时带上 revision 和累计 offset|knowledge:read、practice:read|
|get_learning_session|可选 sessionId，默认查未结束会话|上述两项加 sessions:read|
|get_practice_history|可选 sessionId，默认最近五次|同上|
|get_learning_context|练习恢复使用 SESSION_RESUME，其他场景见[当前合同](16-mcp-contract.md)，返回 START、ANSWER、NEXT 或 FINISH|上述三项加 learning:read|
|start_learning_session|requestId、targetId，创建会话并出首题|knowledge:read、practice:read、sessions:read、practice:write、sessions:write|
|present_practice_question|requestId、sessionId、version、targetId|同上|
|record_practice_result|requestId、sessionId、version、attemptId、answer|同上|
|submit_learning_session|requestId、sessionId、version，结束会话并跳过待答题|同上|
|get_submission_status|requestId，限原授权连接|同上，本身只读|

先读取未完成会话。展示 PENDING 的 prompt 后等待用户作答，禁止代答。将用户输入的假名提交，服务器做 NFKC 和平片假名归一化。MATCH 和 MISMATCH 仅描述与出题时词库读音的一致性。可再次练习相同 targetId。单账号一次只有一个未结束会话，每会话最多 50 题。结束前由用户确认。

每个写操作生成新 UUID requestId。连接内并发重试相同请求只执行一次，返回原始回执，变更内容或版本过旧会被拒绝。超时先查回执，再读当前会话。NOT_RECORDED 也可能是未提交、回执已删除或换了连接。禁止直接以新 ID 重发。撤销连接清除对应回执，辅助记录保留供同账号其他授权客户端使用。网站开启 OAuth 后可在连接管理附近查看最近 20 次练习并删除整次记录和回执。

V28 新增 ai_practice_session、ai_practice_attempt、ai_practice_receipt。保存题面、参考读音、结果与带密钥的请求指纹，不持久化用户原答。禁止在代理、网关或异常日志记录请求正文。密钥轮换后用回执和会话查询恢复，旧请求指纹与新密钥不匹配。未调用 OpenAI 推理、未使用 Sites 接口、未修改正式学习快照或 FSRS。

网站可将已比对的单题标记为 EXCLUDED。排除将更新会话版本，后续练习建议应忽略该题。历史回执仍表示操作发生时的状态，续练以最新会话为准。排除与删除均需校验本站登录、用户归属及版本。操作冲突时重新读取。

当前限制包括未做长期能力判断和多维评价、未提供全部历史分页。上线前需验证 PostgreSQL 事务、真实客户端、用户数据保留规则和正式代理。独立插件仓不打包服务源码或测试数据。
