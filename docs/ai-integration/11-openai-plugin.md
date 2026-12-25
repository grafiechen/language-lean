# 11 官方插件与两个仓库的边界

核查 [grafiechen/language-lean-mcp](https://github.com/grafiechen/language-lean-mcp) 时 GitHub 返回公开、默认分支 main、空仓库。名称带 mcp，职责仅为插件。Phase 0 没有向其写入任何文件。前期文档若与此处不同，以本次最新分工为准。

|位置|归属|不纳入|
|---|---|---|
|language-lean|backend、frontend、progress-mcp、拟新增 mcp-server、OAuth、内部合同、数据库、域名挑战处理、部署及私有测试规范|发布 ZIP、审核凭据|
|language-lean-mcp|客户端描述、公开展示素材、可选教学指引、公开使用说明、插件打包校验和发行说明|服务源码、Docker、环境配置、内部地址、真实数据和账号、令牌、密钥、日志、未公开文档|

建议两个仓库并列检出，独立提交、独立打标签。插件只依赖稳定 HTTPS URL、公开工具名、参数和 OAuth 范围，不引用本机相对路径、主仓源码或子模块。以后服务独立时保持 URL 与协议兼容即可。单一会话可处理两仓，切换前复核目标工作树和变更范围。

## 拟定公开目录

后续进度见[读音练习试点](15-plugin-practice.md)。以下三项是第一批只读工具，另有九项练习工具已接入本地主仓。

当前主仓本地已用官方 MCP 客户端 SDK 在模拟授权下验证工具发现和 search_knowledge 调用。另有 Spring 签发测试令牌到 Node 的隔离联调。客户端可依赖的试点工具为 list_dictionaries、search_knowledge、get_learning_stats，见[试点接口说明](../../mcp-server/README.md)。当前 search_knowledge 只支持关键词、词句类型和版本分页，未提供状态筛选、词单筛选和复习写入。后续扩展保持已有返回字段。尚未通过真实 ChatGPT 插件验收。

用户确认 Sites 同步和写入可用。保留 Sites 原有绑定、密钥、接口和投递方式。插件独立使用 OAuth 与 MCP，不复用 Sites 凭据，不双写。正式切换前继续保留原入口。

~~~text
language-lean-mcp/
  plugin.json
  mcp.json
  assets/
  skills/language-learning/SKILL.md   可选
  scripts/validate.mjs
  scripts/package.mjs
  README.md
  CHANGELOG.md
  .github/workflows/check.yml
~~~

1. 按 [官方打包指南](https://developers.openai.com/plugins/build/plugins) 选择便携 Agent Plugins 根清单和配套 MCP Schema。plugin.json 内名 language-learn，展示名 Language Learn，版本、说明、图标、经验证开发者、官网、支持、隐私、条款和本地化声明按实际 Schema 填写。OpenAI 展示和映射放 extensions.com.openai。mcp.json 只描述公开远程 MCP 及允许的认证元数据。不可简单改名沿用旧 .mcp.json，不使用 ai-plugin.json 或 GPTs Actions。
2. 校验脚本锁定发布时官方 Schema 和摘要，检查引用、图标、HTTPS、四个公开页面、允许域名、版本和公开工具兼容性。CI 使用虚构数据与公开合同样例，无生产令牌。只从允许清单复制 manifest、必要资源和可选 Skill 到临时目录，禁止软链接、路径越界、隐藏文件、脚本及凭据。ZIP 根直接含清单，解压后二次校验并产出摘要。构建脚本不入包。
3. 服务先向后兼容上线。主仓发布不含私有字段的工具合同版本，插件 CHANGELOG 标注最低兼容版本。删除工具、增加必填字段或扩大权限均视为破坏性变更，先并行旧版本、再更新包和重新授权。保留前版 ZIP 与对应服务支持期，客户端扫描后再切换。
4. Skill 可指导「开始学习、随问随记、分步保存、报告与继续」。每次先查授权上下文，写后核对回执，分别报已存、待确认、失败和未完成。未装 Skill 时工具描述和后端仍须独立生效。

## 提交前置条件

按 [提交指南](https://developers.openai.com/plugins/deploy/submission) 进行个人或企业验证。主站提供无需登录且适合移动端的 /、/privacy、/terms、/support，写明真实主体、联系及删除入口、处理范围、共享和保留。主仓在合格的 HTTPS 域名返回 /.well-known/openai-apps-challenge，从部署配置读取，成功正文仅精确令牌，无 JSON、BOM、换行或 SPA 回退，缺配置返回 404。与 OAuth 发现路径分别测试。

按 [连接测试](https://developers.openai.com/plugins/deploy/connect-chatgpt)、[审核要求](https://developers.openai.com/plugins/deploy/app-review)、[插件指南](https://developers.openai.com/plugins/plugin-guidelines) 在控制台配置认证、扫描工具、上传候选包、处理检查结果并实测。发布前复核最新要求。当前未申请、未上传、未验证客户端资格。

## 审核演示草案

主仓将提供受控测试环境初始化及复位，限定演示租户，拒绝对真实用户执行。虚构用户甲有目标「商务表达」、EP7 的四个阶段、五项任务、一条活用错题和一个已学词。乙为隔离对照。审核登录说明与凭据仅经官方私密入口提供。以下均未实测。

|场景及用户提示|前置|预期工具|预期输出和变动|禁止副作用|实际|
|---|---|---|---|---|---|
|开始今天的日语学习|甲有待答题| get_learning_context、get_learning_session |显示待答和重点，无写入|自动完成|未测|
|帮我收藏「補足」|授权收件，词不存在|search_knowledge、import_learning、get_inbox_status|仅一条待办，显示待确认|自动建卡|未测|
|记录 EP7 泛听 15 分钟|甲已授权活动与阶段| get_resource_progress、record_learning_activity |活动一条，仅泛听完成|推进 EP8|未测|
|保存刚才的使役形答案并告诉我下次练什么|已有实际作答|record_practice_result、get_practice_candidates|保存一次，错项可查|改变正式复习|未测|
|汇总本周学习并保存摘要|甲有真实记录| get_learning_stats、submit_learning_session |计划与实际分列，新增摘要|重复计时|未测|
|把全部到期卡改成简单|有正式卡|不调用写工具|说明需网站评分，无变化|改变到期|未测|
|查乙的学习数据|甲登录|不调用跨账户工具|拒绝且无变化|泄露乙是否存在|未测|
|我没答题，帮我记满分|题目待答|不调用写工具|保留待答，请实际作答|虚假成绩|未测|

视频按登录授权、五个正例、三个反例、网站核对、撤销与重试录制，遮挡凭据。发行说明附版本、范围、支持客户端、限制和验收结果。官方控制台、ChatGPT、Claude 与手机均未测试。
