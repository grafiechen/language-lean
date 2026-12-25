# Language Learn MCP 个人词库与读音练习试点

主仓运行服务，独立插件仓只放客户端配置及材料。沿用 [Phase 1 预注册 OAuth 客户端](../docs/ai-integration/12-phase1-local.md)。第三方网站登录另见[账号关联设计](../docs/ai-integration/13-third-party-login.md)。

## 启动

Node 22.12 以上。进入 mcp-server 执行 npm ci、npm test 和 npm start。服务启动前通过项目外的密钥管理工具注入环境变量。

|变量|用途|
|---|---|
|MCP_ISSUER|与 Spring issuer 一致，如 https://api.example.com|
|MCP_RESOURCE|与 Spring resource 一致，如 https://mcp.example.com/mcp|
|MCP_SERVICE_KEY|独立高熵密钥，建议 32 随机字节编码成 hex。Spring 配置 app.mcp.service-key 同值。禁止复用 Sites 密钥|
|MCP_ORIGINS|可选，逗号分隔的 HTTPS Origin，无尾斜杠。默认拒绝带 Origin 的请求|
|MCP_GATEWAY|本机默认 http://127.0.0.1:8080，Compose 使用 http://api:8080，跨主机使用 HTTPS|

仓库根目录按 Phase 1 配好外部配置及签名文件后执行 docker compose -f compose.yml -f compose.oauth.yml -f compose.mcp.yml config -q。隔离环境可将 config -q 换成 up -d --build。只绑定宿主回环 8792。反代保留公开 Host，仅开放 POST /mcp 和 GET /.well-known/oauth-protected-resource 及其 /mcp 子路径。GET /health/live 仅检查进程。禁止公网代理 /internal/ai/，禁止记录请求头、正文、摘要和授权材料。撤回时停用 MCP 路由、停止 mcp 并移除服务密钥后重建 api。

## 接口与验证

按 [MCP 授权规范](https://modelcontextprotocol.io/specification/latest/basic/authorization) 提供资源发现和 401 挑战。服务端从固定 issuer 的 /oauth2/jwks 验证短期 RS256 令牌。每次请求取令牌和服务端当前授权的交集，单进程每连接每分钟最多 60 次，请求体上限 256 KiB。

- knowledge:read 开放 list_dictionaries。默认 20 条，最多 50 条。下一页传上次 revision 和累计 offset，版本冲突时从头读取。
- knowledge:read 开放 search_knowledge。必填 query，长度 1–160，按 NFKC 规范化后在日文、读音与释义中做不区分大小写的子串匹配。可选 kind 为 word 或 sentence。默认 10 条，最多 50 条。后续页保持相同查询条件并传 revision、offset。返回 revision、hasMore 和 matches，每项仅有 id、kind、word、reading、meaning。未命中返回空数组。排除归档内容，不查询备注和历史。内部 X-AI-Query 使用 Base64URL 编码以避开 URL 日志，仍须禁记请求头。
- statistics:read 开放 get_learning_stats。传 from、to 两个 YYYY-MM-DD，按账号时区含首尾最多 90 天。数据来自已同步快照。
- 通过专用密钥、连接 ID 和令牌摘要调用 Spring 私有网关。每次操作重新检查授权。原有三个工具保持只读。新增工具可投递待确认内容、管理辅助练习、计划、教材及活动，不能提交正式评分。摘要按敏感凭据保护。详见[跨连接练习](../docs/ai-integration/15-plugin-practice.md)和[当前 MCP 工具合同](../docs/ai-integration/16-mcp-contract.md)。

npm test 覆盖模拟网关与两个用户的 HTTP 请求。构建 Node 后在 backend 目录运行以下隔离联调，令牌经标准输入传递。

~~~sh
mvn "-Dai.mcp.e2e=true" "-Dtest=AiOAuthIntegrationTest,AuthIntegrationTest,IntegrationProbeTest,DictionaryIntegrationTest" test
~~~

Windows 下可从主仓根目录运行完整 Flyway 迁移与 OAuth、MCP 收件确认联调。先构建 Node 服务，准备 Maven 离线依赖，指定本机 PostgreSQL 17 的 bin 目录。

~~~powershell
./mcp-server/tests/postgres.ps1 -PgBin 'C:\Program Files\PostgreSQL\17\bin'
~~~

脚本使用回环地址、随机端口、一次性凭据及独立临时目录。测试会额外启动独立的 Spring 测试 JVM 并在第二组回执写入时强制结束该子进程，用另一个实例验证批次恢复。测试结束后关闭临时数据库实例并清理数据。测试覆盖投递前后快照一致、部分确认、重复请求、版本冲突、已有句子关联和复习记录保留。

上线前仍需验证真实代理、远端 JWKS 轮换、Inspector、真实客户端授权及目标环境 PostgreSQL，并完成 Phase 1 令牌存储保护和生产限流审计。
