// 只在测试进程解压本地辞书样本。浏览器使用模拟 HTTP，不接触真实用户和数据库。
const { chromium, webkit } = require("playwright");
const fs = require("fs"),
  z = require("zlib"),
  Papa = require("papaparse"),
  assert = require("assert");
const id = "ac3a4f91-4aad-5f8c-be8c-2a904874b8b8";
function extract(f, n) {
  const line = z
    .gunzipSync(fs.readFileSync("../data/" + f + ".sql.gz"))
    .toString()
    .split("\n")
    .find((l) => l.includes(id) && l.includes('""'));
  return JSON.parse(Papa.parse(line, { delimiter: "," }).data[0][n]);
}
const content = extract("jmdict/generated/jmdict-initial", 2),
  translations = extract("tomoshi/generated/tomoshi-translations", 3);
for (const s of content.senses) s.translations = translations[s.id];
const entry = {
  id,
  content,
  written: "許可",
  status: "PUBLISHED",
  languageCode: "ja",
  currentRevision: 2,
};
// 从原始 SQL 读取候选及各义项译文，确保扩展检索不依赖固定命中样本。
function lookupFixtures(){
  const read=f=>z.gunzipSync(fs.readFileSync("../data/"+f+".sql.gz")).toString().split("\n")
  const map=new Map()
  for(const line of read("tomoshi/generated/tomoshi-translations")){
    if(!/膝盖|牛肉|見積|估价|估算|估計|报价|估计/.test(line)&&!line.startsWith("1d1e40ab-ed01-541b-a22a-7255f2f42646")) continue
    if(!/^[a-f0-9-]{36},/.test(line)) continue
    const [id,,,raw]=Papa.parse(line,{delimiter:","}).data[0]
    map.set(id,{id,translations:JSON.parse(raw),languageCode:"ja",status:"PUBLISHED",currentRevision:1})
  }
  for(const line of read("jmdict/generated/jmdict-initial")){
    const first=map.get(line.slice(0,36)),second=map.get(line.slice(37,73))
    if(first)first.written=Papa.parse(line,{delimiter:","}).data[0][1]
    if(second&&line[74]==='"'){
      second.content=JSON.parse(Papa.parse(line,{delimiter:","}).data[0][2])
      for(const s of second.content.senses)s.translations=second.translations[s.id]
    }
  }
  return map
}
const dictionary=process.env.LOOKUP_ONLY?lookupFixtures():null;
(async () => {
  const port = (process.env.MOBILE_WEBKIT ? 4590 : 4591) + (process.env.LOOKUP_ONLY ? 8 : process.env.FOUNDATION_ONLY ? 6 : process.env.SHADOW_ONLY ? 2 : process.env.COURSE_ONLY ? 4 : 0);
  const origin = "http://127.0.0.1:" + port;
  // 使用发布产物的真实权限策略，避免本地允许录音但部署后被响应头禁止。
  const policy = fs.readFileSync("dist/_headers","utf8").match(/Permissions-Policy:\s*([^\r\n]+)/)?.[1]
  assert.equal(policy, "camera=(), microphone=(self), geolocation=()")
  assert(fs.readFileSync("security-headers.conf","utf8").includes('Permissions-Policy "' + policy + '" always;'))
  // 在同一个本地地址模拟发布第二版，验证真实的控制器接管与刷新。
  let upgraded=false
  const version=JSON.parse(fs.readFileSync("dist/version.json","utf8"))
  const next={version:"fa12345"}
  const replacement=new Map()
  if(process.env.VERSION_ONLY){
    // 使用第二次真实构建的内容指纹，避免 WebKit 复用同一 URL 的模块。
    process.env.WORKERS_CI_COMMIT_SHA=next.version
    const build=await (await import("vite")).build({logLevel:"error",build:{write:false}})
    for(const f of build.output)replacement.set("/"+f.fileName,f.type==="chunk"?f.code:f.source)
    assert(replacement.has("/version.json"))
  }
  const releaseFixture={name:"release-fixture",configurePreviewServer(server){
    server.middlewares.use((req,res,pass)=>{
      const path=req.url.split("?")[0]
      if(!upgraded)return pass()
      const key=req.headers.accept?.includes("text/html")?"/index.html":path
      if(!replacement.has(key))return pass()
      res.setHeader("Content-Type",key.endsWith(".html")?"text/html; charset=utf-8":key.endsWith(".css")?"text/css":key.endsWith(".js")?"text/javascript":"application/json")
      res.setHeader("Cache-Control","no-store")
      res.end(replacement.get(key))
    })
  }}
  const server = await (
    await import("vite")
  ).preview({
    root: ".",
    configFile: false,
    plugins:process.env.VERSION_ONLY?[releaseFixture]:[],
    preview: { host: "127.0.0.1", port, strictPort: true, headers: {"Permissions-Policy":policy} },
  });
  const browser = await (
    process.env.MOBILE_WEBKIT ? webkit : chromium
  ).launch(process.env.MOBILE_WEBKIT ? {} : {args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  try {
    for (const width of [320, 390]) {
      upgraded=false
      const p = await browser.newPage({
        viewport: { width, height: 824 },
        isMobile: true,
        // WebKit 的 Service Worker 会绕过 Playwright 模拟接口，断网重开单独在 Chromium 验证。
        serviceWorkers: process.env.MOBILE_WEBKIT ? "block" : "allow",
        colorScheme: width === 320 ? "dark" : "light",
      });
      p.on("pageerror", (e) => console.log(e.message));
      if (!process.env.MOBILE_WEBKIT && width === 320 && !process.env.VERSION_ONLY) {
        await p.addInitScript(() => {
          if (sessionStorage.shellInterrupted) return
          const workers = navigator.serviceWorker
          const register = workers.register.bind(workers)
          workers.register = (...args) => {
            if (sessionStorage.shellInterrupted) return register(...args)
            sessionStorage.shellInterrupted = "1"
            return Promise.reject(new Error("首次注册时断网"))
          }
        })
      }
      p.setDefaultTimeout(10000);
      const owner = "00000000-0000-4000-8000-000000000001";
      let remote = { owner, revision: null, payload: null },
        offline = false;
      let assessments=0
      let initialDownload=true
      if(process.env.BRIDGE_ONLY){
        const requestId=require("node:crypto").randomUUID()
        remote={owner,revision:require("node:crypto").randomUUID(),payload:{
          schemaVersion:"mobile-1",timezone:"Asia/Tokyo",decks:["我的词书"],items:[],reviews:[],undos:[],
          session:null,limit:20,retention:0.9,speed:1,
          materials:[{type:"bridge-batch-1",eventId:requestId,batch:{requestId,date:"2025-01-02",
            source:"Podcast",book:"通勤",podcastMinutes:30,items:[{kind:"word",word:"聞く",meaning:"听",reading:"きく"}]}}]
        }}
      }
      let syncGate
      await p.route("**/api/**", async (r) => {
        const u = r.request().url();
        const headers = {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Headers": "content-type,x-csrf,x-learning-account",
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        };
        if (r.request().method() === "OPTIONS")
          return r.fulfill({ status: 204, headers });
        if (offline) return r.abort();
        if (u.includes("/api/v1/bridge/")) {
          assert.equal(r.request().headers()["x-learning-account"],owner)
          assert.equal(r.request().method(),"POST")
          return r.fulfill({headers,json:u.endsWith("/code")?{code:"mock-code",expiresAt:"2030-01-01T01:00:00Z"}:{pending:false}})
        }
        if(initialDownload && u.endsWith("/mobile") && r.request().method()==="GET"){
          initialDownload=false
          await p.getByText("正在读取云端学习记录…").waitFor()
          assert.equal(await p.getByRole("navigation",{name:"学习导航"}).count(),0)
        }
        if(u.endsWith("/pronunciation")){
          if(r.request().method()==="GET")return r.fulfill({headers,json:{enabled:true}})
          const body=r.request().postDataJSON()
          assert(body.confirmed && body.userId===owner && body.reference==="もう帰ります。")
          const pcm=Buffer.from(body.wav,"base64")
          assert.equal(pcm.toString("ascii",0,4),"RIFF")
          assert.equal(pcm.readUInt32LE(24),16000)
          assert.equal(pcm.readUInt16LE(22),1)
          assert.equal(pcm.readUInt32LE(40),pcm.length-44)
          if(process.env.MOBILE_WEBKIT) assert.equal(pcm.length,32044)
          else assert(pcm.length>16000 && pcm.subarray(44).some(b=>b!==0))
          assessments++
          return r.fulfill({headers,json:{score:68,accuracy:60,fluency:85,completeness:90,words:[{word:"帰り",score:50,error:"Mispronunciation"}]}})
        }
        if (u.endsWith("/practice")) {
          if (r.request().method() === "GET")
            return r.fulfill({
              headers,
              json: {
                enabled: true,
                model: "local-mock",
                reserve: 0.01,
                today: { calls: 0, usd: 0 },
                month: { calls: 0, usd: 0 },
                daily: 1,
                monthly: 2,
              },
            });
          const request = r.request().postDataJSON();
          assert(request.confirmed);
          if(request.action==="dialogue"){
            return r.fulfill({headers,json:{content:{lines:[{word:"天気はどうですか。",meaning:"天气如何？",reading:"てんきはどうですか。",notes:"礼貌"}]},usd:0.001}})
          }
          if(request.action==="dialogueReview"){
            assert.equal(request.answer,"对方：天気はどうですか。\n我：雨です。\n对方：天気はどうですか。\n我：晴れです。")
          }
          const content = request.action==="split"?{model:"local-mock",promptVersion:"ja-split-1",parts:[{text:"雨",role:"名词",difficulty:"basic",start:0,end:1},{text:"です。",role:"礼貌",difficulty:"standard",start:1,end:4}]}:request.action==="scene"?{lines:["雨です。","晴れです。","曇りです。"].map((word,n)=>({word,reading:["あめです。","はれです。","くもりです。"][n],meaning:["下雨。","晴天。","多云。"][n],notes:"礼貌"}))}:request.answer
            ? {
                verdict: "正确",
                corrected: "雨です。",
                natural: "雨です。",
                kana: "あめです。",
                translation: "下雨了。",
                errorType: "无",
                grammar: "名词＋です",
                explanation: "礼貌表达",
                retest: "今天晴天。",
              }
            : {
                questions: ["下雨了。", "晴天。", "阴天。", "今天。", "明天。"],
              };
          return r.fulfill({
            headers,
            json: { content, usd: 0.001, input: 10, output: 20 },
          });
        }
        if (u.endsWith("/mobile") && r.request().method() === "POST") {
          if(syncGate) await syncGate
          const body = r.request().postDataJSON();
          assert.equal(body.base, remote.revision);
          remote = body;
          return r.fulfill({ headers, json: remote.revision });
        }
        if(dictionary&&u.includes("/dictionary")){
          const key=u.split("/").at(-1)
          if(dictionary.has(key))return r.fulfill({headers,json:dictionary.get(key)})
          return r.fulfill({headers,json:{items:[],total:0}})
        }
        return r.fulfill({
          headers,
          json: u.endsWith("/csrf")
            ? { headerName: "X-CSRF", token: "test" }
            : u.endsWith("/mobile")
              ? remote
              : u.includes("/auth/me")
                ? { id: owner, username: "test", roles: [] }
                : u.endsWith(id)
                  ? entry
                  : { items: [entry], total: 1 },
        });
      });
      const click = async (t) => {
        await p.getByText(t, { exact: true }).first().click();
        await p.waitForTimeout(100);
        assert(
          await p
            .locator("main")
            .evaluate((e) => e.scrollWidth <= e.clientWidth),
          t,
        );
      };
      try {
        if(width===320 && !process.env.MOBILE_WEBKIT){
          // 首次入口不可用时仍有可操作的重试入口，不清除学习数据。
          await p.route("**/assets/index-*.js",r=>r.fulfill({status:404,body:"missing"}),{times:1})
          await p.goto(origin+"/study")
          await p.getByText("重新加载",{exact:true}).click()
        }else await p.goto(origin+"/study");
        await p.getByText(/今日已评/).waitFor();
        if(width===320){
          await p.evaluate(()=>window.dispatchEvent(new Event("vite:preloadError")))
          await p.locator("#asset-notice button").click()
          await p.getByText(/今日已评/).waitFor()
        }
        await p.waitForTimeout(300);
        assert(
          await p
            .locator(".study nav")
            .evaluate(
              (nav) =>
                nav.getBoundingClientRect().top >=
                  nav.previousElementSibling.getBoundingClientRect().bottom -
                    1 &&
                nav.getBoundingClientRect().bottom <= innerHeight &&
                nav.scrollWidth <= nav.clientWidth,
            ),
        );
        if (process.env.CAPTURE_STUDY)
          await p.screenshot({ path: "../.cache/home" + width + ".png" });
        if(process.env.VERSION_ONLY){
          await p.getByText(version.version,{exact:true}).waitFor()
          if(!process.env.MOBILE_WEBKIT)await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
          await click("检查更新")
          await p.getByText("已是最新版本",{exact:true}).waitFor()
          await p.evaluate(()=>localStorage.setItem("update-probe","preserved"))
          upgraded=true
          await click("检查更新")
          await p.getByText("立即更新并刷新",{exact:true}).waitFor()
          await p.getByText(version.version,{exact:true}).waitFor()
          await p.getByText("立即更新并刷新",{exact:true}).click()
          await p.getByText(next.version,{exact:true}).waitFor()
          assert.equal(await p.evaluate(()=>localStorage.getItem("update-probe")),"preserved")
          await click("设置")
          await p.getByText(/构建于/).waitFor()
          if(!process.env.MOBILE_WEBKIT){
            await p.context().setOffline(true)
            const response=await p.reload()
            assert(response.fromServiceWorker())
            await p.context().setOffline(false)
          }
          console.log(width,"version passed")
          await p.close()
          continue
        }
        if(process.env.LOOKUP_ONLY){
          await click("词库")
          await click("查辞书")
          const box=p.getByLabel("确认词条后自动加入词单")
          assert(!await box.isChecked())
          await click("新建词单")
          await p.getByPlaceholder("例如 不会的单词").fill("不会的单词")
          await click("创建并选用")
          await box.check()
          await p.getByText(/确认具体义项后加入/).waitFor()
          await p.reload()
          await box.waitFor()
          assert(await box.isChecked())
          for(const [q,word] of [["食べられなかった","食べる"],["見積もらなかった","見積もる"],["膝盖","膝（ひざ）"],["牛肉","牛肉（ぎゅうにく）"]]){
            await p.locator("form input").fill(q)
            await click("查询")
            await p.locator("form button:enabled").waitFor()
            assert((await p.locator(".candidate").first().innerText()).startsWith(word))
          }
          await p.locator(".candidate").first().click()
          assert.equal(remote.payload.items.length,0)
          await p.getByText(/确认义项 ·/).first().click()
          await p.getByText(/牛肉 已加入/).waitFor()
          await p.getByText(/确认义项 ·/).first().click()
          await p.getByText(/牛肉 已在/).waitFor()
          await click("撤销加入「不会的单词」")
          await p.getByText(/已撤销本次归属/).waitFor()
          await click("首页")
          await p.getByRole("button",{name:/阶段测试/}).click()
          await click("批量加入外部错词")
          await p.getByPlaceholder("每行一个日语单词或假名").fill("まないた\nなべ\nひざ\nひざ\nきる\n不存在的词语")
          await click("匹配已有词条")
          await p.getByText(/选中 3 项/).waitFor()
          await p.getByText(/多个候选/).waitFor()
          await p.getByText(/未匹配 ·/).waitFor()
          await click("确认加入重点复测")
          await p.getByText(/本次新增 3 项/).waitFor()
          await click("确认并只练本批")
          await p.getByRole("heading",{name:"まないた",exact:true}).waitFor()
          assert(!/まな板|砧板/.test(await p.locator("main").innerText()))
          await p.waitForTimeout(700)
          const payload=remote.payload
          assert.equal(payload.items.length,1)
          assert.equal(payload.items[0].deck,"未分类")
          assert.equal(payload.reviews.length,0)
          assert.equal(payload.assessment.focus.length,3)
          assert.deepEqual(payload.assessment.sessions[0].questions.map(q=>[q.mode,q.reading]),[["kana","まないた"],["kana","なべ"],["kana","ひざ"]])
          console.log(width,"lookup passed")
          await p.close()
          continue
        }
        if(process.env.PUZZLE_UI_ONLY){
          await p.getByRole("button",{name:/句子训练/}).first().click()
          await p.getByRole("button",{name:/句子拼接/}).click()
          const progress=p.locator(".puzzle-progress")
          const total=JSON.parse(fs.readFileSync("src/features/mobile/foundation-examples.json","utf8")).sentences.length
          await progress.getByText(new RegExp("剩余 "+total+" 句")).waitFor()
          await p.getByLabel("本轮数量").fill("1")
          await click("开始学习")
          const pool=p.locator(".pool button")
          await pool.first().waitFor()
          while(await pool.count())await pool.first().click()
          await click("提交拼接")
          await click("简单")
          await click("返回首页")
          await p.locator("nav").getByText("学习",{exact:true}).click()
          await p.getByRole("button",{name:/句子拼接/}).click()
          await p.waitForURL(url=>url.searchParams.get("foundation")==="7")
          await progress.getByText(new RegExp("剩余 "+(total-1)+" 句")).waitFor()
          await p.getByRole("button",{name:"开始学习",exact:true}).waitFor()
          await p.locator("select").filter({has:p.locator('option[value="基础常用句"]')}).selectOption({label:"个人 · 基础常用句"})
          await p.getByRole("button",{name:/句子拼接/}).click()
          await progress.getByText(/剩余 0 句/).waitFor()
          await p.getByRole("button",{name:/切换到共用基础常用句/}).click()
          await progress.getByText(new RegExp("剩余 "+(total-1)+" 句")).waitFor()
          assert.equal(remote.payload.reviews.length,1)
          console.log(width,"puzzle scope passed")
          await p.close()
          continue
        }
        if(process.env.CONJ_ONLY){
          await p.getByRole("button",{name:/日语活用/}).click()
          await click("规则")
          await p.getByText(/書いて \/ かいて/).first().waitFor()
          await click("训练")
          await p.getByText(/训练范围与目标/).click()
          await p.getByLabel("题量",{exact:true}).fill("2")
          await p.getByLabel(/活用形式/).selectOption({label:"て形"})
          await click("保存训练设置")
          await p.getByText("已保存训练范围与目标").waitFor()
          await click("专项练习")
          await p.getByLabel("活用答案").focus()
          // iOS 键盘平移并缩短可视区域，布局视口仍保持原高。
          await p.evaluate(()=>{
            Object.defineProperties(visualViewport,{
              offsetTop:{configurable:true,value:125},
              height:{configurable:true,value:350}
            })
            visualViewport.dispatchEvent(new Event("resize"))
          })
          await p.waitForTimeout(200)
          const keyboardVerb=await p.locator(".verb-line").boundingBox()
          const keyboardRow=await p.locator(".answer-row").boundingBox()
          assert(keyboardVerb.y>=125 && keyboardRow.y+keyboardRow.height<=475,
            JSON.stringify({keyboardVerb,keyboardRow}))
          await p.evaluate(()=>{
            delete visualViewport.offsetTop
            delete visualViewport.height
            visualViewport.dispatchEvent(new Event("resize"))
          })
          await p.setViewportSize({width,height:360})
          await p.waitForTimeout(350)
          const verb=await p.locator(".verb-line").boundingBox()
          const row=await p.locator(".answer-row").boundingBox()
          const form=await p.locator(".target-form").boundingBox()
          assert(verb.y>=0 && form.y>=verb.y && row.y>form.y && row.y+row.height<=360,
            JSON.stringify({verb,form,row}))
          await p.getByLabel("活用答案").fill("まちがい")
          await click("提交答案")
          await p.setViewportSize({width,height:824})
          await p.getByText(/参考\s/).first().waitFor()
          await p.reload()
          await click("下一题")
          await click("不会")
          await click("本轮总结")
          await p.getByText(/本轮 0\/2/).waitFor()
          await click("训练")
          await click("自定义测试")
          await click("不会")
          await p.getByText(/第 2 \/ 2 题/).waitFor()
          assert.equal(await p.getByText(/参考　/).count(),0)
          await click("跳过")
          await p.getByText(/本轮 0\/1/).waitFor()
          await p.waitForTimeout(800)
          assert.equal(remote.payload.reviews.length,0)
          assert.equal(remote.payload.conjugation.events.length,4)
          assert.equal(remote.payload.conjugation.tests.length,1)
          assert(await p.evaluate(()=>document.querySelector("main").scrollWidth<=innerWidth))
          await click("统计")
          for(const fmt of ["json","md"]){
            await p.getByLabel("报告格式").selectOption(fmt)
            const result=p.waitForEvent("download")
            await click("导出诊断报告")
            const raw=fs.readFileSync(await (await result).path(),"utf8")
            if(fmt==="json"){
              const file=JSON.parse(raw)
              assert.equal(file.conjugation_practice_events.length,4)
              assert.equal(file.conjugation_practice_events[0].user_answer,"まちがい")
              assert.equal(file.conjugation_assessments.length,1)
              assert.equal(file.review_events.length,0)
            }else assert(raw.includes("活用训练")&&raw.includes("まちがい"))
          }
          await click("首页")
          await p.getByRole("button",{name:/日语活用/}).click()
          await p.getByText(/训练范围与目标/).click()
          await p.getByLabel(/活用类别/).selectOption("na")
          await p.getByLabel(/活用形式/).selectOption({label:"肯定 · 简体（普通体）"})
          await click("专项练习")
          assert.equal(await p.locator(".target-form").innerText(),"肯定 · 简体（普通体）")
          const word=await p.locator(".verb-line h2").innerText()
          await p.getByLabel("活用答案").fill(word+"です")
          await click("提交答案")
          await p.getByText("你写的是礼貌体，本题要求简体。",{exact:true}).waitFor()
          console.log(width,"conjugation passed")
          await p.close()
          continue
        }
        if(process.env.STAGE_ONLY){
          await p.getByRole("button",{name:/阶段测试/}).click()
          const counts=p.locator(".counts input")
          for(let n=0;n<12;n+=2)await counts.nth(n).fill(n===2?"2":"0")
          await click("启动学习周期")
          await click("开始基线测试")
          await p.getByLabel("我的答案").fill("不确定的释义")
          await click("提交并继续")
          await p.getByText(/2 \/ 2/).waitFor()
          await p.getByLabel("我的答案").fill("暂存草稿")
          await click("暂停测试")
          await p.getByText("继续测试",{exact:true}).waitFor()
          await p.reload()
          await click("继续测试")
          assert.equal(await p.getByLabel("我的答案").inputValue(),"暂存草稿")
          await p.getByLabel("我的答案").fill("")
          await click("不会")
          await p.getByText(/结果复核/).waitFor()
          await p.waitForTimeout(600)
          assert.equal(remote.payload.reviews.length,0)
          assert.equal(remote.payload.items.length,0)
          const test=remote.payload.assessment.sessions[0]
          assert.equal(test.answers.length,2)
          assert.equal(test.answers[0].result,"待人工确认")
          assert.equal(test.answers[1].result,"不会")
          assert.ok(test.completedAt)
          await click("统计")
          for(const fmt of ["json","md","csv"]){
            await p.getByLabel("报告格式").selectOption(fmt)
            const result=p.waitForEvent("download")
            await click("导出诊断报告")
            const raw=fs.readFileSync(await (await result).path(),"utf8")
            if(fmt==="json"){
              const file=JSON.parse(raw)
              assert.equal(file.schema_version,"diagnosis-1")
              assert.equal(file.assessment_answers.length,2)
              assert.equal(file.review_events.length,0)
              assert.equal(file.memory_summary.due,0)
              assert.equal(file.memory_summary.period_pairs.predicted,null)
              assert.equal(Object.keys(file.memory_summary.retrievability_distribution).length,10)
              assert.equal(file.assessment_answers[0].user_answer,"不确定的释义")
            }else if(fmt==="md")assert(raw.includes("阶段测试")&&raw.includes("不确定的释义"))
            else assert.equal(Papa.parse(raw,{header:true}).data.filter(r=>r.type==="assessment").length,2)
          }
          assert(await p.evaluate(()=>document.querySelector("main").scrollWidth<=innerWidth))
          await click("查看分析")
          await p.getByText(/生成报告时的记忆风险/).click()
          await p.getByText(/当前 R 分布/).click()
          assert(await p.evaluate(()=>document.querySelector("main").scrollWidth<=innerWidth))
          console.log(width,"stage passed")
          await p.close()
          continue
        }
        if(process.env.BRIDGE_ONLY){
          await click("AI 学习收件箱 · 1 批待确认")
          p.once("dialog",d=>d.accept())
          await click("确认导入")
          await p.getByText(/新增 1 条/).waitFor()
          await p.waitForTimeout(1300)
          assert.equal(remote.payload.items[0].word,"聞く")
          assert.equal(remote.payload.reviews.length,0)
          assert.equal(remote.payload.materials.length,2)
          await click("统计")
          await p.getByLabel("报告起日").fill("2025-01-02")
          await p.getByLabel("报告截止").fill("2025-01-02")
          await p.getByText("外部 Podcast 听力 30 分钟").waitFor()
          console.log(width,"inbox passed")
          await p.close()
          continue
        }
        if(process.env.FOUNDATION_ONLY){
          await click("设置")
          await click("Language Learn Bridge · 授权管理")
          p.once("dialog",d=>d.accept())
          await click("生成一次性绑定码")
          assert.equal(await p.getByLabel("一次性绑定码").inputValue(),"mock-code")
          await click("撤销授权和绑定码")
          await p.getByText("当前没有有效授权或绑定码。").waitFor()
          assert.equal(await p.getByLabel("一次性绑定码").count(),0)
          await click("首页")
          const pack=JSON.parse(fs.readFileSync("src/features/mobile/foundation.json","utf8"))
          const actions=p.locator(".daily-actions button")
          await actions.first().waitFor()
          const [learn,review]=await actions.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()))
          assert.equal(learn.y,review.y)
          assert.equal(learn.height,review.height)
          assert.ok(learn.height>=72 && Math.abs(learn.width-review.width)<=1 && review.right<=width)
          await actions.getByText("学习",{exact:true}).click()
          await p.getByRole("heading",{name:"选择学习",exact:true}).waitFor()
          await click("首页")
          const n5=pack.filter(v=>v.groups.includes(0))
          await p.getByRole("button",{name:/句子训练/}).first().click()
          await p.waitForURL(url=>url.searchParams.get("foundation")==="7")
          await p.getByRole("button",{name:/句子拼接/}).click()
          await p.getByRole("button",{name:"开始学习",exact:true}).waitFor()
          await click("首页")
          if(width===390){
            await click("设置")
            for(const level of ["N5","N4"]){
              await p.getByRole("button",{name:new RegExp("缓存 "+level+" 音频")}).click()
              await p.getByText(level+" 单词与例句已缓存，可离线播放。").waitFor({timeout:60000})
            }
            await p.route("**/n54/**",r=>r.abort())
            await p.getByLabel("每日新词上限").fill("1")
            await p.getByLabel("每日新词汇卡上限").fill("2")
            await p.getByLabel("每日新句子上限").fill("10")
            await p.getByLabel("每日新句子卡上限").fill("1")
            await click("保存设置")
            await p.waitForTimeout(500)
            await click("首页")
          }
          await click("日语基础词单")
          await p.getByText("去重后 "+n5.length+" 词").waitFor()
          await click("使用共用词单")
          await p.getByRole("button",{name:"开始学习",exact:true}).waitFor()
          const panel=p.locator(".round-panel")
          const help=panel.getByRole("dialog")
          const info=panel.getByRole("button",{name:"学习方式说明"})
          const buttons=panel.locator(".grid button")
          assert.ok(await buttons.evaluateAll(bs=>bs.length>=2&&bs[0].offsetTop===bs[1].offsetTop&&bs.every(b=>b.scrollWidth<=b.clientWidth)))
          await info.click()
          await help.getByText(/不占新学额度/).first().waitFor()
          await p.mouse.click(3,3)
          await help.waitFor({state:"hidden"})
          await info.click()
          await help.getByText("知道了").click()
          await help.waitFor({state:"hidden"})
          assert.equal(await p.locator("select").first().inputValue(),"shared:0")
          assert.equal(remote?.payload?.items?.length??0,0)
          await p.getByLabel("本轮数量").fill("1")
          await click("开始学习")
          await p.getByText("请听日语",{exact:true}).waitFor()
          const checkAudio=()=>p.evaluate(()=>{
            Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{getVoices:()=>[],speak:u=>{window.sampleText=u.text},cancel:()=>{}}})
            Object.defineProperty(window,"SpeechSynthesisUtterance",{configurable:true,value:class {constructor(text){this.text=text}}})
          })
          await checkAudio()
          const corpus=JSON.parse(fs.readFileSync("src/features/mobile/foundation-examples.json","utf8"))
          const example=corpus.examples[n5[0].sourceId]
          const blocks=JSON.parse(fs.readFileSync("src/features/mobile/foundation-audio.json","utf8"))
          await p.evaluate(mock=>{
            // Linux WebKit 缺少系统媒体解码器，捕获交给播放器的实际 Blob。
            const player=mock?class {pause(){} removeAttribute(){}}:Audio
            const play=player.prototype.play
            player.prototype.play=async function(){
              window.actualSpeed=this.playbackRate;window.lastMP3=fetch(this.src).then(r=>r.arrayBuffer()).then(async bytes=>{
                const digest=await crypto.subtle.digest("SHA-256",bytes)
                return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("")
              })
              if(!mock){
                this.muted=true
                await play.call(this)
                window.decodedDuration=this.duration
              }
            }
            window.Audio=player
          },!!process.env.MOBILE_WEBKIT)
          async function checkMP3(button,text){
            const b=blocks.find(b=>Object.hasOwn(b.clips,text))
            const file=fs.readFileSync("public/n54/"+b.hash+".bin")
            let offset=0
            for(const [key,size] of Object.entries(b.clips)){
              if(key===text)break
              offset+=size
            }
            await p.evaluate(()=>{window.lastMP3=null;window.decodedDuration=0})
            await click(button)
            if(!process.env.MOBILE_WEBKIT)await p.waitForFunction(()=>window.decodedDuration>0)
            assert.equal(await p.evaluate(()=>window.lastMP3),require("node:crypto").createHash("sha256").update(file.subarray(offset,offset+b.clips[text])).digest("hex"))
          }
          const speedSelect=p.locator('.studying select[aria-label="语速"]')
          for(const v of ["1.5","2","3"])await speedSelect.selectOption(v)
          await checkMP3("朗读 / 重播",n5[0].reading)
          assert.equal(await p.evaluate(()=>window.actualSpeed),3)
          await checkMP3("朗读句子",example.ja)
          assert.equal(await p.getByText(example.ja,{exact:true}).count(),0)
          assert.equal(await p.locator(".example-kana").count(),0)
          assert.ok(await p.locator(".with-example").evaluate(el=>el.scrollWidth<=el.clientWidth+1))
          await click("显示答案")
          await p.locator(".grades button").first().waitFor()
          // 同一张卡切换语速，阻塞上传并比较同步前、中、后的实际位置。
          const positions=()=>p.locator('.studying select[aria-label="语速"], .studying .grades button').evaluateAll(
            nodes=>nodes.map(n=>n.getBoundingClientRect().top))
          const slot=p.locator(".studying .sync-slot")
          await p.waitForFunction(()=>document.querySelector(".studying .sync-slot")?.textContent==="")
          const baseline=await positions()
          assert.equal(baseline.length,5)
          let releaseSync
          syncGate=new Promise(resolve=>{releaseSync=resolve})
          try {
            await p.getByLabel("语速",{exact:true}).selectOption("0.8")
            await slot.filter({hasText:/次本机更改待同步/}).waitFor()
            assert.deepEqual(await positions(),baseline)
          } finally { releaseSync(); syncGate=undefined }
          await p.waitForFunction(()=>document.querySelector(".studying .sync-slot")?.textContent==="")
          assert.deepEqual(await positions(),baseline)
          assert.ok(await p.locator(".grades button").evaluateAll(btns=>btns.length===4 && btns.every(b=>b.getBoundingClientRect().top===btns[0].getBoundingClientRect().top && b.getBoundingClientRect().bottom<=innerHeight)))
          assert.equal(await p.locator(".example-kana").innerText(),example.kana)
          for(const target of [p.locator('.studying h2[lang="ja"]').first(),p.locator('.studying p[lang="ja"]').filter({hasText:example.ja}).first(),p.locator(".example-kana")]){
            await target.scrollIntoViewIfNeeded()
            const style=await target.evaluate(el=>[getComputedStyle(el).userSelect,getComputedStyle(el).getPropertyValue("-webkit-touch-callout")])
            assert.equal(style[0],"text")
            assert.notEqual(style[1],"none")
            const rect=await target.evaluate(el=>{
              const range=document.createRange()
              range.selectNodeContents(el.firstChild)
              const r=range.getClientRects()[0]
              return [r.left+6,r.top+r.height/2]
            })
            await p.mouse.dblclick(...rect)
            assert.ok(await p.evaluate(()=>window.getSelection().toString().trim()),"select "+target)
            await p.evaluate(()=>window.getSelection().removeAllRanges())
          }
          await checkMP3("朗读例句 1",example.ja)
          await click("记得")
          await p.getByText(/已评 1 次/).waitFor()
          await p.waitForTimeout(500)
          const old=remote.payload
          assert.equal(old.items.length,1)
          assert.equal(old.reviews.length,1)
          assert.ok(old.reviews[0].observation.revealedAt)
          assert.equal(old.reviews[0].observation.firstInputAt,null)
          await click("继续学习")
          if(width===390){
            await p.getByText("今日新学额度已用完").waitFor()
            await p.getByRole("button",{name:/推荐背词/}).click()
            await p.getByRole("heading",{name:n5[0].reading,exact:true}).waitFor()
          }else await p.getByText("请听日语",{exact:true}).waitFor()
          await click("显示答案")
          await click("简单")
          await p.getByText(/已评 1 次/).waitFor()
          await p.waitForTimeout(500)
          const second=remote.payload
          assert.equal(second.items.length,width===390?1:2)
          if(width===390)assert.deepEqual(second.quotas,{words:1,wordCards:2,sentences:10,sentenceCards:1})
          assert.equal(second.reviews.length,2)
          assert.equal(second.reviews[0].wordId===second.reviews[1].wordId,width===390)
          assert.equal(second.reviews[1].mode,width===390?"kana":"listening")
          if(width!==390)assert.equal(second.items[1].sourceId,n5[1].sourceId)
          await click("词库")
          await click("日语基础词单")
          await click("选择主线")
          for(const label of ["高频纯假名","副词与拟声拟态","日本 IT 工作"])await click(label)
          await p.getByText("去重后 "+pack.length+" 词").waitFor()
          await click("使用共用词单")
          await p.waitForTimeout(800)
          assert.equal(remote.payload.items.length,second.items.length)
          assert.deepEqual(remote.payload.reviews,second.reviews)
          await p.reload()
          if(width===390) await p.getByText("今日新学额度已用完").waitFor()
          else await p.getByRole("button",{name:"开始学习",exact:true}).waitFor()
          assert.equal(await p.locator("select").first().inputValue(),"shared:0,1,2,3,4,5,6")
          const bookSelect=p.locator("select").first()
          await bookSelect.selectOption("shared:1")
          await p.waitForURL(/foundation=1(?:&|$)/)
          await bookSelect.selectOption("")
          await p.waitForURL(url=>!url.searchParams.has("foundation"))
          assert.deepEqual(remote.payload,second)
          await click("首页")
          await p.getByRole("button",{name:/基础常用句/}).first().click()
          await checkAudio()
          await p.getByText(/浏览与试听/).click()
          await p.getByRole("button",{name:"试听原句"}).first().click()
          await p.locator(".study-modes button").filter({hasText:"中译日"}).click()
          const first=corpus.sentences[0]
          assert.equal(await p.evaluate(()=>window.sampleText),first.word)
          await p.getByText(/浏览与试听/).click()
          await p.getByLabel("本轮数量").fill("1")
          await click("开始学习")
          await p.getByText(first.meaning,{exact:true}).waitFor()
          await click("显示答案")
          await click("朗读 / 重播")
          assert.equal(await p.evaluate(()=>window.sampleText),first.word)
          await click("记得")
          await p.getByText(/已评 1 次/).waitFor()
          await p.waitForTimeout(600)
          assert.equal(remote.payload.items.at(-1).kind,"sentence")
          assert.equal(remote.payload.reviews.at(-1).mode,"compose")
          assert.deepEqual(remote.payload.reviews.slice(0,2),second.reviews)
          if(width===390){
            await click("继续学习")
            await p.getByText("今日新学额度已用完").waitFor()
            await p.getByRole("button",{name:/句子拼接/}).click()
            await click("开始学习")
            await p.locator(".pool button").first().waitFor()
            await click("跳过 · 不评分")
            await click("返回首页")
            await click("统计")
            for(const t of ["每日新词 1 / 1","每日新词汇卡 2 / 2","每日新句子 1 / 10","每日新句子卡 1 / 1"])
              await p.getByText(t,{exact:true}).waitFor()
          }
          const previous=structuredClone(remote.payload.reviews)
          await p.clock.setFixedTime(new Date(Date.now()+100*86400000))
          await p.goto(origin+"/study?view=13")
          const memory=p.locator("section.memory")
          await memory.getByText("风险与恢复设置").click()
          await memory.getByLabel(/每批上限/).fill("1")
          await memory.getByLabel(/全库有逾期/).selectOption("pause")
          await memory.getByText("保存恢复设置").click()
          await memory.getByText("已保存",{exact:true}).waitFor()
          await memory.getByText(/查看风险明细/).click()
          await memory.getByLabel(/距离上次学习/).selectOption("90")
          await memory.getByText(/共 3 张/).waitFor()
          assert.ok(await memory.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
          await memory.getByText(/分批恢复 · 1 张/).click()
          await p.getByText("显示答案",{exact:true}).first().waitFor()
          await p.waitForTimeout(600)
          assert.deepEqual(remote.payload.reviews,previous)
          assert.equal(remote.payload.memory.batch,1)
          assert.equal(remote.payload.session.queue.length,1)
          await click("显示答案")
          await click("记得")
          await p.getByText(/已评 1 次/).waitFor()
          await p.waitForTimeout(650)
          assert.deepEqual(remote.payload.reviews.slice(0,3),previous)
          assert.equal(remote.payload.reviews.length,4)
          assert.ok(remote.payload.reviews[3].before)
          await click("返回首页")
          await p.getByRole("button",{name:/基础常用句/}).first().click()
          await p.getByRole("button",{name:/日译中/}).click()
          await p.getByLabel("本轮数量").fill("1")
          await click("自由练习")
          await click("显示答案")
          await click("记得")
          await p.getByText(/已评 1 次/).waitFor()
          await p.waitForTimeout(650)
          assert.equal(remote.payload.reviews.at(-1).retraining,true)
          assert.equal(remote.payload.reviews.at(-1).mode,"translate")
          await click("词库")
          await click("日语基础词单")
          await click("使用共用词单")
          await p.locator(".multi-switch input").check()
          await p.locator(".study-modes button").filter({hasText:"假名辨义"}).click()
          await p.reload()
          await p.getByText("听辨 → 假名辨义",{exact:true}).waitFor()
          assert.ok(await p.locator(".study-modes button").evaluateAll(bs=>bs.length>=3&&bs[0].offsetTop===bs[2].offsetTop&&bs.every(b=>b.scrollWidth<=b.clientWidth)))
          await p.getByLabel("本轮数量").fill("1")
          await click("自由练习")
          await p.getByText("请听日语",{exact:true}).waitFor()
          await checkAudio()
          await click("显示答案")
          await p.getByText("修正发音",{exact:true}).click()
          const fix=p.locator("form").filter({hasText:"原文"}).first()
          await fix.locator("input").fill("わ")
          await fix.getByText("保存发音").click()
          await click("朗读 / 重播")
          assert.equal(await p.evaluate(()=>window.sampleText),"わ")
          await fix.getByText("恢复默认").click()
          await click("记得")
          await p.getByText(/假名辨义 · 剩余/).waitFor()
          await click("显示答案")
          await click("记得")
          await p.getByText(/已评 2 次/).waitFor()
          await p.waitForTimeout(700)
          const pair=remote.payload.reviews.slice(-2)
          assert.equal(pair[0].wordId,pair[1].wordId)
          assert.deepEqual(pair.map(r=>r.mode),["listening","kana"])
          await click("统计")
          const periodSelect=p.getByRole("combobox",{name:"学习报告"})
          const startDate=p.getByLabel("报告起日"), endDate=p.getByLabel("报告截止")
          await periodSelect.selectOption("lastWeek")
          assert.equal(Date.parse(await endDate.inputValue())-Date.parse(await startDate.inputValue()),6*86400000)
          await periodSelect.selectOption("yesterday")
          assert.equal(await startDate.inputValue(),await endDate.inputValue())
          await startDate.fill("2024-01-01")
          assert.equal(await periodSelect.inputValue(),"custom")
          console.log(width,"foundation passed",pack.length)
          await p.close()
          continue
        }
        if (!process.env.PODCAST_ONLY) {
        if(!process.env.COURSE_ONLY){
        await click("词库");
        await click("查辞书");
        await p.locator("form input").fill("きょか");
        await click("查询");
        await p.getByText(/許可.*查看义项/).click();
        await p.locator(".row").first().click();
        if (process.env.MOBILE_AUDIO_SOURCE)
          await p
            .locator("textarea")
            .nth(3)
            .fill("駅で友達に会います。 · 在车站见朋友。");
        else await p.locator("textarea").nth(3).fill("許可を得る。 · 获得许可\n許可を求める。 · 请求许可");
        assert(
          (await p.locator("textarea").nth(2).inputValue()).includes("批准"),
        );
        await click("保存并加入词书");
        await click("查辞书");
        await p.locator("form input").fill("許可");
        await click("查询");
        await p.getByText(/許可.*查看义项/).click();
        await p.locator(".row").first().click();
        await click("保存并加入词书");
        assert((await p.locator("main").innerText()).includes("词条已存在"));
        await click("学习");
        await click("开始学习");
        if(!process.env.MOBILE_AUDIO_SOURCE){
          await click("显示答案")
          await p.getByLabel("常用例句").selectOption("許可を求める。")
          await p.getByText("朗读例句 2",{exact:true}).waitFor()
          await click("暂停")
          await click("设置")
          if(!process.env.MOBILE_WEBKIT){
            await click("检查离线准备")
            await p.getByText(/可离线学习 · 本机已保存/).waitFor()
            if(width===320) assert.equal(await p.evaluate(()=>sessionStorage.shellInterrupted),"1")
          }
          await p.getByLabel("例句音源").selectOption("system")
          await p.waitForTimeout(250)
          await p.reload()
          await p.getByLabel("例句音源").waitFor()
          assert.equal(await p.getByLabel("例句音源").inputValue(),"system")
          await p.getByRole("button",{name:/继续上轮/}).click()
          await p.evaluate(()=>{
            Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{getVoices:()=>[],speak:u=>{window.sampleText=u.text},cancel:()=>{}}})
            Object.defineProperty(window,"SpeechSynthesisUtterance",{configurable:true,value:class {constructor(text){this.text=text}}})
          })
          await click("朗读例句 2")
          assert.equal(await p.evaluate(()=>window.sampleText),"許可を求める。")
        }
        if (!process.env.MOBILE_WEBKIT)
          await p.waitForFunction(() => !!navigator.serviceWorker.controller);
        offline = true;
        await p.context().setOffline(true);
        if (!process.env.MOBILE_WEBKIT) await p.reload();
        if(process.env.MOBILE_AUDIO_SOURCE) await click("显示答案");
        await click("简单");
        await click("撤销上次评分");
        await click("显示答案");
        await click("记得");
        await p.getByText(/次本机更改待同步/).waitFor()
        if(!process.env.MOBILE_WEBKIT){
          await p.reload()
          await p.getByText(/已评 1 次/).waitFor()
          await p.getByText(/次本机更改待同步/).waitFor()
          await click("设置")
          await click("检查离线准备")
          await p.getByText(/可离线学习 · 本机已保存/).waitFor()
        }
        offline = false;
        await p.context().setOffline(false);
        await p.waitForTimeout(500);
        assert.equal(remote.payload.reviews.length, 2);
        assert.equal(await p.getByText(/次本机更改待同步/).count(),0)
        await click("设置");
        const download = p.waitForEvent("download");
        await click("导出完整备份");
        const data = JSON.parse(fs.readFileSync(await (await download).path()));
        assert.equal(data.reviews.length, 2);
        assert.equal(data.undos.length, 1);
        assert(data.items[0].source.includes("Tomoshi"));
        await click("词库");
        await p.locator("input[type=file]").setInputFiles({
          name: "sentences.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(
            "kind,word,meaning\nsentence,もう帰ります。,我这就回去。",
          ),
        });
        await click("确认导入");
        await click("学习");
        await p.getByRole("button", { name: /中译日/ }).click();
        await click("开始学习");
        assert(
          !(await p.locator("main").innerText()).includes("もう帰ります。"),
        );
        await click("显示答案");
        assert(
          (await p.locator("main").innerText()).includes("もう帰ります。"),
        );
        await click("困难");
        await click("学习");
        await p.getByRole("button", { name: /听辨/ }).click();
        await click("开始学习");
        await p.evaluate(() =>
          Object.defineProperty(window, "speechSynthesis", {
            value: undefined,
          }),
        );
        await click("朗读 / 重播");
        const prompt = await p.locator("main").innerText();
        assert(!prompt.includes("許可") && prompt.includes("朗读不可用"));
        await click("跳过 · 不评分");
        assert((await p.locator("main").innerText()).includes("已评 0 次"));
        await click("首页");
        await click("与 ChatGPT 交换计划");
        const reportDownload = p.waitForEvent("download");
        await click("导出脱敏日报");
        const summary = JSON.parse(
          fs.readFileSync(await (await reportDownload).path()),
        );
        assert.equal(summary.events, 2);
        assert(!JSON.stringify(summary).includes("許可"));
        const proposal = {
          ...summary.planTemplate,
          date: summary.date,
          tasks: [{ mode: "reading", target: 1, slot: "commute" }],
        };
        const json = p.getByLabel("任务 JSON");
        await json.fill(JSON.stringify({ ...proposal, rating: 4 }));
        await click("预览任务");
        assert.equal(await p.getByText("确认保存任务").count(), 0);
        await json.fill(JSON.stringify(proposal));
        await click("预览任务");
        await click("确认保存任务");
        await p.reload();
        await click("通勤 · 读音 0 / 1 去学习");
        await click("预习新词");
        assert((await p.locator("main").innerText()).includes("きょか"));
        await click("开始独立回忆");
        const partial=p.getByPlaceholder("口头回忆或输入答案")
        await partial.fill("きょ")
        await p.waitForTimeout(450)
        await p.reload()
        await p.locator('input[placeholder="口头回忆或输入答案"]').waitFor()
        assert.equal(await partial.inputValue(),"きょ")
        assert(!JSON.stringify(remote.payload).includes('"response":"きょ"'))
        assert(!(await p.locator("main").innerText()).includes("きょか"));
        await click("显示答案");
        await click("忘记");
        await click("首页");
        await p.getByText(/读音 1 \/ 1 已完成/).waitFor();
        await click("统计");
        await p.getByLabel("筛选模式").selectOption("reading");
        await click("仅看忘记");
        await p.getByText(/清除筛选 · 1 条/).waitFor();
        await p.getByLabel("评分时所属词书").selectOption({index:1})
        await p.getByText(/评分时 ·/).first().waitFor()
        await p.getByLabel("评分时所属词书").selectOption("")
        if (!process.env.MOBILE_AUDIO_SOURCE) {
          const due = remote.payload.reviews.find((r) => r.mode === "reading")
            .after.due;
          await p.clock.setFixedTime(new Date(Date.parse(due) + 1000));
          await p.reload();
          await p.getByText("全部自评", { exact: true }).waitFor();
          await click("首页")
          await click("错题强化")
          await p.getByText(/重练忘记 · 读音/).waitFor()
          await click("首页")
          await click("我的词书")
          await p.getByText(/待复习 1 项/).first().waitFor()
          if(width===320){
            await p.locator("main button:enabled").filter({hasText:"复习到期"}).first().click()
          }else{
            await click("首页")
            await p.getByRole("button",{name:"今日复习 1 项到期",exact:true}).click()
          }
          await p.getByText(/读音 · 剩余/).waitFor()
          await click("显示答案");
          await click("记得");
          await p.getByText(/已评 1 次/).waitFor();
        }
        await click("学习");
        await p.getByRole("button", { name: /句子拼接/ }).click();
        await p.getByLabel("拼接难度").selectOption("advanced");
        const countBeforePreview=remote.payload.reviews.length
        await click("预习新句")
        await p.getByText("朗读原句",{exact:true}).waitFor()
        assert((await p.locator("main").innerText()).includes("もう帰ります。"))
        await click("开始独立回忆")
        assert.equal(remote.payload.reviews.length,countBeforePreview)
        assert(!(await p.locator("main").innerText()).includes("もう帰ります。"))
        const pool = p.locator(".pool button");
        await pool.first().click();
        const firstPiece = await p.locator(".picked button").innerText();
        await click("暂停");
        await p.reload();
        await p.getByRole("button", { name: /继续上轮/ }).click();
        await p.locator(".picked button").waitFor();
        assert.equal(await p.locator(".picked button").innerText(), firstPiece);
        await click("撤销");
        await click("提示");
        while (await pool.count()) await pool.first().click();
        await click("提交拼接");
        await click("困难");
        await p.getByText(/已评 1 次/).waitFor();
        await click("无提示中译日 · 独立复测 1 句");
        assert(
          !(await p.locator("main").innerText()).includes("もう帰ります。"),
        );
        assert.equal(await p.locator(".pool").count(), 0);
        await click("显示答案");
        await click("简单");
        await p.getByText(/已评 1 次/).waitFor();
        await p.waitForTimeout(300);
        assert.equal(
          remote.payload.reviews.find((r) => r.mode === "puzzle").assembly
            .difficulty,
          "advanced",
        );
        assert.equal(remote.payload.reviews.at(-1).mode, "compose");
        await click("学习");
        await p.getByRole("button", { name: /跟读/ }).click();
        await p.evaluate(()=>{
          Object.defineProperty(window,"SpeechRecognition",{configurable:true,value:class {
            start(){window.testSpeech=this;this.onstart()}
            abort(){this.aborted=true}
            stop(){this.onend()}
          }})
        })
        await click("开始学习");
        const priorRatings=remote.payload.reviews.length
        const transcript=p.getByPlaceholder("识别结果，可修正或用键盘听写")
        const assertVoiceTheme=async(label)=>{
          assert(await label.evaluate(el=>getComputedStyle(el).color===getComputedStyle(el.closest("main")).color))
        }
        await assertVoiceTheme(p.locator(".shadow-reader label"))
        await p.locator(".shadow").scrollIntoViewIfNeeded()
        await p.screenshot({path:"../.cache/shadow-start"+width+".png"})
        await click("只识别我的声音")
        assert.equal(await p.evaluate(()=>window.testSpeech.lang),"ja-JP")
        await p.evaluate(()=>window.testSpeech.onerror({error:"not-allowed"}))
        await p.getByText(/语音识别权限被拒绝/).waitFor()
        await click("只识别我的声音")
        await click("取消识别")
        await p.evaluate(()=>{const r=window.testSpeech;r.onresult({results:[{0:{transcript:"错误"},isFinal:true}]});r.onend()})
        assert.equal(await transcript.inputValue(),"")
        await p.getByLabel("同时播放示范").check()
        await click("边听边跟读")
        await p.evaluate(()=>window.testSpeech.onresult({results:[{0:{transcript:"もう"},isFinal:true},{0:{transcript:"帰ます。"},isFinal:true}]}))
        await click("结束识别")
        assert.equal(await transcript.inputValue(),"もう帰ます。")
        await transcript.fill("もう帰ります。")
        await click("显示答案")
        await p.getByText(/可能漏读「り」/).waitFor()
        await p.getByText("内容匹配 83 / 100").waitFor()
        await p.locator(".result .missing").waitFor()
        await p.locator(".result").screenshot({path:"../.cache/shadow"+width+".png"})
        await p.screenshot({path:"../.cache/shadow-result"+width+".png"})
        await click("再跟读一次")
        await transcript.fill("もう帰ります。")
        await click("显示答案")
        await p.getByText("输入内容与原句一致").waitFor()
        await click("再跟读一次")
        assert.equal(remote.payload.reviews.length,priorRatings)
        await p.evaluate(() =>
          Object.defineProperty(navigator, "mediaDevices", {
            value: undefined,
            configurable: true,
          }),
        );
        await click("开始录音");
        await p.getByText(/无法使用麦克风/).waitFor();
        // Chromium 用浏览器虚拟麦克风及原生编码器；Windows WebKit 用替身验证降级。
        if(!process.env.MOBILE_WEBKIT){
          await p.evaluate(()=>{
            delete navigator.mediaDevices
            const devices=navigator.mediaDevices
            const acquire=devices.getUserMedia.bind(devices)
            devices.getUserMedia=async options=>{
              const stream=await acquire(options)
              window.testTrack=stream.getAudioTracks()[0]
              return stream
            }
          })
          await click("开始录音")
          await p.getByText("停止录音",{exact:true}).waitFor()
          await p.evaluate(()=>window.dispatchEvent(new Event("pagehide")))
          await p.waitForFunction(()=>window.testTrack.readyState==="ended")
          assert.equal(await p.locator(".voice audio").count(),0)
        }else await p.evaluate(()=>{
          Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}})
          Object.defineProperty(window,"OfflineAudioContext",{configurable:true,value:class {
            async decodeAudioData(){return {numberOfChannels:1,length:16000,sampleRate:16000,getChannelData:()=>new Float32Array(16000)}}
          }})
          Object.defineProperty(window,"MediaRecorder",{configurable:true,value:class {
            start(){this.state="recording"}
            stop(){
              this.state="inactive"
              this.ondataavailable({data:new Blob(["clip"],{type:"audio/wav"})})
              this.onstop()
            }
          }})
        })
        await click("开始录音")
        if(!process.env.MOBILE_WEBKIT) {
          await p.getByText("停止录音",{exact:true}).waitFor()
          await p.waitForTimeout(1250)
        }
        await click("停止录音")
        await p.locator(".voice audio").waitFor()
        if(!process.env.MOBILE_WEBKIT) await p.waitForFunction(()=>window.testTrack.readyState==="ended")
        await click("显示答案")
        await click("发音评分 · 逐词检查")
        await assertVoiceTheme(p.locator(".voice details label"))
        assert(await p.getByText("提交本次录音").isDisabled())
        assert.equal(assessments,0)
        await p.getByLabel(/同意本次将录音/).check()
        await click("提交本次录音")
        await p.getByText("发音 68 / 100").waitFor()
        assert((await p.locator(".words .weak").innerText()).includes("发音需练习"))
        assert.equal(assessments,1)
        await p.locator(".voice details").first().screenshot({path:"../.cache/score"+width+".png"})
        await click("保存到本机")
        await p.getByText("本机录音 · 1 段").waitFor()
        await click("再跟读一次")
        await transcript.fill("もう帰ります。")
        await click("显示答案")
        await p.waitForTimeout(400)
        await p.reload()
        await click("本机录音 · 1 段")
        await p.getByRole("button",{name:/· 回放/}).click()
        await p.getByText(/已载入录音/).waitFor()
        p.once("dialog",d=>d.accept())
        const recordingDownload=p.waitForEvent("download")
        await click("下载这段录音")
        const savedClip=await recordingDownload
        const savedBytes=fs.readFileSync(await savedClip.path())
        if(process.env.MOBILE_WEBKIT)assert.equal(savedBytes.toString(),"clip")
        else {
          assert(savedBytes.length>1000)
          await p.locator(".voice audio").evaluate(async a=>{a.muted=true;await a.play()})
          await p.waitForFunction(()=>document.querySelector(".voice audio").currentTime>0)
        }
        p.once("dialog",d=>d.accept())
        await click("删除录音")
        await p.getByText("本机录音 · 1 段").waitFor({state:"detached"})
        await click("补回个人录音")
        await p.getByLabel("选择本次跟读的音频").setInputFiles({name:savedClip.suggestedFilename(),mimeType:process.env.MOBILE_WEBKIT?"audio/wav":"audio/webm",buffer:savedBytes})
        await click("保存到本机")
        await p.getByText("本机录音 · 1 段").waitFor()
        assert.equal(assessments,1)
        await click("记得");
        await p.getByText(/已评 1 次/).waitFor()
        await p.waitForTimeout(350)
        const shadowLog=remote.payload.reviews.at(-1)
        assert.equal(shadowLog.mode,"shadow")
        assert.equal(shadowLog.shadowAttempts[0].contentScore,83)
        assert.equal(shadowLog.shadowAttempts[0].corrected,"もう帰ります。")
        assert.equal(shadowLog.shadowAttempts[2].pronunciation.score,68)
        assert.equal(shadowLog.shadowAttempts.at(-1).source,"input")
        await click("统计")
        const history=p.locator("details").filter({has:p.locator("summary").filter({hasText:"跟读对照"})}).first()
        await history.locator("summary").click()
        await history.getByText("内容匹配 83 / 100").first().waitFor()
        await history.getByText(/可能漏读「り」/).first().waitFor()
        await history.locator(".weak").filter({hasText:"发音需练习"}).waitFor()
        await history.getByText("发音 68 / 100").waitFor()
        await p.getByLabel("筛选模式").selectOption("shadow")
        const shareFile=p.waitForEvent("download")
        await click("导出脱敏统计")
        const shareText=fs.readFileSync(await (await shareFile).path(),"utf8")
        assert(!shareText.includes(shadowLog.wordId)&&!shareText.includes(shadowLog.eventId))
        assert.doesNotMatch(shareText,/もう|帰り|transcript|corrected|pronunciation|Mispronunciation|audio\/|userId/)
        const share=JSON.parse(shareText)
        assert.equal(share.schemaVersion,"study-filtered-1")
        assert.equal(share.events,1)
        assert.equal(share.byMode[0].shadowAttempts,shadowLog.shadowAttempts.length)
        const historyFile=p.waitForEvent("download")
        await click("导出筛选结果 · 1 条")
        const exportedHistory=JSON.parse(fs.readFileSync(await (await historyFile).path(),"utf8"))
        assert.deepEqual(exportedHistory.reviews,[shadowLog])
        assert.equal(exportedHistory.sessionStats[0].shadowAttempts,shadowLog.shadowAttempts.length)
        assert.equal(exportedHistory.sessionStats[0].events,1)
        if(width===320){
          // 独立浏览器只使用模拟接口，验证超过一页时仍能回看和导出最早的事件。
          const large=await browser.newPage({viewport:{width,height:824},isMobile:true,serviceWorkers:"block"})
          large.setDefaultTimeout(10000)
          try {
            const reviews=Array.from({length:51},(_,n)=>({...shadowLog,eventId:require("node:crypto").randomUUID(),response:"回看样本"+(100+n),reviewedAt:new Date(Date.parse(shadowLog.reviewedAt)+n*1000).toISOString()}))
            const fixture={...remote,payload:{...remote.payload,reviews,undos:[],session:null}}
            await large.route("**/api/**",r=>{
              const url=r.request().url()
              return r.fulfill({json:url.endsWith("/mobile")?fixture:url.endsWith("/csrf")?{headerName:"X-CSRF",token:"test"}:url.includes("/auth/me")?{id:owner,username:"test",roles:[]}:[]})
            })
            await large.goto(origin+"/study")
            await large.getByText(/已同步/).first().waitFor()
            await large.getByText("统计",{exact:true}).first().click()
            await large.getByText(/回看样本150/).waitFor()
            await large.getByText("下一页",{exact:true}).click()
            await large.getByText(/回看样本100/).waitFor()
            const file=large.waitForEvent("download")
            await large.getByText("导出筛选结果 · 51 条").click()
            const all=JSON.parse(fs.readFileSync(await (await file).path()))
            assert.equal(all.reviews.length,51)
            assert.equal(all.sessionStats[0].items,1)
            await large.getByLabel("筛选模式").selectOption("shadow")
            await large.getByText(/回看样本150/).waitFor()
          } catch(e){console.log((await large.locator("main").innerText()).slice(0,650));throw e} finally {await large.close()}
        }
        await p.getByLabel("筛选模式").selectOption("")
        assert.equal(assessments,1)
        await click("学习")
        if(process.env.SHADOW_ONLY){
          console.log(width,"shadow passed")
          await p.close()
          continue
        }
        if (process.env.MOBILE_AUDIO_SOURCE) {
          // 直接使用导出文件调用本地脚本，复用已有音频，禁止联网生成。
          const path = require("node:path");
          const dir = fs.mkdtempSync(
            path.join(require("node:os").tmpdir(), "study-audio-"),
          );
          await click("设置");
          const pending = p.waitForEvent("download");
          await click("导出全部朗读清单");
          const plan = await (await pending).path();
          const raw = fs.readFileSync(plan, "utf8");
          assert(!raw.includes("在车站") && !raw.includes("reviews"));
          const run = require("node:child_process").spawnSync(
            process.env.MOBILE_PYTHON || "python",
            [
              "../tools/mobile_audio.py",
              plan,
              "--reuse",
              process.env.MOBILE_AUDIO_SOURCE,
              "--output",
              dir,
            ],
            { encoding: "utf8" },
          );
          assert([0, 2].includes(run.status), run.stderr);
          const zip = path.join(
            dir,
            fs.readdirSync(dir).find((s) => s.endsWith(".zip")),
          );
          await p.locator('input[accept=".zip"]').setInputFiles(zip);
          await p.getByText(/已匹配 2 段/).waitFor();
          await click("仅导出缺少音频的文本");
          await p.getByText("已导出 1 段日语文本").waitFor();
          await p.reload();
          await p.getByText("本机已备齐 2 / 3 段").waitFor();
          await click("词库");
          await p.locator(".row").filter({ hasText: "許可" }).first().click();
          await p.evaluate(() => {
            window.played = [];
            const Original = window.Audio;
            window.Audio = function () {
              const player = new Original();
              player.addEventListener("ended", () =>
                window.played.push(player.duration),
              );
              return player;
            };
          });
          await p.context().setOffline(true);
          await click("朗读");
          await p.waitForFunction(() => window.played.length === 1, null, {
            timeout: 6000,
          });
          await click("朗读例句 1");
          await p.waitForFunction(() => window.played.length === 2, null, {
            timeout: 8000,
          });
          const durations = await p.evaluate(() => window.played);
          assert(durations[0] > 0 && durations[1] > durations[0]);
          console.log("offline MP3 seconds", durations);
        }
        await click("首页");
        }
        await click("语法与动词");
        assert.equal(await p.locator(".course .row").count(),10)
        await p.getByRole("combobox",{name:/训练模式/}).selectOption("gap")
        await p.locator(".course .row").first().click()
        await p.getByText(/音楽を聞き＿＿歩きます/).waitFor()
        await click("显示答案")
        await click("记得")
        await p.getByText(/已评 1 次/).waitFor()
        await click("首页")
        await click("语法与动词")
        await p.getByRole("combobox",{name:/训练模式/}).selectOption("shadow")
        await p.locator(".course .row").first().click()
        await p.getByPlaceholder("识别结果，可修正或用键盘听写").waitFor()
        await click("显示答案")
        await p.getByText(/音楽を聞きながら歩きます/).first().waitFor()
        await click("记得")
        await p.getByText(/已评 1 次/).waitFor()
        await click("首页")
        await click("语法与动词")
        await click("数字")
        await p.locator(".course input[type=number]").first().fill("24")
        await click("查看完整表")
        if(process.env.COURSE_ONLY) await p.screenshot({path:"../.cache/numbers-"+width+".png"})
        await p.getByText("にじゅうよっか",{exact:true}).waitFor()
        await p.getByRole("combobox",{name:/训练模式/}).selectOption("listening")
        await click("24日 的读音")
        await p.getByText("请听日语",{exact:true}).waitFor()
        await click("显示答案")
        await click("记得")
        await p.getByText(/已评 1 次/).waitFor()
        await click("首页")
        await click("语法与动词")
        await click("动词");
        await p.getByLabel("动词分类").selectOption("五段特例")
        await p.getByLabel("指定活用").selectOption("て")
        assert.equal(await p.locator(".course .row").count(),1)
        await click("查看完整表");
        if(process.env.COURSE_ONLY) await p.screenshot({path:"../.cache/verbs-"+width+".png"})
        await p.getByText("行く · 五段特例 → て", { exact: true }).click();
        await click("显示答案");
        await p
          .getByText(/行って/)
          .first()
          .waitFor();
        await click("记得");
        await p.getByText(/已评 1 次/).waitFor();
        if(process.env.COURSE_ONLY){
          console.log(width,"courses passed")
          await p.close()
          continue
        }
        await click("设置");
        await click("AI 练习与预算");
        await p.getByText("local-mock").waitFor();
        await click("记录一次对话")
        await p.getByLabel("场景名称").fill("工作汇报")
        await p.getByLabel("中文提示").fill("稍后联系您")
        await p.getByLabel("想练习的日语表达").fill("後ほどご連絡します。")
        await click("保存个人复盘")
        await p.getByText("已保存个人复盘").waitFor()
        await p.reload()
        await p.getByText(/工作汇报 ·/).click()
        await p.getByText(/後ほどご連絡します。/).waitFor()
        await click("场景表达、对话与句子拆分")
        await p.getByLabel("任务类型").selectOption("dialogue")
        await p.getByLabel("场景、角色、目标和语体").fill("天气问答")
        for(const reply of ["","雨です。"]){
          await p.getByLabel("我的回答",{exact:true}).fill(reply)
          await p.getByLabel(/同意发送本轮文本/).check()
          await click("发送本轮")
        }
        await p.getByLabel("我的回答",{exact:true}).fill("晴れです。")
        await click("结束并预览总评")
        assert(await p.getByText("提交对话总评",{exact:true}).isDisabled())
        await p.getByLabel(/同意发送本轮文本/).check()
        await click("提交对话总评")
        await p.getByText("逐轮反馈 · 礼貌表达").waitFor()
        await click("保存场景到本机")
        await p.locator("summary").filter({hasText:"天气问答"}).waitFor()
        await click("清空本轮建议")
        await p.getByLabel("任务类型").selectOption("split")
        await p.getByLabel("日语原句",{exact:true}).fill("雨です。")
        await p.getByLabel(/同意发送本轮文本/).check()
        await click("发送本轮")
        await p.getByText(/名词 · basic/).waitFor()
        assert.equal(await p.getByLabel("词块",{exact:true}).inputValue(),"雨｜です。")
        await click("清空本轮建议")
        await p.getByLabel("任务类型").selectOption("scene")
        await p.getByLabel("场景、角色、目标和语体").fill("说明天气")
        await p.getByLabel(/同意发送本轮文本/).check()
        await click("发送本轮")
        await p.getByText("AI 建议 3",{exact:true}).waitFor()
        await click("保存场景到本机")
        await p.getByText(/已保存在本机，可从复盘/).waitFor()
        await p.locator("summary").filter({hasText:"说明天气"}).click()
        await p.getByRole("button",{name:"编辑为新版本",exact:true}).click()
        await p.getByLabel("用法说明").first().fill("场景修订")
        await click("另存新版本")
        await p.getByText(/新版本已保存/).waitFor()
        assert.equal(await p.locator("summary").filter({hasText:"说明天气"}).count(),2)
        const openedWeather=p.locator("details[open]").filter({has:p.locator("summary").filter({hasText:"说明天气"})})
        await openedWeather.getByRole("button",{name:"收藏记录",exact:true}).click()
        await p.getByRole("button",{name:"取消收藏",exact:true}).waitFor()
        await click("只看收藏")
        await p.getByText("取消收藏",{exact:true}).waitFor()
        await click("归档记录")
        await p.getByText("没有匹配的记录").waitFor()
        await click("查看归档")
        assert.equal(await p.locator("summary").filter({hasText:"说明天气"}).count(),1)
        await click("预览加入私人句库")
        await p.getByText("确认导入",{exact:true}).waitFor()
        await click("取消")
        await click("设置")
        await click("AI 练习与预算")
        await click("用最近错题填写主题")
        assert((await p.getByLabel("练习主题").inputValue()).includes("薄弱项"))
        const submit = p.getByRole("button", { name: "生成 5 题" });
        assert(await submit.isDisabled());
        await p.getByRole("checkbox").check();
        await click("生成 5 题");
        assert(!(await p.locator("main").innerText()).includes("雨です"));
        await p.getByPlaceholder("独立输入日语答案").fill("雨です。");
        await p.getByRole("checkbox").check();
        await click("提交批改");
        await click("保存本次 AI 练习到本机")
        await p.locator("summary").filter({hasText:/薄弱项/}).waitFor()
        await click("确认加入私人词书并独立复习");
        await click("显示答案");
        await click("记得");
        await p.getByText(/已评 1 次/).waitFor();
        await click("词库");
        assert(!(await p.locator("main").innerText()).includes("教材"))
        await click("管理词书与导入")
        const sample=p.waitForEvent("download")
        await click("下载 AI 导入模板")
        const examples=JSON.parse(fs.readFileSync(await (await sample).path()))
        const custom={...examples.find(e=>e.deck==="动词活用"),deck:"AI 整理",word:"泳いで",reading:"およいで",meaning:"泳ぐ 的て形"}
        const before=remote.payload.reviews.length
        await p.locator("input[type=file]").setInputFiles({name:"practice.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify([custom,custom]))})
        await p.getByText(/已存在：泳いで/).waitFor()
        await click("确认导入")
        await click("复习管理")
        await p.getByText("选择学习 · 主动表达").waitFor()
        assert.equal(remote.payload.reviews.length,before)
        assert.equal(await p.getByText("选择学习 · 词义").count(),0)
        await click("选择学习 · 主动表达")
        await click("开始学习")
        assert(!(await p.locator("main").innerText()).includes("泳いで"))
        await click("显示答案")
        await p.getByText(/泳いで/).first().waitFor()
        assert.equal(await p.locator(".grades button").filter({hasText:/约 \d+ /}).count(),4)
        await click("忘记")
        await p.getByText("重练本轮忘记 × 1").waitFor()
        await click("词库")
        await click("复习管理")
        await p.getByText(/下次到期/).waitFor()
        assert.equal(await p.getByText("只复习到期 · 主动表达").count(),0)
        assert.equal(remote.payload.reviews.length,before+1)
        assert.equal(remote.payload.reviews.at(-1).mode,"recall")
        await click("重练忘记 · 主动表达 × 1")
        await click("显示答案")
        await click("记得")
        await click("词库")
        await click("复习管理")
        assert.equal(await p.getByText(/重练忘记 · 主动表达/).count(),0)
        assert.equal(remote.payload.reviews.length,before+2)
        assert.equal(remote.payload.reviews.at(-1).retraining,true)
        assert.deepEqual(remote.payload.reviews.at(-1).before,remote.payload.reviews.at(-2).after)
        // 让所有已学模式同时到期，检查跨题型切换、恢复与撤销。
        const latestDue = Math.max(...remote.payload.reviews.map(r=>Date.parse(r.after.due)))
        await p.clock.setFixedTime(new Date(latestDue+60000))
        await click("首页")
        await p.getByRole("button",{name:/今日复习 [1-9]/}).click()
        await p.getByText("暂停",{exact:true}).waitFor()
        await p.waitForTimeout(250)
        const mixed = remote.payload.session
        assert(new Set(mixed.queuedModes).size >= 3)
        const firstMode = mixed.mode
        const firstCount = mixed.queuedModes.filter(m=>m===firstMode).length
        for(let i=1;i<firstCount;i++) await click("跳过 · 不评分")
        await click("显示答案")
        await click("记得")
        const nextMode = mixed.queuedModes[firstCount]
        assert.notEqual(firstMode,nextMode)
        await click("暂停")
        await p.reload()
        await p.getByRole("button",{name:/继续上轮/}).click()
        await p.getByText("撤销上次",{exact:true}).waitFor()
        assert.equal(remote.payload.session.mode,nextMode)
        await click("撤销上次")
        await p.waitForTimeout(250)
        assert.equal(remote.payload.session.mode,firstMode)
        await click("跳过 · 不评分")
        await p.waitForTimeout(250)
        assert.equal(remote.payload.session.mode,nextMode)
        await click("结束本轮")
        await p.getByText(/已评 0 次/).waitFor()
        await click("统计")
        await p.getByText("近七天自评与到期预测").waitFor()
        await p.getByLabel("学习报告").selectOption("month")
        const monthly=p.waitForEvent("download")
        await click("导出脱敏月报")
        const monthlyData=JSON.parse(fs.readFileSync(await (await monthly).path()))
        assert.equal(monthlyData.period,"month")
        assert(!JSON.stringify(monthlyData).includes("許可"))
        assert.equal(await p.locator("main tbody tr").count(),7)
        await click("首页")
        await click("我的词书")
        const customBook=p.locator("section").filter({has:p.getByRole("heading",{name:"AI 整理",exact:true})})
        p.once("dialog",d=>d.accept())
        await customBook.getByText("重置本书进度").click()
        await p.waitForTimeout(250)
        await p.reload()
        await customBook.getByText(/已学 0 .*未学 1/).waitFor()
        await click("词库")
        await click("新增词句")
        await p.locator("main select").first().selectOption("sentence")
        await p.getByLabel("日语原文",{exact:true}).fill("今日は休みです。")
        await click("保存句子草稿")
        await p.getByText(/草稿 · 待补译文/).first().click()
        await p.getByText(/编辑补充译文后进入学习队列/).waitFor()
        assert.equal(await p.getByRole("button",{name:/· 专项$/}).count(),0)
        await click("编辑")
        await p.getByLabel("释义或翻译").fill("今天休息。")
        await click("保存并加入词书")
        await p.getByText("今天休息。",{exact:true}).waitFor()
        }
        await click("词库");
        await click("Podcast 节目库");
        await click("导入节目");
        await p.getByLabel("标题或 EP 编号").fill("EP1");
        await p.getByLabel("原文（可选）").fill("雨です。");
        // 一秒 PCM 测试信号，验证媒体实际进入播放状态。
        const wav = Buffer.alloc(16044);
        wav.write("RIFF");
        wav.writeUInt32LE(16036, 4);
        wav.write("WAVEfmt ", 8);
        wav.writeUInt32LE(16, 16);
        wav.writeUInt16LE(1, 20);
        wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(8000, 24);
        wav.writeUInt32LE(16000, 28);
        wav.writeUInt16LE(2, 32);
        wav.writeUInt16LE(16, 34);
        wav.write("data", 36);
        wav.writeUInt32LE(16000, 40);
        for (let i = 0; i < 8000; i++)
          wav.writeInt16LE(Math.round(600 * Math.sin(i * 0.25)), 44 + i * 2);
        await p
          .getByLabel("节目音频")
          .setInputFiles({
            name: "sample.wav",
            mimeType: "audio/wav",
            buffer: wav,
          });
        await click("保存到本机");
        await p.locator("audio").waitFor();
        // 通过导出和另一个独立浏览器上下文验证恢复，不复用原设备 IndexedDB。
        async function restoreOnFreshDevice(){
          await click("设置")
          const downloaded=p.waitForEvent("download")
          await click("导出完整备份")
          const bytes=fs.readFileSync(await (await downloaded).path())
          const bundle=JSON.parse(bytes)
          assert.equal(bundle.bundleVersion,"local-1")
          assert.equal(bundle.local.episodes[0].title,"EP1")
          assert(!bytes.includes("audio/wav"))
          if(!process.env.PODCAST_ONLY) {
            assert(bundle.local.archive.some(e=>e.kind==="scene"))
            assert(bundle.local.plans.length)
          }
          const other=await browser.newPage({viewport:{width,height:824},isMobile:true,serviceWorkers:"block"})
          other.setDefaultTimeout(10000)
          let restored={owner,revision:null,payload:null}
          try{
            await other.route("**/api/**",r=>{
              const url=r.request().url()
              if(url.endsWith("/mobile")&&r.request().method()==="POST"){
                restored=r.request().postDataJSON()
                return r.fulfill({json:restored.revision})
              }
              return r.fulfill({json:url.endsWith("/mobile")?restored:url.endsWith("/csrf")?{headerName:"X-CSRF",token:"test"}:url.includes("/auth/me")?{id:owner,username:"test",roles:[]}:[]})
            })
            await other.goto(origin+"/study")
            const tap=t=>other.getByText(t,{exact:true}).first().click()
            await tap("设置")
            const upload=other.getByLabel("恢复新版备份或导入增量报告")
            await upload.setInputFiles({name:"corrupt.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({...bundle,checksum:"broken"}))})
            await other.getByText(/备份校验失败/).waitFor()
            assert.equal(restored.revision,null)
            await upload.setInputFiles({name:"study.json",mimeType:"application/json",buffer:bytes})
            await other.getByText("已验证文件校验值及账号").waitFor()
            other.once("dialog",d=>d.accept())
            await tap("确认导入")
            await other.getByText(/今日已评/).waitFor()
            await other.getByText(/已同步/).first().waitFor()
            assert.deepEqual(restored.payload.reviews,bundle.reviews)
            assert(!restored.payload.local)
            await tap("词库")
            await tap("Podcast 节目库")
            await tap("EP1")
            await other.getByLabel("选择原节目音频").setInputFiles({name:"restored.wav",mimeType:"audio/wav",buffer:wav})
            await other.locator("audio").waitFor()
            await tap("设置")
            const second=other.waitForEvent("download")
            await tap("导出完整备份")
            assert.deepEqual(JSON.parse(fs.readFileSync(await (await second).path())).local,bundle.local)
            console.log(width,"backup restored, audio reattached")
          }finally{await other.close()}
        }
        assert(!(await p.locator("main").innerText()).includes("雨です。"));
        const decoded = await p.locator("audio").evaluate(async (el) => {
          el.muted = true;
          try {await el.play();return true} catch(e) {
            if(el.error?.code===4)return false
            throw e
          }
        });
        if(!decoded&&process.platform==='win32'&&process.env.MOBILE_WEBKIT){
          // 此平台的独立 WebKit 也不能播放 WAV/MP3。验证错误分支，不伪造播放事件。
          await p.getByText(/音频无法解码/).waitFor()
          await p.getByLabel("首听理解或疑问").fill("不应保存")
          await click("提交首听理解")
          await p.getByText("请先播放音频",{exact:true}).waitFor()
          await p.reload()
          await click("EP1")
          await p.getByText("听力记录 · 0",{exact:true}).waitFor()
          await restoreOnFreshDevice()
          console.log(width,"WebKit media unsupported; verified rejection and persistence only")
          await p.close()
          continue
        }
        assert(decoded)
        await p.waitForFunction(
          () => document.querySelector("audio")?.currentTime > 0,
        );
        await p.getByLabel("首听理解或疑问").fill("听力笔记");
        await click("提交首听理解");
        await click("查看完整原文");
        await p.getByText("雨です。", { exact: true }).waitFor();
        await p.reload();
        await click("精听统计 · 待复听 0 期")
        await p.getByText(/播放 1 期 · 首听笔记 1 期/).waitFor()
        await click("EP1");
        await p.getByText(/首听理解 · 听力笔记/).waitFor();
        await p.getByLabel("收藏日语句子").fill("雨です。");
        await click("补充释义并加入句库");
        await p.getByLabel("日语原文").waitFor();
        assert.equal(await p.getByLabel("日语原文").inputValue(), "雨です。");
        await restoreOnFreshDevice()
        console.log(width, "passed");
      } catch (e) {
        console.log(await p.locator("body").innerText());
        throw e;
      }
      await p.close();
    }
  } finally {
    await browser.close();
    server.httpServer.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
