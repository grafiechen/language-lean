# 发给 Sites 的开发任务 · AI 学习收件箱

在现有 Language Learn Bridge 里增加 MCP 工具 external_import_learning 和学习成果投递页面，保留已有工具。沿用 [账号绑定和查询](bridge-sites.md) 的安全限制。若还没接绑定，先完成绑定。禁止把内容写入 Sites 本地词库代替调用外部 API。

1. 用户登录学习网站，通过「设置 → Language Learn Bridge · 授权管理 → 新绑定码权限 → 只读 + 投递到 AI 学习收件箱」生成新码，在 Sites 的安全绑定页面输入。bind 结果新增 inbox 布尔值，只有 true 允许投递。只读用户提示重新授权。禁止在聊天、日志或 MCP 参数中请求绑定码、用户授权或服务凭据。
2. 仅在用户明确要求同步后调用。显示日期、来源、目标词书、听力分钟数、词句清单供确认。根据上下文补充准确的假名、中文释义及原创例句，无法确定的先向用户核实。没有明确听力时长就填 0。不要把查词、接触或听力换算为复习评分。不得自动读取其他聊天。
3. 服务端 POST ${LANGUAGE_LEARN_BASE_URL}/api/integration/v1/inbox。使用 application/json、Authorization: Bearer ${LANGUAGE_LEARN_API_TOKEN} 和 X-Learning-Grant: 当前登录用户的 accessToken。固定 HTTPS 服务，禁止重定向、跨用户访问、输出或记录凭据、请求正文。不能确认 MCP 调用者身份时拒绝请求。
4. 请求示例（直接提交，不要套 payload）。每个逻辑批次生成新 UUID v4 并保留至确认成功，重试必须复用同一 ID 和相同内容。

```json
{
  "requestId": "b688805b-b597-46f4-9922-e5e1e1beff6b",
  "date": "2026-12-23",
  "source": "Podcast · 日本职场",
  "book": "Podcast 生词本",
  "podcastMinutes": 30,
  "items": [
    {"kind":"word","word":"見積もり","reading":"みつもり","meaning":"报价，估算","example":"見積もりをお願いします。"},
    {"kind":"sentence","word":"少々お待ちください。","reading":"しょうしょうおまちください。","meaning":"请稍等。","example":""}
  ]
}
```

5. date 是学习账户当地日期，不得晚于今天。source 非空最多 150 字符，book 非空最多 80 字符，podcastMinutes 为 0–1440 整数。items 最多 100 条，只有时长大于零才能传空数组。kind 为 word 或 sentence，word 和 meaning 必填各最多 500，reading 必填最多 1000，example 可省略最多 1000。文本去除首尾空白，不含控制符。多批次不要重复计同一段听力。
6. 成功 200 返回 requestId、replayed、count。结果明确写「已投递，待网站确认」，不能说已加入词书。重复返回 replayed=true 不重复计数。401 服务认证失败，403 请重新绑定收件权限，404 请在学习网站先同步，409 检查批次冲突或并发版本，不换 ID 盲重试，413 快照超限，429 请先处理积压，400 检查参数。
7. 用户在学习首页「AI 学习收件箱 → 同步收件箱」检查，可选择已有或新词书，确认或忽略。统计查询读取 externalPodcastMinutes，单独显示外部听力，不能与答题毫秒数或 FSRS 评分合并。发布更新的 MCP Plugin，并验证不同用户之间的授权隔离。不要未经确认投递测试内容。
