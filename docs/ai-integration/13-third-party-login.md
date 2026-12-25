# 第三方登录与站内账号关联（设计草案）

首批计划支持 Google 和 Microsoft。已注册用户可在同一内部账号上同时绑定两家，保留密码登录。域名和正式回调地址待定。本阶段没有数据库迁移、登录按钮或生产配置变更。

## 首批登录入口

登录页提供「使用 Google 登录」和「使用 Microsoft 登录」。账号安全页分别显示绑定状态、绑定和解绑操作。两家独立配置客户端、密钥与开关，缺少配置时隐藏对应入口。回调路径建议分别使用 /login/oauth2/code/google 和 /login/oauth2/code/microsoft，在各平台登记完整 HTTPS 地址。仅请求登录所需权限，不申请邮件、日历、网盘或离线访问。

- [Google OIDC](https://developers.google.com/identity/openid-connect/openid-connect) 支持个人账号与组织策略允许的 Workspace 账号。使用 https://accounts.google.com 作为签发者，使用 sub 识别账号。
- [Microsoft 身份平台](https://learn.microsoft.com/en-us/entra/identity-platform/v2-protocols-oidc) 默认规划支持个人账号和任意组织目录中的工作或学校账号，应用注册选择对应的受众。公共云使用 common/v2.0 发现入口。按[多租户验证规则](https://learn.microsoft.com/en-us/entra/identity-platform/access-tokens#validate-the-issuer)校验 tid 为 GUID，将其代入可信元数据的签发者模板，严格匹配令牌 iss，并检查签名密钥的签发者限制。保存实际租户 iss 和 sub。禁止直接信任令牌指定的发现地址。

同一内部账号首版允许绑定一个 Google 身份和一个 Microsoft 身份。外部身份表增加 provider 字段，按 (user_id, provider) 限制数量，避免微软跨租户重复绑定。组织策略拒绝时保留其他登录入口。验收覆盖两家同时绑定、相同邮箱独立绑定、微软个人和组织账号、租户不匹配拒绝、解绑一家后另一家仍可登录。

## 身份边界

|流程|本站角色|结果|
|---|---|---|
|第三方登录|OIDC 客户端|验证外部身份并建立现有 LLSESSION|
|AI 应用授权|OAuth 授权服务器|用户选择应用与权限，单独签发面向 MCP 的令牌|
|MCP 查询|资源服务器|按当前活动授权读取内部用户的学习快照|

两种登录方式落到同一个 user_account.id。词单、收藏、FSRS 和学习历史保持原归属。第三方登录不授予 AI 权限。用户从 AI 同意页跳到外部登录时，登录后恢复待审批请求，继续显示客户端、账号和具体权限。第三方 ID Token 不能调用 MCP，MCP 令牌不能建立网站会话。

## 绑定与登录

1. 在账号安全页以带 CSRF 校验的 POST 发起绑定。要求最近五分钟内用已有登录方式重新验证。服务端保存一次性事务，包含用途、内部用户、原会话摘要、安全版本、提供商、state、nonce、PKCE S256 verifier、站内返回目标和五分钟过期时间。浏览器只持有随机关联凭据。
2. 使用独立的 [Spring Security OAuth2 Login](https://docs.spring.io/spring-security/reference/servlet/oauth2/login/core.html) 客户端配置。固定 HTTPS 回调和提供商白名单，最少申请 openid。后端换码并校验签名、issuer、aud、必要时 azp、有效期及 nonce。拒绝跨提供商回调、重放及用户指定的跳转地址。禁用默认自动关联和持久化提供商令牌。
3. 保留 LLSESSION 的 Strict 策略。为顶层 GET 回调单独使用短期 Secure、HttpOnly、SameSite=Lax 事务 Cookie。回调消费 state，返回无第三方资源的本站中转页，清理地址栏，禁止缓存和 Referer 泄漏。再次由本站请求确认。绑定时复核原会话、账号、安全版本及 CSRF，展示脱敏身份，用户确认后事务写入。切换账号或退出立即作废。
4. 普通登录按已绑定身份查用户，复用禁用、强制改密、会话轮换和安全版本检查。未知身份提示先用原账号登录并绑定，禁止按邮箱或昵称自动合并、自动注册或提升角色。丢失原登录方式走现有恢复流程。
5. 解绑需用保留的登录方式重新验证。锁定用户并确认仍有至少一种可用登录方式。记录安全事件并通知用户。解绑和断开 AI 连接分别展示，疑似被盗时提供全部会话和 AI 连接撤销操作。

## 数据与验收

拟新增 external_identity 表，包含 id、user_id 外键、provider、issuer、subject、created_at、last_login_at。遵循 [OIDC 标识稳定性](https://openid.net/specs/openid-connect-core-1_0.html#ClaimStability)，对 (issuer, subject) 做大小写敏感唯一约束，首版另约束 (user_id, provider) 唯一。并发绑定以数据库约束兜底，同账号重复绑定幂等，已被其他账号绑定时不披露对方信息。更换客户端可能导致 pairwise subject 变化，需重新验证绑定。注销时清除关联。OAuth-only 提供商需单独评估官方身份接口与稳定 ID。

上线前覆盖同邮箱不同人、邮箱更改、回调串号、双标签并发、超时与重放、登录中途停用、最后一种方式解绑、第三方故障时密码登录、登录后原有学习数据一致以及无新增 AI 授权。通过独立开关关闭第三方入口和回调，保留原账号与关联数据。
