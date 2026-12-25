package com.languagelean.accounts;

import com.languagelean.dictionary.*;
import com.languagelean.languages.LanguageAdminService;
import com.languagelean.systemdictionary.SystemDictionaryService;
import java.net.*;
import java.net.http.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

/** 通过真实 HTTP 验证权限与公开隔离，并覆盖版本冲突、恢复和封禁。 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:dictionary_bridge;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.flyway.enabled=false", "spring.sql.init.mode=always",
    "spring.sql.init.schema-locations=classpath:db/migration/V1__language_configuration.sql,classpath:db/migration/V2__user_accounts.sql,classpath:db/migration/V3__dictionary.sql,classpath:db/migration/V4__language_edit_version.sql,classpath:db/migration/V5__dictionary_import.sql,classpath:db/migration/V6__system_dictionary.sql,classpath:db/migration/V7__dictionary_source_release.sql,classpath:db/migration/V8__learning_items_and_wordbooks.sql,classpath:db/migration/V9__review_events.sql,classpath:audio/v10-h2.sql,classpath:db/migration/V11__personal_entry_overrides.sql,classpath:db/migration/V12__private_entries.sql,classpath:db/migration/V13__personal_pronunciations_and_examples.sql,classpath:db/migration/V14__dictionary_contributions.sql,classpath:dictionary/v15-h2.sql,classpath:db/migration/V16__native_language.sql,classpath:accounts/v17-h2.sql,classpath:db/migration/V18__account_closure.sql,classpath:db/migration/V19__audio_feedback.sql,classpath:db/migration/V20__password_transport_keys.sql,classpath:db/migration/V21__audio_generation_usage.sql,classpath:db/migration/V22__database_backups.sql,classpath:db/migration/V25__login_session.sql",
    "app.bootstrap-admin.username=editor", "app.bootstrap-admin.email=editor@example.com",
    "app.bootstrap-admin.password=Editor12!"
})
class DictionaryIntegrationTest {
    private static final String SERVICE = UUID.randomUUID().toString();
    @org.springframework.test.context.DynamicPropertySource
    static void bridgeConfig(org.springframework.test.context.DynamicPropertyRegistry registry) {
        registry.add("INTEGRATION_BEARER_TOKEN", () -> SERVICE);
    }
    @Value("${local.server.port}") int port;
    @Autowired ObjectMapper json;
    @Autowired UserAccountRepository accounts;
    @Autowired PasswordEncoder encoder;
    @Autowired DictionaryService dictionary;
    @Autowired LanguageAdminService languages;
    @Autowired SystemDictionaryService systemDictionaries;

    /** 真实迁移与预算流水，外部模型完全由测试替身代替。 */
    @Test
    @org.springframework.test.context.jdbc.Sql("/db/migration/V27__shared_generation.sql")
    void sharedSets(@Autowired org.springframework.jdbc.core.JdbcTemplate db,
                    @Autowired org.springframework.transaction.support.TransactionTemplate tx) throws Exception {
        String path="/api/v1/practice/sentence-sets";
        assertEquals(401,get(client(),path).statusCode());
        assertEquals("{\"enabled\":false}",get(login("editor","Editor12!"),path).body());
        var user=UserAccountPrincipal.from(accounts.saveAndFlush(UserAccountEntity.create("sets","sets@example.com",
            encoder.encode("Practice12!"),Set.of(Role.USER))));
        var calls=new java.util.concurrent.atomic.AtomicInteger();
        var provider=new PracticeProvider(){
            public boolean ready(){return true;}
            public tools.jackson.databind.JsonNode call(String model,String input,String action){
                assertEquals("向同事汇报工作进度",input);
                assertEquals("publicSet",action);
                int n=calls.incrementAndGet();
                if(n==3) throw new IllegalStateException();
                var lines=List.of("雨","雪","晴れ").stream().map(w->Map.of("word",w+"です。","reading","かな",
                    "meaning","天气","notes","礼貌","chunks",List.of(w,n==2?"错误":"です。"))).toList();
                return json.valueToTree(Map.of("status","completed","usage",Map.of("input_tokens",90,"output_tokens",10),
                    "output",List.of(Map.of("content",List.of(Map.of("type","output_text","text",json.writeValueAsString(Map.of("lines",lines))))))));
            }
        };
        var api=new SentenceSetController(db,tx,json,provider,java.time.Clock.fixed(java.time.Instant.parse("2026-01-01T16:00:00Z"),java.time.ZoneOffset.UTC));
        api.enabled=true; api.allowed=user.userId().toString(); api.dayCount=10; api.limit=10500;
        api.model="gpt-4.1-mini-2025-04-14";
        var task=new SentenceSetController.Request(UUID.randomUUID(),"work",true);
        assertEquals(400,assertThrows(ResponseStatusException.class,()->api.generate(user,
            new SentenceSetController.Request(UUID.randomUUID(),"private text",true))).getStatusCode().value());
        assertTrue(api.generate(user,task).get("lines").toString().contains("雨｜です。"));
        assertEquals(409,assertThrows(ResponseStatusException.class,()->api.generate(user,task)).getStatusCode().value());
        api.model="gpt-5-mini-2025-08-07";
        assertEquals(100L,api.info(user).get("used"));
        for(int code:List.of(502,502,429))
            assertEquals(code,assertThrows(ResponseStatusException.class,()->api.generate(user,
                new SentenceSetController.Request(UUID.randomUUID(),"work",true))).getStatusCode().value());
        assertEquals(10440L,api.info(user).get("used"));
        assertEquals(3,calls.get());
        api.model="gpt-5-2025-08-07";
        assertEquals(0L,api.info(user).get("used"));
    }

    @Test
    @org.springframework.test.context.jdbc.Sql("/db/migration/V24__practice_usage.sql")
    void practiceBudget(@Autowired org.springframework.jdbc.core.JdbcTemplate db,
                        @Autowired org.springframework.transaction.support.TransactionTemplate tx) throws Exception {
        assertEquals(401,get(client(),"/api/v1/practice").statusCode());
        assertEquals(401,get(client(),"/api/v1/pronunciation").statusCode());
        assertEquals("{\"enabled\":false}",get(login("editor","Editor12!"),"/api/v1/pronunciation").body());
        assertEquals("{\"enabled\":false}",get(login("editor","Editor12!"),"/api/v1/practice").body());
        var user = accounts.saveAndFlush(UserAccountEntity.create("practice", "practice@example.com",
            encoder.encode("Practice12!"), Set.of(Role.USER)));
        var principal=UserAccountPrincipal.from(user);
        var calls=new java.util.concurrent.atomic.AtomicInteger();
        var mock=new PracticeProvider(){
            public boolean ready(){return true;}
            public tools.jackson.databind.JsonNode call(String model,String text,String action){
                calls.incrementAndGet();
                var line=Map.of("word","雨です。","reading","あめです。","meaning","下雨了。","notes","礼貌");
                var data=switch(action) {
                    case "scene" -> Map.of("lines",List.of(line,line,line));
                    case "dialogue" -> Map.of("lines",List.of(line));
                    case "split" -> Map.of("parts",List.of(Map.of("text","雨","role","名词","difficulty","basic"),
                        Map.of("text","です。","role","礼貌形式","difficulty","standard")));
                    default -> Map.of("questions",List.of("甲","乙","丙","丁","戊"));
                };
                return json.valueToTree(Map.of("status","completed","usage",Map.of("input_tokens",80,"output_tokens",20),
                    "output", List.of(Map.of("content",List.of(Map.of("type","output_text","text",json.writeValueAsString(data)))))));
            }
        };
        var api=new PracticeController(mock,json,db,tx,accounts);
        var task=new PracticeController.Task(UUID.randomUUID(),"动词","",true);
        assertThrows(ResponseStatusException.class,()->api.practice(principal,task));
        api.enabled=true; api.allowed=user.getId().toString(); api.model="test-model";
        api.daily=api.monthly=api.inputPrice=api.outputPrice=java.math.BigDecimal.ONE;
        api.dayCount=api.monthCount=2;
        assertEquals(5,api.practice(principal,task).content().path("questions").size());
        assertEquals(409,assertThrows(ResponseStatusException.class,()->api.practice(principal,task)).getStatusCode().value());
        var bad=new PracticeController.Task(UUID.randomUUID(),"动词","答",true);
        assertEquals(502,assertThrows(ResponseStatusException.class,()->api.practice(principal,bad)).getStatusCode().value());
        var extra=new PracticeController.Task(UUID.randomUUID(),"动词","",true);
        assertEquals(429,assertThrows(ResponseStatusException.class,()->api.practice(principal,extra)).getStatusCode().value());
        assertEquals(2,calls.get());
        api.dayCount=api.monthCount=6;
        for (String action : List.of("scene","dialogue","split")) {
            var custom=new PracticeController.Task(UUID.randomUUID(),"雨です。","",true,action);
            var result=api.practice(principal,custom).content();
            assertTrue(result.has(action.equals("split")?"parts":"lines"));
            if ("split".equals(action)) {
                assertEquals(1,result.path("parts").path(1).path("start").asInt());
                assertEquals(4,result.path("parts").path(1).path("end").asInt());
            }
        }
        var invalid=new PracticeController.Task(UUID.randomUUID(),"違う。","",true,"split");
        assertEquals(502,assertThrows(ResponseStatusException.class,()->api.practice(principal,invalid)).getStatusCode().value());
    }

    /** 新版迁移在旧表之上执行，验证账号隔离、幂等、断线冲突和历史保护。 */
    @Test
    @org.springframework.test.context.jdbc.Sql("/db/migration/V23__mobile_study.sql")
    void mobileSync() throws Exception {
        var user = accounts.saveAndFlush(UserAccountEntity.create("mobile", "mobile@example.com",
            encoder.encode("Mobile12!"), Set.of(Role.USER)));
        var reader = login("mobile", "Mobile12!");
        var admin = login("editor", "Editor12!");
        String path = "/api/v1/learning/mobile";
        assertEquals(401, get(client(), path).statusCode());
        var data = new HashMap<String,Object>();
        data.put("schemaVersion", "mobile-1");
        data.put("items", List.of());
        data.put("decks", List.of("词书"));
        data.put("reviews", List.of(Map.of("eventId", UUID.randomUUID())));
        data.put("undos", List.of());
        UUID version = UUID.randomUUID();
        var request = new HashMap<String,Object>();
        request.put("owner", user.getId());
        request.put("revision", version);
        request.put("payload", data);
        assertEquals(403, post(admin, path, request).statusCode());
        assertEquals(200, post(reader, path, request).statusCode());
        assertEquals(200, post(reader, path, request).statusCode());
        assertTrue(get(reader, path).body().contains(version.toString()));
        assertFalse(get(admin, path).body().contains(version.toString()));
        checkBridge(reader, admin, user.getId());
        request.put("revision", UUID.randomUUID());
        assertEquals(409, post(reader, path, request).statusCode());
        request.put("base", version);
        assertEquals(200, post(reader, path, request).statusCode());
        request.put("base", request.put("revision", UUID.randomUUID()));
        var chapter = List.of(Map.of("eventId", UUID.randomUUID(), "type", "chapter"));
        data.put("materials", chapter);
        assertEquals(200, post(reader, path, request).statusCode());
        request.put("base", request.put("revision", UUID.randomUUID()));
        data.remove("materials");
        assertEquals(409, post(reader, path, request).statusCode());
        data.put("materials", List.of());
        assertEquals(409, post(reader, path, request).statusCode());
        data.put("materials", chapter);
        assertEquals(200, post(reader, path, request).statusCode());
        request.put("base", request.put("revision", UUID.randomUUID()));
        var word = UUID.randomUUID();
        var epoch = UUID.randomUUID();
        var resetItems = List.of(Map.of("id", word, "resetHistory", List.of(epoch)));
        data.put("items", resetItems);
        assertEquals(200, post(reader, path, request).statusCode());
        request.put("base", request.put("revision", UUID.randomUUID()));
        data.put("items", List.of(Map.of("id", word)));
        assertEquals(409, post(reader, path, request).statusCode());
        data.put("items", resetItems);
        var before = data.get("reviews");
        var event = UUID.randomUUID();
        data.put("reviews", List.of(((List<?>) before).getFirst(), Map.of("eventId", event, "wordId", word)));
        assertEquals(409, post(reader, path, request).statusCode());
        data.put("undos", List.of(Map.of("eventId", UUID.randomUUID(), "target", event, "resetId", epoch)));
        assertEquals(200, post(reader, path, request).statusCode());
        request.put("base", request.put("revision", UUID.randomUUID()));
        data.put("reviews", List.of());
        assertEquals(409, post(reader, path, request).statusCode());
    }

    /** 多语种内容在草稿、公开和历史恢复中保留，外部出处必须安全且有来源。 */
    @Test
    void retainsTranslationsAndValidatesTheirProvenance() {
        var actor = UUID.randomUUID();
        var translation = new DictionaryContent.Translation("猫", "手工录入", "", "https://example.test/source");
        var example = new DictionaryContent.Example(UUID.randomUUID(), "猫がいます。", "猫がいます。", "There is a cat.", "en",
            Map.of("zh-Hans", new DictionaryContent.Translation("有一只猫。", "手工录入", "", "")),
            new DictionaryContent.Attribution("原创例句", "CC0", "", "", ""));
        var sense = new DictionaryContent.Sense(UUID.randomUUID(), "名词", "cat", List.of(example), "en", Map.of("zh-Hans", translation));
        var content = new DictionaryContent(1, List.of(), List.of(sense), "测试内容", "CC0");
        var draft = dictionary.create(new DictionaryService.Create("ja", "Jpan", "译文验证词", content), actor);
        var published = dictionary.publish(draft.id(), new DictionaryService.Action(draft.version(), "译文验收"), actor);
        assertEquals(translation, dictionary.detail(draft.id()).content().senses().getFirst().translations().get("zh-Hans"));
        assertEquals(example, published.published().senses().getFirst().examples().getFirst());
        var restored = dictionary.restore(draft.id(), 1, new DictionaryService.Action(published.version(), ""), actor);
        assertEquals(content, restored.draft());
        var badTranslation = new DictionaryContent.Translation("猫", "手工录入", "", "javascript:alert(1)");
        assertThrows(ResponseStatusException.class, () -> dictionary.validatePersonalContent(new DictionaryContent(1, List.of(),
            List.of(new DictionaryContent.Sense(UUID.randomUUID(), "", "cat", List.of(), "en", Map.of("zh-Hans", badTranslation))), "", "")));
        assertThrows(ResponseStatusException.class, () -> dictionary.validatePersonalContent(new DictionaryContent(1, List.of(),
            List.of(new DictionaryContent.Sense(UUID.randomUUID(), "", "cat", List.of(), "en", Map.of("invalid language", translation))), "", "")));
    }

    /** 普通用户无法管理，草稿编辑与恢复不能提前影响用户看到的版本。 */
    @Test
    void completePublishingLifecycleAndAccessControl() throws Exception {
        accounts.saveAndFlush(UserAccountEntity.create("reader", "reader@example.com", encoder.encode("Reader12!"), Set.of(Role.USER)));
        var reader = login("reader", "Reader12!");
        var admin = login("editor", "Editor12!");
        assertEquals(401, get(client(), "/api/v1/admin/dictionary").statusCode());
        assertEquals(403, get(reader, "/api/v1/admin/dictionary").statusCode());
        assertEquals(403, post(reader, "/api/v1/admin/dictionary", Map.of()).statusCode());
        var created = post(admin, "/api/v1/admin/dictionary", new DictionaryService.Create("ja", "Jpan", "猫", content("猫")));
        assertEquals(200, created.statusCode(), created.body());
        var entry = json.readValue(created.body(), DictionaryService.AdminView.class);
        String adminPath = "/api/v1/admin/dictionary/" + entry.id();
        String publicPath = "/api/v1/dictionary/" + entry.id();
        assertEquals(404, get(reader, publicPath).statusCode());
        assertFalse(get(reader, "/api/v1/dictionary").body().contains("猫"));
        assertEquals(409, post(admin, "/api/v1/admin/dictionary",
                new DictionaryService.Create("ja", "Jpan", "猫", content("重复"))).statusCode());
        assertEquals(409, post(admin, adminPath + "/publish", new DictionaryService.Action(99L, "")).statusCode());

        entry = result(post(admin, adminPath + "/publish", new DictionaryService.Action(entry.version(), "首次确认")));
        assertEquals(1, entry.currentRevision());
        assertNull(entry.draft());
        assertEquals("猫", publicContent(reader, publicPath).senses().getFirst().gloss());

        entry = result(post(admin, adminPath + "/draft", new DictionaryService.Edit(entry.version(), content("家猫"))));
        assertEquals("猫", publicContent(reader, publicPath).senses().getFirst().gloss());
        assertEquals(409, post(admin, adminPath + "/draft", new DictionaryService.Edit(entry.version() - 1, content("过期内容"))).statusCode());
        entry = result(post(admin, adminPath + "/publish", new DictionaryService.Action(entry.version(), "补充释义")));
        assertEquals("家猫", publicContent(reader, publicPath).senses().getFirst().gloss());
        entry = result(post(admin, adminPath + "/history/1/restore", new DictionaryService.Action(entry.version(), "")));
        assertEquals("家猫", publicContent(reader, publicPath).senses().getFirst().gloss());
        entry = result(post(admin, adminPath + "/publish", new DictionaryService.Action(entry.version(), "恢复第一版")));
        assertEquals(3, entry.currentRevision());
        assertEquals("猫", publicContent(reader, publicPath).senses().getFirst().gloss());
        var history = json.readTree(get(admin, adminPath + "/history").body());
        assertEquals(3, history.get("total").asInt());
        assertEquals("家猫", history.get("items").get(1).get("content").get("senses").get(0).get("gloss").asText());
        assertEquals(403, get(reader, adminPath + "/history").statusCode());

        var ja = languages.list().stream().filter(l -> l.code().equals("ja")).findFirst().orElseThrow();
        var disabled = languages.save("ja", new LanguageAdminService.Edit("日语", "ja-JP", false, ja.version()));
        assertEquals(404, get(reader, publicPath).statusCode());
        languages.save("ja", new LanguageAdminService.Edit("日语", "ja-JP", true, disabled.version()));
        entry = result(post(admin, adminPath + "/ban", new DictionaryService.Action(entry.version(), "")));
        var banned = json.readTree(get(reader, publicPath).body());
        assertEquals("BANNED", banned.get("status").asText());
        assertTrue(banned.get("content").isNull());
        assertEquals(400, post(admin, adminPath + "/draft", new DictionaryService.Edit(entry.version(), content("不允许"))).statusCode());
    }

    /** 新语言、空释义发布限制与规范化身份去重均在服务端执行。 */
    @Test
    void validatesContentAndLanguageConfiguration() {
        assertThrows(ResponseStatusException.class,
                () -> languages.save("fr", new LanguageAdminService.Edit("法语", "bad locale", true, null)));
        var en = languages.save("en", new LanguageAdminService.Edit("英语", "en-US", true, null));
        assertTrue(en.enabled());
        assertThrows(ResponseStatusException.class,
                () -> languages.save("en", new LanguageAdminService.Edit("英语", "en-US", false, null)));
        var actor = UUID.randomUUID();
        var draft = dictionary.create(new DictionaryService.Create("en", "Latn", "ＡＢＣ",
                new DictionaryContent(1, List.of(), List.of(), "", "")), actor);
        assertThrows(ResponseStatusException.class,
                () -> dictionary.publish(draft.id(), new DictionaryService.Action(draft.version(), ""), actor));
        assertEquals(1, dictionary.list(true, "ABC", "en", 0).total());
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                () -> dictionary.create(new DictionaryService.Create("en", "Latn", "ABC", content("duplicate")), actor));
    }

    /** 系统字典选项可以维护和停用，稳定 value 与陈旧版本都由服务端保护。 */
    @Test
    void maintainsSystemDictionaryOptions() {
        var sources = systemDictionaries.detail("CONTENT_SOURCE");
        assertEquals("手工录入", sources.items().getFirst().value());
        sources = systemDictionaries.createItem("CONTENT_SOURCE",
                new SystemDictionaryService.ItemEdit("JMdict", "JMdict", "日英开源词典", 20, true, null));
        var item = sources.items().stream().filter(value -> value.value().equals("JMdict")).findFirst().orElseThrow();
        sources = systemDictionaries.updateItem("CONTENT_SOURCE", item.id(),
                new SystemDictionaryService.ItemEdit("JMdict", "JMdict 开源词典", "日英开源词典", 20, false, item.version()));
        var updated = sources.items().stream().filter(value -> value.id().equals(item.id())).findFirst().orElseThrow();
        assertEquals("JMdict 开源词典", updated.displayName());
        assertFalse(updated.enabled());
        assertThrows(ResponseStatusException.class, () -> systemDictionaries.updateItem("CONTENT_SOURCE", item.id(),
                new SystemDictionaryService.ItemEdit("changed", "错误修改", "", 20, true, updated.version())));
        assertThrows(ResponseStatusException.class, () -> systemDictionaries.createItem("CONTENT_SOURCE",
                new SystemDictionaryService.ItemEdit("JMdict", "重复", "", 30, true, null)));
    }

    /** 假名与写法共用包含匹配，Unicode空白及通配符均按普通输入处理，匹配多个读音只返回一个词条。 */
    @Test
    void searchesPublishedReadingsLikeWrittenWords() {
        var actor = UUID.randomUUID();
        var content = new DictionaryContent(1, List.of(
                new DictionaryContent.Reading(UUID.randomUUID(), "いじめる", "いじめる"),
                new DictionaryContent.Reading(UUID.randomUUID(), "いじめ", "いじめ")),
                content("欺负；虐待").senses(), "手工录入", "");
        var draft = dictionary.create(new DictionaryService.Create("ja", "Jpan", "虐める", content), actor);
        assertEquals(0, dictionary.list(false, "いじめ", "ja", 0).total());
        assertEquals(1, dictionary.list(true, "いじめ", "ja", 0).total());
        var published = dictionary.publish(draft.id(), new DictionaryService.Action(draft.version(), ""), actor);
        for (var query : List.of("いじめる", "じめ", "\u3000いじめる\u3000", "虐め"))
            assertEquals(1, dictionary.list(false, query, "ja", 0).total(), query);
        assertEquals(0, dictionary.list(false, "%", "ja", 0).total());
        assertEquals(0, dictionary.list(false, "_", "ja", 0).total());
        assertEquals(0, dictionary.list(false, "\\", "ja", 0).total());
        assertEquals(0, dictionary.list(false, "欺负", "ja", 0).total());
        assertEquals(0, dictionary.list(false, "いじめ", "en", 0).total());
        var updated = new DictionaryContent(1, List.of(new DictionaryContent.Reading(UUID.randomUUID(), "いじめなおす", "")), content.senses(), content.sourceName(), "");
        var saved = dictionary.save(published.id(), new DictionaryService.Edit(published.version(), updated), actor);
        assertEquals(0, dictionary.list(false, "なおす", "ja", 0).total());
        assertEquals(1, dictionary.list(true, "なおす", "ja", 0).total());
        var changed = dictionary.publish(saved.id(), new DictionaryService.Action(saved.version(), ""), actor);
        assertEquals(1, dictionary.list(false, "なおす", "ja", 0).total());
        var restored = dictionary.restore(changed.id(), 1, new DictionaryService.Action(changed.version(), ""), actor);
        assertEquals(1, dictionary.list(false, "なおす", "ja", 0).total());
        dictionary.publish(restored.id(), new DictionaryService.Action(restored.version(), ""), actor);
        assertEquals(0, dictionary.list(false, "なおす", "ja", 0).total());
        assertEquals(1, dictionary.list(false, "いじめる", "ja", 0).total());
        var halfWidth = dictionary.create(new DictionaryService.Create("ja", "Jpan", "珈琲試験", new DictionaryContent(1,
                List.of(new DictionaryContent.Reading(UUID.randomUUID(), "ｺｰﾋｰ", "")), content.senses(), "手工录入", "")), actor);
        dictionary.publish(halfWidth.id(), new DictionaryService.Action(halfWidth.version(), ""), actor);
        assertEquals(1, dictionary.list(false, "コーヒー", "ja", 0).total());
        assertEquals(1, dictionary.list(false, "ｺｰﾋｰ", "ja", 0).total());
    }

    /** 测试快照包含读音、词义和例句，验证历史可恢复完整结构。 */
    private DictionaryContent content(String gloss) {
        return new DictionaryContent(1,
                List.of(new DictionaryContent.Reading(UUID.randomUUID(), "ねこ", "ねこ")),
                List.of(new DictionaryContent.Sense(UUID.randomUUID(), "名词", gloss,
                        List.of(new DictionaryContent.Example(UUID.randomUUID(), "猫がいる。", "", "有一只猫。")))),
                "手工录入", "");
    }
    /** 校验管理员操作成功后读取新编辑版本。 */
    private DictionaryService.AdminView result(HttpResponse<String> response) {
        assertEquals(200, response.statusCode(), response.body());
        return json.readValue(response.body(), DictionaryService.AdminView.class);
    }
    /** 用户视图必须有成功状态，才能比较已公开内容。 */
    private DictionaryContent publicContent(HttpClient client, String path) throws Exception {
        var response = get(client, path);
        assertEquals(200, response.statusCode(), response.body());
        return json.readValue(response.body(), DictionaryService.PublicView.class).content();
    }
    /** 独立 Cookie 容器模拟不同用户浏览器会话。 */
    private HttpClient client() {
        return HttpClient.newBuilder().cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
    }
    /** 模拟带 CSRF 的真实表单登录。 */
    private void checkBridge(HttpClient reader, HttpClient admin, UUID owner) throws Exception {
        var actor = accounts.saveAndFlush(UserAccountEntity.create("bridge", "bridge@example.com",
                encoder.encode("Bridge12!"), Set.of(Role.USER)));
        var initial = login("bridge", "Bridge12!");
        assertEquals(403,manage(initial,actor.getId(),"code").statusCode());
        actor.changePassword(encoder.encode("Bridge34!"));
        accounts.saveAndFlush(actor);
        var session = login("bridge", "Bridge34!");
        String path = "/api/v1/learning/mobile";
        var events = List.of(Map.of("eventId",UUID.randomUUID(),"wordId","a","mode","kana",
                "rating",3,"durationMs",130,"reviewedAt","2025-01-01T15:00:00Z"),
                Map.of("eventId",UUID.randomUUID(),"wordId","b"));
        var payload = Map.of("schemaVersion","mobile-1","timezone","Asia/Tokyo","decks",List.of("A","B"),
                "items",List.of(Map.of("deck","A","id","a","also",List.of("A","B"),"notes","private-note")),
                "reviews",events,"undos",List.of(Map.of("eventId",UUID.randomUUID(),"target",events.get(1).get("eventId"))));
        assertEquals(200, post(session,path,Map.of("owner",actor.getId(),"revision",UUID.randomUUID(),"payload",payload)).statusCode());
        String before = get(session,path).body();
        assertEquals(403, manage(admin,owner,"code").statusCode());
        assertEquals(403, manage(reader,actor.getId(),"code").statusCode());
        var issued = manage(session,actor.getId(),"code");
        assertEquals(200, issued.statusCode());
        String code = json.readTree(issued.body()).path("code").asString();
        var bind = HttpRequest.newBuilder(uri("/api/integration/v1/bind"))
                .header("Authorization","Bearer "+SERVICE).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of("code",code)))).build();
        var http = client();
        var result = http.send(bind,HttpResponse.BodyHandlers.ofString());
        assertEquals(200,result.statusCode());
        assertEquals(403,http.send(bind,HttpResponse.BodyHandlers.discarding()).statusCode());
        String grant = json.readTree(result.body()).path("accessToken").asString();
        var books = HttpRequest.newBuilder(uri("/api/integration/v1/books"));
        assertEquals(401,get(session,"/api/integration/v1/books").statusCode());
        books.header("Authorization","Bearer "+SERVICE);
        assertEquals(403,http.send(books.build(),HttpResponse.BodyHandlers.discarding()).statusCode());
        books.header("X-Learning-Grant",grant);
        var response = http.send(books.build(),HttpResponse.BodyHandlers.ofString());
        assertEquals(200,response.statusCode());
        assertFalse(response.body().contains("private-note"));
        var rows = json.readTree(response.body()).path("books");
        assertEquals(2,rows.size());
        assertEquals(1,rows.get(0).path("total").asInt());
        assertEquals(1,rows.get(1).path("studied").asInt());
        var stats = books.copy().uri(uri("/api/integration/v1/stats?from=2025-01-02&to=2025-01-02"));
        var summary = json.readTree(http.send(stats.build(),HttpResponse.BodyHandlers.ofString()).body());
        assertEquals(1,summary.path("events").asInt());
        assertEquals(130,summary.path("responseMs").asInt());
        var proposal = Map.of("requestId",UUID.randomUUID(),"date","2025-01-02","source","Podcast",
                "book","通勤","podcastMinutes",30,"items",List.of(Map.of("kind","word","word","聞く","reading","きく","meaning","听")));
        var inbox = HttpRequest.newBuilder(uri("/api/integration/v1/inbox")).header("Authorization","Bearer "+SERVICE)
                .header("Content-Type","application/json").header("X-Learning-Grant",grant)
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(proposal)));
        assertEquals(403,http.send(inbox.build(),HttpResponse.BodyHandlers.discarding()).statusCode());
        assertEquals(200,manage(session,actor.getId(),"revoke").statusCode());
        assertEquals(403,http.send(books.build(),HttpResponse.BodyHandlers.discarding()).statusCode());
        assertEquals(before,get(session,path).body());
        var nextCode = json.readTree(manage(session,actor.getId(),"code?inbox=true").body()).path("code").asString();
        var next = HttpRequest.newBuilder(bind,(k,v)->true).POST(HttpRequest.BodyPublishers.ofString(
                json.writeValueAsString(Map.of("code",nextCode)))).build();
        var token = json.readTree(http.send(next,HttpResponse.BodyHandlers.ofString()).body()).path("accessToken").asString();
        inbox.setHeader("X-Learning-Grant",token);
        for(boolean replay : new boolean[]{false,true}) {
            var res = http.send(inbox.build(),HttpResponse.BodyHandlers.ofString());
            assertEquals(200,res.statusCode());
            assertEquals(replay,json.readTree(res.body()).path("replayed").asBoolean());
        }
        var conflict = inbox.copy().POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(proposal).replace("通勤","其他")));
        assertEquals(409,http.send(conflict.build(),HttpResponse.BodyHandlers.discarding()).statusCode());
        var snapshot = json.readTree(get(session,path).body());
        var after = snapshot.path("payload");
        assertEquals(1,after.path("materials").size());
        stats.setHeader("X-Learning-Grant",token);
        assertEquals(0,json.readTree(http.send(stats.build(),HttpResponse.BodyHandlers.ofString()).body())
                .path("externalPodcastMinutes").asInt());
        for(String field : List.of("reviews","undos","items","decks"))
            assertEquals(json.readTree(before).path("payload").path(field),after.path(field));
        ((tools.jackson.databind.node.ArrayNode)after.path("materials")).addObject()
                .put("eventId",UUID.randomUUID().toString()).put("type","bridge-decision-1")
                .put("target",proposal.get("requestId").toString()).put("accepted",true);
        assertEquals(200,post(session,path,Map.of("owner",actor.getId(),"base",snapshot.path("revision").asString(),
                "revision",UUID.randomUUID(),"payload",after)).statusCode());
        assertEquals(30,json.readTree(http.send(stats.build(),HttpResponse.BodyHandlers.ofString()).body())
                .path("externalPodcastMinutes").asInt());
    }

    private HttpResponse<String> manage(HttpClient c, UUID id, String action) throws Exception {
        var csrf = json.readTree(get(c,"/api/v1/auth/csrf").body()).path("token").asString();
        return c.send(HttpRequest.newBuilder(uri("/api/v1/bridge/"+action))
                .header("X-XSRF-TOKEN",csrf).header("X-Learning-Account",id.toString())
                .POST(HttpRequest.BodyPublishers.noBody()).build(),HttpResponse.BodyHandlers.ofString());
    }

    private HttpClient login(String name, String password) throws Exception {
        var client = client();
        var token = json.readTree(get(client, "/api/v1/auth/csrf").body()).get("token").asText();
        var request = HttpRequest.newBuilder(uri("/api/v1/auth/login"))
                .header("X-XSRF-TOKEN", token).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(PasswordTransportClient.seal(client, uri("/api/v1/auth/login"), json.writeValueAsString(java.util.Map.of("identifier", name, "password", password))))).build();
        assertEquals(200, client.send(request, HttpResponse.BodyHandlers.ofString()).statusCode());
        return client;
    }
    /** 每次写请求使用当前会话的 CSRF 令牌。 */
    private HttpResponse<String> post(HttpClient client, String path, Object body) throws Exception {
        var token = json.readTree(get(client, "/api/v1/auth/csrf").body()).get("token").asText();
        var request = HttpRequest.newBuilder(uri(path)).header("X-XSRF-TOKEN", token)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build();
        return client.send(request, HttpResponse.BodyHandlers.ofString());
    }
    private HttpResponse<String> get(HttpClient client, String path) throws Exception {
        return client.send(HttpRequest.newBuilder(uri(path)).GET().build(), HttpResponse.BodyHandlers.ofString());
    }
    private URI uri(String path) { return URI.create("http://localhost:" + port + path); }
}
