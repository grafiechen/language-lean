# 07 工程与运行边界

主仓库 language-lean 增加 mcp-server/，与 backend/、frontend/、已有 progress-mcp/ 同级。独立构建、镜像、测试和版本，不拆仓。插件仓库只发布[客户端插件包](11-openai-plugin.md)。未来可凭版本化 REST 合同提取服务，暂不使用 Git 子模块。

## 协议选型

已核对 [MCP](https://modelcontextprotocol.io/)、[官方 TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)、[协议生命周期](https://modelcontextprotocol.io/specification/latest/basic/lifecycle)、[传输](https://modelcontextprotocol.io/specification/latest/basic/transports) 和 [OpenAI MCP 服务指南](https://developers.openai.com/plugins/build/mcp-server)。核查时官方主线为 v2 稳定线，服务包 @modelcontextprotocol/server、Node HTTP 适配 @modelcontextprotocol/node，客户端测试用 @modelcontextprotocol/client。任务书和旧服务所用 @modelcontextprotocol/sdk 属 v1。拟用 Node 24 LTS 与 TypeScript，实施时核实 npm stable、engines、peer dependencies 和 Inspector 兼容性，锁精确版本，未完成实装验证。

2026-07-28 协议用请求 _meta 和 MCP-Protocol-Version 进行版本协商，可选 server/discover。兼容 2025-11-25 等旧客户端的 initialize、initialized 与会话语义。采用 SDK 支持的双版本路径，实测不支持时隔离旧适配器并缩小宣称范围。现代请求无状态。旧传输会话绑定主体、客户端与过期时间，重启后可重连。均支持 tools/list、tools/call、输入输出校验、structuredContent 及文字摘要。协议错误走 JSON-RPC，业务错误用 isError，认证失败走 HTTP。取消连接传播中止信号，已提交事务靠回执恢复。

## 拟新增运行文件

- mcp-server/src 下 config、auth、schemas、tools、clients、middleware、server.ts 和 index.ts，配 tests、package.json、锁文件、tsconfig、Dockerfile、.env.example。禁止导入其他模块源码。主仓 compose.mcp.yml 作为可选叠加，保留 compose.yml 独立启动。服务以非 root 运行，禁止挂载数据库和 Docker socket。
- 本地独立假数据与测试签发者。生产配置 MCP_PUBLIC_URL、OAUTH_ISSUER、JWKS_URI、INTERNAL_API_BASE、ALLOWED_ORIGINS、BODY_LIMIT、TIMEOUT_MS、LOG_LEVEL。认证材料使用部署密钥挂载，样例只写占位。启动校验，生产禁用测试开关。
- 域名候选 mcp.grafiechen.com/mcp，须确认 DNS 和证书。仅公开 MCP、必要发现、授权端及域名验证。内部 REST 仅服务网络，反代显式拒绝内部路径，数据库、健康和管理不公网开放。OAuth 入口需验证现有登录 Cookie 可达，必要时让授权页与登录同源。
- Cloudflare 与上游反代对流式路径禁缓存、禁缓冲与 HTML 挑战，保留 Authorization、Accept、Origin、MCP 协议及会话头，验证 JSON 与 SSE、客户端中断、长连接、OPTIONS 和旧协议重连。SPA 不接管发现路径。线上规则未读取。
- 试点建议容器上限 256 MiB、0.5 CPU，按压测调整，先核对剩余资源。正文 256 KiB，内部 8 秒、请求 15 秒，代理流超时独立配置。内部 /health/live 看进程，/health/ready 检查配置、密钥与业务连通。unless-stopped、优雅排空，日志轮转建议 10 MiB × 3，监测工具次数、P95、失败率、拒绝和重试。
- 上线依次演练恢复、增量迁移、关闭开关部署、只读试点、开放逐项写入、再启用插件。失败先断写、降级只读或停新服务，保留旧 Sites 和网站，按 05 回滚。Phase 0 不执行任何部署。
