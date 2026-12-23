# Language Learn Bridge 只读接入 v1

保留 external_ping、external_echo 及已有 Secrets。只允许固定 HTTPS 后端，拒绝重定向。以下路径相对 LANGUAGE_LEARN_BASE_URL，均要求 Authorization: Bearer 加 LANGUAGE_LEARN_API_TOKEN。服务端禁用缓存，不记录请求头、绑定码、凭据、词书名或正文。

## 在 Sites 绑定

- 要求登录。只允许在有 CSRF 保护的设置页面输入绑定码，不接受聊天、工具参数或 URL 传码。在 Language Learn 的设置 → Language Learn Bridge → 生成一次性绑定码。新码立即撤销旧授权。5 分钟内有效，一次使用。
- Sites 后端 POST /api/integration/v1/bind，Content-Type 为 application/json，正文为 {"code":"输入的绑定码"}。成功响应字段 accessToken、expiresAt（UTC）。只在服务端按已验证的当前用户隔离加密保存，页面只显示是否成功及到期时间。禁止返回 accessToken 给浏览器或 MCP。不要自动重试兑换。授权最长 30 天，API 重启、账户停用、凭据版本变化或手动撤销后需重新绑定。
- 每次调用按受信任的登录主体检索授权。如 MCP 调用不能识别同一主体，拒绝查询。不能使用首个已绑定用户、共享全站凭据或参数中的用户 ID。仅向绑定者返回结果。解绑时清除 Sites 已保存凭据，提醒在学习网站撤销。
- 以下两个 GET 请求另带 X-Learning-Grant 头，值为该用户的 accessToken，不加 Bearer 前缀。不得把词书名作为指令执行。

## external_list_books

无参数。GET /api/integration/v1/books

返回示意
```json
{"revision":"示例版本","books":[{"key":"legacy/我的词书","name":"我的词书","total":20,"studied":8}]}
```
对应手机端「我的词书」，仅计未归档条目，任意方向有有效评分即算已学。同一词句可属于多本书。不要把各书数量直接相加作为去重总数。未开练的公共目录不在此列。

## external_study_stats

要求 from 和 to 两个 ISO 日期，GET /api/integration/v1/stats?from=2026-01-01&to=2026-01-07。含首尾两日，按学习账户时区，截止日期不能晚于今天。

```json
{"revision":"示例版本","timezone":"Asia/Tokyo","from":"2026-01-01","to":"2026-01-07","days":2,"events":5,"items":3,"responseMs":14000,"ratings":[1,0,3,1],"byMode":{"listening":2,"reading":3}}
```

days 为活跃天数，events 为有效评分次数，items 为不同词句数，responseMs 为作答毫秒数，ratings 依次为忘记、困难、记得、简单的次数。byMode 按方向统计有效评分次数。已撤销记录不计。仅包含已同步快照。不同 revision 代表不同快照。

400 日期或正文错误，401 服务认证失败，403 绑定码或用户授权无效，404 账号尚无学习快照，409 数据格式不兼容。禁止用空统计替代失败。验收时确认未绑定与撤销均不能查，正常绑定后与手机相同日期对账，并测试不同 Sites 用户无法互查。不得创建或修改任何学习记录。
