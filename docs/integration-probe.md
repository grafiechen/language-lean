# ChatGPT Sites / MCP 连通性验证

本页介绍两个 HTTP 探针。MCP 工具应在受信任的服务端调用它们。单独的探针凭据没有学习数据权限，[只读查询](bridge-sites.md)还需用户授权。网络路径为 Sites → MCP 服务端 → HTTPS 网关 → Spring API。浏览器不接触服务密钥，无需为插件放开跨域。

## 配置

用密码管理器生成至少 32 字节随机值，以不带空格的 Base64URL 字符串保存。把同一个值分别注入 API 容器的 `INTEGRATION_BEARER_TOKEN` 和 MCP 服务端的密钥存储。只通过请求头 `Authorization: Bearer <token>` 传递。未配置、空白、凭据错误或重复请求头均拒绝。轮换时同步更换两端并重建 API 容器。

正式和开发 Compose 均仅给 api 服务传入该变量。沿用已有数据库和其他配置。以下示例用于本地 Bash，在仓库根目录执行。开发环境使用原有的 `-f compose.dev.yml`。生产中由部署工具注入，保持 HTTPS，限制容器管理和日志访问。

```bash
set +x
read -rsp 'Integration token: ' INTEGRATION_BEARER_TOKEN
echo
export INTEGRATION_BEARER_TOKEN
docker compose config --quiet
docker compose up -d --build api web
unset INTEGRATION_BEARER_TOKEN
```

不要把令牌放进前端变量、工具参数、URL、例句、Git、工单或聊天。关闭网关及 MCP 的请求头与正文记录，避免 curl -v、完整 compose config、容器 inspect 结果外传。echo 会返回请求正文中的任何字段，测试只用合成数据。

## HTTP 合约

|请求|成功响应|
|---|---|
|GET /api/integration/ping|200，示例 `{"status":"ok","serverTime":"2026-12-23T01:02:03Z","version":"0.1.0-SNAPSHOT"}`。时间为 UTC，版本取 JAR Implementation-Version，散装类运行时为 dev。只表示应用可响应，不检测数据库或外部服务。|
|POST /api/integration/echo|200，Content-Type 为 application/json。请求使用 UTF-8 application/json，单个有效 JSON 值，支持对象、数组、字符串、数字、布尔和 null。通过解析校验后按原始字节响应，不包装，不合并，不存储。|

两者均不读取登录身份。失败时 401 携带 WWW-Authenticate: Bearer 和 `{"code":"UNAUTHORIZED"}`。echo 空正文、非法 JSON 或多份 JSON 返回 400，超过 1 MiB 返回 413，媒体类型错误返回 415。网关可能设置更低限制。调用方按状态码判断，避免解析空错误正文。

## curl 验收

已有服务时直接从这里开始。默认使用 Compose web 的回环地址，直连本地 Java 服务时改用 8080。通过标准输入提供认证头，避免令牌出现在命令行参数。不要在共享终端开启跟踪。

```bash
set +x
base=http://127.0.0.1:5173/api/integration
read -rsp 'Integration token: ' probe_secret
echo
probe() {
  printf 'Authorization: Bearer %s\n' "$probe_secret" | curl -fsS -H @- "$@"
}
probe "$base/ping"
probe -H 'Content-Type: application/json' --data-binary '{"中文":"学习","日语":"勉強","假名":["べんきょう","カナ"],"meta":{"n":1}}' "$base/echo"
curl -sS -o /dev/null -w '%{http_code}\n' "$base/ping"
curl -sS -o /dev/null -w '%{http_code}\n' -H 'Authorization: Bearer deliberately-invalid' -H 'Content-Type: application/json' -d '{}' "$base/echo"
(
  set -e
  tmp=$(mktemp -d)
  trap 'rm -f "$tmp/in" "$tmp/out" && rmdir "$tmp"' EXIT
  python3 -c 'import json; print(json.dumps([{"id":i,"word":"読む","kana":"よむ","zh":"读"} for i in range(1000)],ensure_ascii=False))' > "$tmp/in"
  probe -H 'Content-Type: application/json' --data-binary "@$tmp/in" "$base/echo" > "$tmp/out"
  cmp "$tmp/in" "$tmp/out" && echo "1000 OK"
)
unset probe_secret
```

两条负例均应显示 401。后端自动测试在 backend 下执行 `mvn -Dtest=IntegrationProbeTest,ApplicationSmokeTest test`。测试使用随机端口、临时令牌和 H2。插件联调时再用同一套合成数据核对 MCP 工具输入与输出，单独记录工具侧截断、超时和字符编码问题。MCP 重新序列化时比较 JSON 值，HTTP 直连可逐字节比较。
