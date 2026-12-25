# 02 授权与身份传递

推荐复用 Boot 4.1.1 的依赖管理，采用 [Spring Security 7 授权服务器模块](https://docs.spring.io/spring-security/reference/servlet/oauth2/authorization-server/index.html) 与 JDBC 存储。参考 [Spring Security](https://docs.spring.io/spring-security/reference/)、[独立授权服务器资料](https://docs.spring.io/spring-authorization-server/reference/) 和 [Boot 版本表](https://docs.spring.io/spring-boot/4.1/appendix/dependency-versions/coordinates.html)。不直接混装旧独立线。正式编码先验证 effective-pom、依赖树、过滤器顺序、资源参数、刷新和持久化，不假设组件默认满足所有要求。

~~~mermaid
sequenceDiagram
  participant C as 客户端
  participant M as MCP
  participant A as Spring 授权端
  participant B as Spring 业务端
  C->>M: 访问受保护工具
  M-->>C: 401 与资源元数据地址
  C->>A: 发现、授权码请求、S256 与 resource
  A->>A: 网站登录、核对账户、展示应用和权限、确认
  A-->>C: 精确回调地址与一次性 code
  C->>A: code、verifier、resource
  A-->>C: 受限访问令牌及符合条件的刷新令牌
  C->>M: Bearer 调用
  M->>A: 鉴别服务身份后换取内部票据
  M->>B: 固定接口及限域内部票据
  B->>B: 复核连接、权限、归属、版本
  B-->>M: 业务回执
  M-->>C: 脱敏结果
~~~

## 发现与客户端

- MCP 公开 /.well-known/oauth-protected-resource/mcp 及根发现别名，返回规范化 resource（完整 HTTPS /mcp）、authorization_servers、scopes_supported。401 的 WWW-Authenticate 带 resource_metadata。授权端固定 issuer，发布 /.well-known/oauth-authorization-server、授权、令牌、JWKS、撤销、S256 和所支持认证方法。依 [MCP 授权规范](https://modelcontextprotocol.io/specification/latest/basic/authorization) 校验授权及令牌请求的 resource，拒绝错误受众及降级。
- 试点优先为两个客户端分别预注册，精确登记各环境控制台给出的回调和认证方式。按 [ChatGPT 认证](https://developers.openai.com/plugins/build/auth) 与 [Claude 连接说明](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) 验证。目录优先评估 CIMD，仅对已验证客户端文档启用，限制 HTTPS 主机、解析地址、响应大小和缓存，禁止内网与跳转，校验 client_id 与回调。必要时才启用受限 DCR，不开放匿名任意注册。实际回调及刷新能力须分别联调。
- 授权端链和内部接口按精确路径先于网页登录兜底，保留 IntegrationSecurity 独立链。浏览器沿用登录、强制改密和 CSRF，短时保存授权请求，登录后恢复；客户端检查 state。禁止通配回调、聊天传码、将密码交给 AI。授权码建议 90 秒一次性，强制 PKCE S256。

## 令牌与撤销

访问 JWT 建议 5 分钟，检查算法白名单、签名、kid、iss、aud、exp、nbf、sub、client_id、连接标识、scope。仅使用固定发行者 JWKS。刷新仅向组件支持并通过实测的客户端发放，建议 30 天上限、轮换、防重放和整族撤销。公开客户端若不支持刷新则重新授权。签名私钥由部署侧托管并按 kid 轮换。

MCP 与 Spring 授权端之间使用服务认证及标准令牌交换，签发仅供内部 API 的短期票据（建议 30 秒，保留用户、连接、授权版本，权限取交集）。原令牌只交回发行者验证，不转发至业务 API。交换能力须先做组件验证。若不满足，改为同一受保护资源的 Spring 网关终止验证，由其向业务层传递进程内主体，禁止信任明文账户头。

每次请求读连接、账户版本与授权状态，不缓存允许结果。写事务锁连接并复核，撤销与写入按提交先后线性化。撤销一连接同时废止相应授权和刷新族，已签发票据也失效。改密、停用及注销使该账户所有连接失效。授权端不可用时拒绝调用。撤销不删学习数据。Sites 原码仅管理旧渠道，不能撤销 OAuth 连接。

## 同意页

只读可细选 profile、knowledge、learning、statistics、reviews、sessions 等读取范围。投递、练习与评价、活动、教材、非正式计划分别 opt-in。按 [工具矩阵](03-mcp-tools.md) 的 scope 显示用途，读不含写、写不含历史。拒绝单项后允许降级。连接页展示应用、时间、最近使用、权限、重授权和单独撤销。禁止 reviews:write。
