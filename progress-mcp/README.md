# Language Learn · 只读进度 MCP

独立 Node 22+ 进程，默认关闭。与普通网页和文字练习后端分开运行。仅从受限视图读取已同步到服务器的移动学习快照。未同步的本机评分不在结果内。不允许写任务、改成绩、访问原文、读取音频或传入用户标识。

|工具|必需 scope|可查询内容|
|---|---|---|
|daily_progress|progress.read|东京日期近 31 天内的一天，默认今天。按模式统计四档自评、去重词句，排除撤销|
|due_now|due.read|各模式当前到期数，排除已归档、未启用、不适用及未学内容|

## 部署前置条件

1. 为单个学习账号创建独立的 PostgreSQL 登录角色。禁止继承业务角色、读原表、创建对象或写数据库。备份后以数据库所有者在业务库使用 psql，传入 owner_id 和 reader_role 两个变量执行 read-only.sql。脚本只创建绑定一个 UUID 的视图并授权 SELECT，已存在则失败。账号停用、注销或待修改密码时无可读行。切换账号需先停止服务、撤销原角色访问并独立审核视图重建，禁止给旧角色复用新权限。
2. 配置外部 OAuth 2.1 授权服务器，使用授权码、PKCE、受限回调及面向此资源的短期访问令牌。遵循 [OpenAI 授权文档](https://developers.openai.com/apps-sdk/build/auth/) 与 [MCP 授权规范](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)。本项目只实现资源服务，不签发令牌。服务要求 RS256、at+jwt、iss、sub、aud、client_id、iat、exp、空格分隔的 scope，最长 15 分钟。每次调用还需通过授权服务器的撤销状态检查。不支持只提供网页 Cookie 的连接或不满足上述条件的 OAuth 提供方。
3. 仅在服务端进程配置下表，禁止使用 VITE 前缀，禁止在仓库或管理页保存凭据。使用独立域名、受信 HTTPS、校验证书的数据库连接。资源服务器仅监听回环地址 8791，反向代理只公开 /mcp 和 /.well-known/oauth-protected-resource 及其 /mcp 子路径。限制 Host、来源、请求大小和速率。不要记录请求体、认证头或查询参数。不要转发站点登录 Cookie。服务拒绝携带 Origin 或 Cookie 的请求，不提供浏览器调试入口。
4. 在目录内执行 npm ci 和 npm test。生产用 npm ci --omit=dev 后 npm start。服务默认直接退出，配置齐全并主动启用后才监听。首次连接前验证未登录、撤销授权、跨账号、错误受众、只读角色、工具列表、失效密钥与数据延迟。关闭时停止进程、撤销令牌与视图权限。
5. 在 ChatGPT 端连接和授权后，需分别验证工具发现、时区、错误响应和实际客户端兼容性。自动定时执行和任务写回未启用，任务仍由用户在学习首页手动确认 JSON。

|环境变量|配置内容|
|---|---|
|LL_MCP_ENABLED|仅 true 启用|
|LL_MCP_USER|与只读视图一致的学习账号 UUID|
|LL_MCP_DATABASE_URL|独立只读数据库角色连接串|
|LL_MCP_RESOURCE|独立 HTTPS URL，路径必须是 /mcp，亦为令牌 audience|
|LL_MCP_ISSUER、LL_MCP_JWKS|精确 issuer 与受信 JWKS URL|
|LL_MCP_SUBJECT、LL_MCP_CLIENT_ID|外部用户 sub 和允许的 OAuth 客户端|
|LL_MCP_INTROSPECTION|HTTPS 令牌内省端点|
|LL_MCP_INTROSPECT_ID、LL_MCP_INTROSPECT_SECRET|仅供服务端内省调用的 Basic 客户端凭据|

本机测试采用临时签名密钥、内省替身、SDK 客户端和内存 PostgreSQL。数据库用最小账号表执行真实 V23、V24 脚本，不覆盖全套生产迁移。
