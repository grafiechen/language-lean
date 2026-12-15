# v2.0 原型逐页核对

审计基线 f5cb3b6。Figma MCP 读取 7 组 64 个 390×824 框架及其文字，核对节点、标题、交互和数据来源。静态节点读取不等于真机像素验收。按页面核心动作计算，已完成6，部分完成27，未完成31。P0-A 改动后的进展另见实施计划。

|画板|页面|阶段|现状|已有行为或验收缺口|
|---|---|---|---|---|
|1:2|[01  今日学习](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-7)|P0-A|部分完成|今日有效评分/独立项与两种模式计数；缺全模式到期与任务对照|
|1:2|[02  选择学习](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-31)|P0-A|部分完成|可选词书模式数量；缺按条目启用和到期单练|
|1:2|[03  读音测试](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-55)|P0-A|已完成|可选输入、揭晓、跳过，缺读音不出题|
|1:2|[04  答案与评级](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-69)|P0-A|已完成|释义例句、错误类型、四档、卡片独立保存|
|1:2|[05  句子训练](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-90)|P0-B|已完成|中译日先隐藏原文，自评，揭晓可播|
|1:2|[06  我的词库](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-105)|P0-A|部分完成|有搜索、词书、导入；缺按薄弱模式和到期筛选|
|1:2|[07  学习统计](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-132)|P0-A|部分完成|有分模式次数及忘记数；缺时间段与作答来源|
|1:2|[08  数据与同步](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=1-159)|P0-A|部分完成|有本机及同步状态、导出；缺待同步数和恢复冲突分项|
|5:2|[09  词书管理](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-10)|P0-A|部分完成|管理词书可用；名称作键，删除改归第一本，缺独立关联|
|5:2|[10  单词详情](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-30)|P0-A|已完成|详情、编辑、音频、各模式到期及专项|
|5:2|[11  新学单词](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-50)|P0-A|未完成|直接答题，缺先预习后闭卷和稍后再学|
|5:2|[12  听辨测试](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-72)|P0-A|已完成|隐藏文本、语速、重播和跳过，设备音色待真机|
|5:2|[13  句子答案](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-89)|P0-B|部分完成|答案显示原文假名及备注，缺结构化关联|
|5:2|[14  学习完成](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-110)|P0-A|部分完成|评级分布与导出；缺用时、独立数和错题复测|
|5:2|[15  错题本](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-129)|P0-A|部分完成|可筛最近50条忘记并复测；缺日期和模式词书组合|
|5:2|[16  词书导入预览](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-149)|P0-A|部分完成|固定列、跳错和预览；缺映射和同ID编辑冲突说明|
|5:2|[17  学习设置](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-169)|P0-A|部分完成|数量与记忆率可调；缺模式开关和语速设置入口|
|5:2|[18  离线与同步](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-189)|P0-B|部分完成|离线刷新、补传、冲突提示；缺待传明细与手动合并|
|5:2|[19  辞书管理](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-208)|P1|部分完成|已有公开来源和发布历史；缺多辞书启停与排序|
|5:2|[20  辞书导入](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-228)|P1|部分完成|有种子处理与后台规范JSON；缺原始包任务、取消及卸载|
|5:2|[21  辞书查询](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-248)|P0-B|部分完成|写法假名查询与选义项；缺可选活用还原和精确优先|
|5:2|[22  编辑 / 收藏词条](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-268)|P0-A|部分完成|可编辑和保存义项，缺单条模式配置|
|5:2|[23  暂停与恢复](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-288)|P0-A|部分完成|按队列续学；输入未保存，离开缺确认|
|5:2|[24  空队列 / 完成](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=5-307)|P0-A|部分完成|无待学可转词库；缺单独到期清空与继续新学|
|6:2|[25  AI 练习中心](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-7)|P2|未完成|按真实错题推荐，关闭时保留普通学习|
|6:2|[26  生成练习](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-27)|P2|未完成|范围、数量、难度和预算预留|
|6:2|[27  独立作答](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-47)|P2|未完成|隐藏答案，记录提示与跳过|
|6:2|[28  AI 批改反馈](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-67)|P2|未完成|结构化反馈和确认后入错题|
|6:2|[29  情景对话](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-87)|P2|未完成|多轮角色和集中批改|
|6:2|[30  AI 训练总结](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-107)|P2|未完成|按独立与辅助统计并导出费用|
|6:2|[31  AI 设置与预算](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-127)|P2|未完成|服务端模型、测试连接、预算和停用|
|6:2|[32  AI 异常与降级](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=6-147)|P2|未完成|限额、超时、答案保留及缓存降级|
|12:2|[33  句子学习中心](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-7)|P0-B|部分完成|学习页有四种句子入口，缺拼接和专属筛选|
|12:2|[34  新增句子](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-27)|P0-B|部分完成|新增句子和批导可用；缺无译文草稿和切分|
|12:2|[35  拆分与校正](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-47)|P0-B|未完成|本地建议、人工合并拆分及版本确认|
|12:2|[36  句子拼接](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-67)|P0-B|未完成|唯一块ID、打乱、撤回和键盘选择|
|12:2|[37  拼接反馈](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-92)|P0-B|未完成|表层比较、变体、提示及独立复测|
|12:2|[38  独立中译日](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-112)|P0-B|已完成|可独立无提示中译日，AI批改另计|
|12:2|[39  新句预习与跟读](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-129)|P0-B|部分完成|可看详情和听音，缺跟读录音与分步隐藏|
|12:2|[40  句子复习状态](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=12-149)|P0-B|部分完成|四模式到期，缺拼接和词块修订|
|13:6|[41  我的场景](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-11)|P2|未完成|场景库、搜索和标签|
|13:6|[42  自定义场景](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-31)|P2|未完成|手动描述、关系与预算预览|
|13:6|[43  场景课程预览](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-51)|P2|未完成|课程预览、筛选和确认|
|13:6|[44  场景课程详情](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-71)|P2|未完成|版本、脚本、离线重用和复习|
|13:6|[45  真实对话复盘](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-91)|P2|未完成|原话、意图和不确定标记独立存储|
|13:6|[46  场景训练反馈](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-111)|P2|未完成|人工确认建议及独立复测|
|13:6|[47  场景历史与进度](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-131)|P2|未完成|按场景历史和弱项导出|
|13:6|[48  场景生成状态](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-148)|P2|未完成|生成任务幂等、异常和取消说明|
|13:165|[49  语音练习中心](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-170)|P0-B|部分完成|播放、听句与跟读自评已有；缺通用练习组件|
|13:165|[50  例句跟读](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-190)|P0-B|部分完成|例句和音频已有，缺录音或听写|
|13:165|[51  录音与回放](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-210)|P0-B|未完成|录制、停止、取消与隐私清理|
|13:165|[52  识别与内容对照](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-227)|P0-B|未完成|原始/修正转录、差异和确认|
|13:165|[53  语音权限与降级](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-247)|P0-B|部分完成|播放失败可跳过，缺麦克风与听写降级|
|13:165|[54  Podcast 材料库](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-264)|P1|未完成|材料、授权来源、时间戳和片段|
|13:165|[55  Podcast 精听播放器](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-284)|P1|未完成|盲听、理解、重听和循环|
|13:165|[56  Shadowing 与复述](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-304)|P1|未完成|同篇跟读和独立时长|
|13:324|[57  语法学习中心](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-329)|P1|未完成|每日语法与同根辨析|
|13:324|[58  语法详情](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-349)|P1|未完成|接续、释义及来源分离|
|13:324|[59  动词活用表](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-369)|P1|未完成|校验分类、完整表和默写表|
|13:324|[60  动词随机测试](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-389)|P1|未完成|按变形抽测、等价答案和重测|
|13:324|[61  数字与量词](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-409)|P1|未完成|日期、量词和不规则读音|
|13:324|[62  教材与学习进度](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-429)|P1|未完成|教材真实页码和独立进度|
|13:324|[63  今日计划与报告](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-449)|P0-A|部分完成|有今日导出，缺任务、真实分钟和外部补录|
|13:324|[64  数据备份与恢复](https://www.figma.com/design/Kw286cpmQxUNGlmSB9CZbk?node-id=13-469)|P0-A|部分完成|有快照恢复与事件去重，缺校验和、逐项冲突及范围|

依据为前端 StudyPage.vue 的 view=0–10 及 features/mobile 模块、原版 DictionaryPage、AdminPage、OfflinePage 及 [控制器索引](./v2-inventory.md)。25–32 和 41–48 的 AI 能力均未启用；49–53 的 Shadowing 和收费增强分属 P1、P2。19–21 的基础检索保留在 P0-B，原始格式任务后移至 P1。
