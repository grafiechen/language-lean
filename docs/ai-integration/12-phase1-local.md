# Phase 1 本地授权试点

本阶段只实现授权服务器、同意页及连接管理。默认关闭。沿用网站登录与 Sites 原独立过滤器，新增的 V26 迁移即使未开启 OAuth 也会在正常 Flyway 升级时建表。未上线。

## 与设计的差异

- 使用 Boot 4.1.1 管理的 Spring Security 7.1.1。试点仅预注册具备保密能力、支持 client_secret_basic 的客户端，使用固定 HTTPS 回调、S256、授权码、固定 resource 和每次显式同意。暂不开放 DCR、CIMD、无密钥客户端和跨服务换票。拒绝授予 reviews:write。
- 客户端配置随启动加载。授权、逐连接同意范围及刷新防重分别存于 oauth2_authorization、ai_connection 和 ai_refresh_history。撤销按账户和连接删除授权，旧票据失效。改密或停用后按 security_version 在线拒绝。每小时清理过期数据。签发的访问 JWT 最长 5 分钟，连接最长 30 天。MCP 业务接入必须继续在线验证连接，禁止只按 JWT 到期时间放行。
- Spring JDBC 默认表含可使用的令牌材料。当前只允许隔离试点。正式开放前落实数据库及备份加密、最小访问、令牌材料保护、签名密钥轮换、请求限流和脱敏审计。最近访问时间留给 Phase 2 业务调用更新。MCP 资源发现、真实客户端注册和跨端业务授权仍待 Phase 2 验证。

## 隔离环境配置

先在项目外创建签名私钥文件和独立配置文件。私钥要求 RSA 私有 JWK，至少 2048 位，带唯一 kid。以下仅为格式示例。绝不将真实值放在仓库或浏览器构建变量。

~~~yaml
app:
  oauth:
    issuer: https://api.example.com
    resource: https://mcp.example.com/mcp
    website: https://learn.example.com
    clients:
      - id: test-app
        name: 测试应用
        redirect: https://client.example.com/callback
        secret-hash: '{bcrypt}替换为客户端独立密钥的BCrypt摘要'
~~~

设置 LL_OAUTH_CONFIG_FILE 和 LL_OAUTH_SIGNING_FILE 指向上述项目外文件，按 compose.yml 加 compose.oauth.yml 叠加检查配置。独立静态前端需在构建时设置 VITE_OAUTH_ENABLED=true 及正确 VITE_API_BASE_URL。issuer 必须与授权页面对外源完全相同，website 是登录页面源，两者应为同站 HTTPS，跨源时配置原有 CORS。代理需转发 /.well-known/oauth-authorization-server、/oauth2/ 和 /api/，禁止记录认证请求正文、查询及跳转地址。

首次从客户端进入时，严格 Cookie 可能不随跨站导航发送。登录回跳只支持固定 /api/v1/oauth/resume，五分钟有效，单浏览器同时只保留最近一次跳转。需改初始密码的账户改密后应重新发起连接。连接列表与撤销在学习设置中，保留原 Bridge 管理入口。停用前先撤销有效试点授权，再移除叠加配置并关闭前端开关。

## 验证记录

AiOAuthIntegrationTest 用临时签名密钥、H2 和 HTTP 测试链接。测试以合成的登录 Cookie 模拟已登录网页，未做真实浏览器端到端回跳。验证发现与 JWKS、回调和资源拒绝、拒绝同意、只读子集、两客户端、撤销、刷新重放及改密失效。AuthIntegrationTest、IntegrationProbeTest 同轮通过。PGlite 仅在临时 user_account 主键表上验证 V26 DDL。Docker Compose 只验证配置，未启动 PostgreSQL 17 容器、未进行线上测试。
