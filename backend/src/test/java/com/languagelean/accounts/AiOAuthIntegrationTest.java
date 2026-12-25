package com.languagelean.accounts;

import java.util.*;
import java.nio.file.*;
import org.springframework.test.context.*;
import java.net.CookieManager;
import java.net.HttpCookie;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.boot.test.context.SpringBootTest;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:oauth;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.flyway.enabled=false", "spring.sql.init.mode=always",
    "spring.sql.init.schema-locations=classpath:db/migration/V1__language_configuration.sql,classpath:db/migration/V2__user_accounts.sql,classpath:db/migration/V3__dictionary.sql,classpath:db/migration/V4__language_edit_version.sql,classpath:db/migration/V5__dictionary_import.sql,classpath:db/migration/V6__system_dictionary.sql,classpath:db/migration/V7__dictionary_source_release.sql,classpath:db/migration/V8__learning_items_and_wordbooks.sql,classpath:db/migration/V9__review_events.sql,classpath:audio/v10-h2.sql,classpath:db/migration/V11__personal_entry_overrides.sql,classpath:db/migration/V12__private_entries.sql,classpath:db/migration/V13__personal_pronunciations_and_examples.sql,classpath:db/migration/V14__dictionary_contributions.sql,classpath:dictionary/v15-h2.sql,classpath:db/migration/V16__native_language.sql,classpath:accounts/v17-h2.sql,classpath:db/migration/V18__account_closure.sql,classpath:db/migration/V19__audio_feedback.sql,classpath:db/migration/V20__password_transport_keys.sql,classpath:db/migration/V21__audio_generation_usage.sql,classpath:db/migration/V22__database_backups.sql,classpath:db/migration/V23__mobile_study.sql,classpath:db/migration/V25__login_session.sql,classpath:db/migration/V26__ai_authorizations.sql",
    "app.bootstrap-admin.username=owner","app.bootstrap-admin.email=owner@example.com",
    "app.bootstrap-admin.password=a-secure-test-password1!", "app.oauth.enabled=true",
    "app.oauth.issuer=https://api.example.com","app.oauth.website=https://learn.example.com",
    "app.oauth.resource=https://mcp.example.com/mcp"
})
class AiOAuthIntegrationTest {
    @Value("${local.server.port}") int port;
    @Autowired JdbcTemplate db;
    @Autowired tools.jackson.databind.ObjectMapper json;
    static final String secret = AccountSecrets.token();
    static String serviceKey = AccountSecrets.token();
    final Map<String,String> access = new HashMap<>();
    static final String verifier = AccountSecrets.token();
    static final String resource = "https://mcp.example.com/mcp";
    static Path key;
    @DynamicPropertySource
    static void config(DynamicPropertyRegistry properties) throws Exception {
        if (Boolean.getBoolean("ai.pg.test")) {
            int pgPort=Integer.parseInt(System.getenv("LL_TEST_PG_PORT"));
            String pgUser=Objects.requireNonNull(System.getenv("LL_TEST_PG_USER"));
            if (!pgUser.matches("ll_test_[0-9a-f]{32}") || pgPort<1024 || pgPort>65535)
                throw new IllegalArgumentException("Expected isolated PostgreSQL test cluster");
            properties.add("spring.datasource.url",()->"jdbc:postgresql://127.0.0.1:"+pgPort+"/postgres");
            properties.add("spring.datasource.username",()->pgUser);
            properties.add("spring.datasource.password",()->Objects.requireNonNull(System.getenv("LL_TEST_PG_PASSWORD")));
            properties.add("spring.flyway.enabled",()->true);
            properties.add("spring.sql.init.mode",()->"never");
        }
        properties.add("server.address",()->"127.0.0.1");
        if(key==null) {
            key=Files.createTempFile("test-jwk-", ".json");
            Files.writeString(key,new com.nimbusds.jose.jwk.gen.RSAKeyGenerator(2048).keyID("test").generate().toJSONString());
        }
        properties.add("app.oauth.key-file",key::toString);
        properties.add("app.mcp.service-key",()->serviceKey);
        int i=0;
        for(String id:List.of("one","two","reader")) {
            String hash=org.springframework.security.crypto.factory.PasswordEncoderFactories.createDelegatingPasswordEncoder().encode(secret+id);
            String prefix="app.oauth.clients["+i+++"].";
            properties.add(prefix+"id",()->id);
            properties.add(prefix+"name",()->id);
            properties.add(prefix+"redirect",()->"https://"+id+".example.com/cb");
            properties.add(prefix+"secret-hash",()->hash);
        }
    }
    @org.junit.jupiter.api.AfterAll static void clean() throws Exception {if (key != null) Files.deleteIfExists(key);}
    HttpClient browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
    String owner;
    URI uri(String path){return URI.create("http://127.0.0.1:"+port+path);}
    String enc(String value){return URLEncoder.encode(value,StandardCharsets.UTF_8);}
    HttpResponse<String> send(HttpRequest.Builder b)throws Exception{
        return browser.send(b.build(),HttpResponse.BodyHandlers.ofString());
    }
    HttpResponse<String> get(String path)throws Exception{return send(HttpRequest.newBuilder(uri(path)));}
    String location(HttpResponse<String> r){
        assertEquals(302,r.statusCode());
        return r.headers().firstValue("location").orElseThrow();
    }
    HttpResponse<String> post(String path,String body,String id)throws Exception{
        var b=HttpRequest.newBuilder(uri(path)).header("Content-Type","application/x-www-form-urlencoded")
                .header("Origin","https://api.example.com").POST(HttpRequest.BodyPublishers.ofString(body));
        if(id!=null)b.header("Authorization","Basic "+Base64.getEncoder().encodeToString((id+":"+secret+id).getBytes(StandardCharsets.UTF_8)));
        return send(b);
    }
    static final List<String> learningScopes=List.of("profile:read","plans:read","plans:write","resources:read","resources:write",
        "activities:read","activities:write","assessment:read","assessment:write");
    String start(String id) throws Exception{
        String challenge=Base64.getUrlEncoder().withoutPadding().encodeToString(
                java.security.MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
        return "/oauth2/authorize?response_type=code&client_id="+id+"&scope=knowledge:read%20inbox:write%20inbox:read%20statistics:read%20practice:read%20practice:write%20sessions:read%20sessions:write%20learning:read%20reviews:read%20"
                +String.join("%20",learningScopes)+"&state=sample"
                +"&redirect_uri=https://"+id+".example.com/cb&resource="+resource+"&code_challenge_method=S256&code_challenge="+challenge;
    }
    String csrf()throws Exception{return json.readTree(get("/api/v1/auth/csrf").body()).get("token").asString();}
    HttpRequest.Builder api(String path)throws Exception{
        return HttpRequest.newBuilder(uri(path)).header("X-XSRF-TOKEN",csrf()).header("X-Learning-Account",owner)
                .POST(HttpRequest.BodyPublishers.noBody());
    }
    HttpResponse<String> decide(String url, UUID rev,List<String> ids)throws Exception{
        return send(api(url).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(
            json.writeValueAsString(new AiInboxController.Approval(rev,ids.stream().map(UUID::fromString).toList())))));
    }
    String consent(String id,boolean allow)throws Exception{
        String url=location(get(start(id)));
        URI page=URI.create(url);
        var response=get(page.getRawPath()+"?"+page.getRawQuery());
        assertEquals(200,response.statusCode());
        var state=Pattern.compile("name=\"state\" value=\"([^\"]+)").matcher(response.body());
        assertTrue(state.find());
        String body="client_id="+id+"&state="+enc(state.group(1))+(allow?"&scope=knowledge:read":"");
        if (allow) body+="&scope=practice:read&scope=sessions:read&scope=learning:read";
        if (allow && !id.equals("reader")) body+="&scope=practice:write&scope=sessions:write";
        if (allow && id.equals("two")) body+="&scope=statistics:read&scope=reviews:read&scope=inbox:write";
        if (allow && id.equals("two")) body+="&scope="+String.join("&scope=",learningScopes);
        if (allow && id.equals("one")) body+="&scope=inbox:write&scope=activities:write&scope=activities:read&scope=plans:read&scope=plans:write";
        if (allow && id.equals("reader")) body+="&scope=inbox:read";
        return location(post("/oauth2/authorize",body,null));
    }
    String connect(String id)throws Exception{
        String url=consent(id,true);
        assertTrue(url.startsWith("https://"+id+".example.com/cb?code="));
        String code=URI.create(url).getRawQuery().split("&")[0];
        String body="grant_type=authorization_code&"+code+"&redirect_uri=https://"+id+".example.com/cb&code_verifier="+verifier;
        assertEquals(400,post("/oauth2/token",body,id).statusCode());
        var response=post("/oauth2/token",body+"&resource="+resource,id);
        assertEquals(200,response.statusCode());
        var tokens=json.readTree(response.body());
        access.put(id,tokens.get("access_token").asString());
        var jwt=com.nimbusds.jwt.SignedJWT.parse(tokens.get("access_token").asString()).getJWTClaimsSet();
        assertEquals(List.of(resource),jwt.getAudience());
        assertEquals(owner,jwt.getSubject());
        assertEquals(id,jwt.getStringClaim("client_id"));
        var expected=new HashSet<>(Set.of("knowledge:read","practice:read","sessions:read","learning:read"));
        if(!id.equals("reader")) expected.addAll(Set.of("practice:write","sessions:write"));
        if(id.equals("two")) expected.addAll(Set.of("statistics:read","reviews:read","inbox:write"));
        if(id.equals("two")) expected.addAll(learningScopes);
        if(id.equals("one")) expected.addAll(Set.of("inbox:write","activities:write","activities:read","plans:read","plans:write"));
        if(id.equals("reader")) expected.add("inbox:read");
        assertEquals(expected,Set.of(tokens.get("scope").asString().split(" ")));
        return tokens.get("refresh_token").asString();
    }
    HttpResponse<String> refresh(String id,String token)throws Exception{
        return post("/oauth2/token","grant_type=refresh_token&resource="+resource+"&refresh_token="+enc(token),id);
    }
    HttpResponse<String> gateway(String id,String path,String credential)throws Exception{
        var jwt=com.nimbusds.jwt.SignedJWT.parse(access.get(id)).getJWTClaimsSet();
        return send(HttpRequest.newBuilder(uri("/internal/ai/v1/"+path))
                .header("Authorization","Bearer "+credential)
                .header("X-AI-Connection",jwt.getStringClaim("connection_id"))
                .header("X-AI-Access-Digest",AccountSecrets.digest(access.get(id))));
    }
    private tools.jackson.databind.JsonNode invokeGateway(String client,String route,Object body) throws Exception {
        var response=gatewayResponse(client,route,body);
        assertEquals(200,response.statusCode());
        return json.readTree(response.body());
    }

    HttpResponse<String> gatewayResponse(String client,String route,Object body) throws Exception {
        String token=access.get(client);
        var claims=com.nimbusds.jwt.SignedJWT.parse(token).getJWTClaimsSet();
        return send(HttpRequest.newBuilder(uri("/internal/ai/v1/"+route))
            .header("Authorization","Bearer "+serviceKey).header("Content-Type","application/json")
            .header("X-AI-Connection",claims.getStringClaim("connection_id"))
            .header("X-AI-Access-Digest",AccountSecrets.digest(token))
            .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))));
    }

    private void runMcpClient(String script,String... clients) throws Exception {
        var input=new java.util.ArrayList<Object>(List.of(port,serviceKey));
        for(String client:clients) input.add(access.get(client));
        var node=new ProcessBuilder("node","../mcp-server/tests/"+script).inheritIO()
            .redirectInput(ProcessBuilder.Redirect.PIPE).start();
        try {
            try(var stdin=node.getOutputStream()) {
                stdin.write(json.writeValueAsBytes(input));
            }
            assertTrue(node.waitFor(20,java.util.concurrent.TimeUnit.SECONDS),"MCP timed out");
            assertEquals(0,node.exitValue());
        } finally {
            if(node.isAlive()) node.destroyForcibly();
        }
    }

    private void verifyColdResume() throws Exception {
        int count=rowCount("ai_practice_session");
        int attempts=rowCount("ai_practice_attempt");
        // Each process receives only its own connection, never prior IDs or conversation state.
        runMcpClient("resume.mjs","one");
        assertEquals(attempts+5,rowCount("ai_practice_attempt"));
        runMcpClient("resume.mjs","two");
        assertEquals(attempts+6,rowCount("ai_practice_attempt"));
        runMcpClient("resume.mjs","one");
        assertEquals(attempts+6,rowCount("ai_practice_attempt"));
        assertEquals(count+1,rowCount("ai_practice_session"));
        assertEquals(0,db.queryForObject("select count(*) from ai_practice_session where closed=false",Integer.class));
    }

    private void verifyInboxRetry() throws Exception {
        var session=invokeGateway("two","learning",Map.of("op","studyStart","requestId",UUID.randomUUID(),"scenario","GRAMMAR"));
        var body=json.createObjectNode().put("op","batchSubmit").put("requestId",UUID.randomUUID().toString())
            .put("sessionId",session.get("id").asString()).put("version",1);
        var group=body.putArray("groups").addObject().put("kind","inbox").put("groupId","first").put("eventId",UUID.randomUUID().toString());
        var items=group.putObject("data").putArray("items");
        for(int i=0;i<10;i++) items.addObject().put("kind","word").put("word","例"+i).put("reading","れい"+i).put("meaning","例子");
        var sentence=items.addObject().put("kind","sentence").put("word","帰ります。").put("reading","かえります。").put("meaning","回家。");
        var first=invokeGateway("one","submission",body);
        assertEquals("SUBMITTED",first.at("/groups/0/status").asString());
        assertEquals(2,first.get("sessionVersion").asInt());
        body.put("requestId",UUID.randomUUID().toString()).put("version",2);
        group.put("groupId","second");
        var retry=invokeGateway("two","submission",body);
        assertTrue(retry.at("/groups/0/reused").asBoolean());
        assertFalse(retry.at("/groups/0").has("id"));
        assertEquals(2,retry.get("sessionVersion").asInt());
        assertEquals(retry,invokeGateway("two","submission",body));
        sentence.put("meaning","更改");
        body.put("requestId",UUID.randomUUID().toString());
        assertEquals("CONFLICT",invokeGateway("two","submission",body).at("/groups/0/code").asString());
        assertEquals(11,db.queryForObject("select count(*) from ai_inbox_item where proposal is not null",Integer.class));
    }

    private void appendPracticeGroups(tools.jackson.databind.node.ArrayNode groups,String prefix) throws Exception {
        var items=groups.addObject().put("kind","inbox").put("groupId","words").put("eventId",UUID.randomUUID().toString())
            .putObject("data").putArray("items");
        for(int i=0;i<10;i++) items.addObject().put("kind","word").put("word",prefix+i).put("reading","れい").put("meaning","例子");
        var question=invokeGateway("two","practice",Map.of("op","start","targetId","a","requestId",UUID.randomUUID()));
        String sid=question.get("sessionId").asString();
        for(int i=0;i<5;i++) {
            if(i>0) question=invokeGateway("two","practice",Map.of("op","next","targetId","a","sessionId",sid,
                "version",2*i,"requestId",UUID.randomUUID()));
            String attempt=question.at("/attempt/attemptId").asString();
            invokeGateway("two","practice",Map.of("op","answer","sessionId",sid,"attemptId",attempt,
                "answer",i==0?"あめ":"てんき","version",2*i+1,"requestId",UUID.randomUUID()));
            groups.addObject().put("kind","reference").put("groupId","ref"+i).put("eventId",UUID.randomUUID().toString())
                .putObject("data").put("attemptId",attempt);
        }
        invokeGateway("two","practice",Map.of("op","finish","sessionId",sid,"version",question.get("version").asInt()+1,"requestId",UUID.randomUUID()));
        groups.addObject().put("kind","assessment").put("groupId","feedback").put("eventId",UUID.randomUUID().toString())
            .putObject("data").put("attemptId",question.at("/attempt/attemptId").asString()).put("advice","读音正确。");
    }

    private int rowCount(String table) {
        return db.queryForObject("select count(*) from "+table,Integer.class);
    }

    private void verifyBatchRecovery(boolean crash) throws Exception {
        var session=invokeGateway("two","learning",Map.of("op","studyStart","requestId",UUID.randomUUID(),"scenario",crash?"SPEAKING":"LEARNING_REPORT"));
        UUID first=UUID.randomUUID(),second=UUID.randomUUID(),request=UUID.randomUUID();
        String day=java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(1).toString();
        var body=json.createObjectNode().put("op","batchSubmit").put("requestId",request.toString())
            .put("sessionId",session.get("id").asString()).put("version",1);
        var groups=body.putArray("groups");
        groups.addObject().put("groupId","a").put("kind","activity").put("eventId",first.toString())
            .putObject("data").put("type","podcast").put("date",day).put("minutes",3);
        groups.addObject().put("groupId","b").put("kind","activity").put("eventId",second.toString())
            .putObject("data").put("type","podcast").put("date",day).put("minutes",4);
        int inbox=rowCount("ai_inbox_item"), links=rowCount("ai_session_attempt");
        int feedback=rowCount("ai_reading_assessment"), answers=rowCount("ai_practice_attempt");
        appendPracticeGroups(groups,crash?"復旧":"再送");
        var lookup=Map.of("op","batchGet","requestId",request);
        // Fail after the activity write, before the second group receipt commits.
        if(crash) {
            BatchCrashWorker.interrupt(db,second,key,serviceKey,access.get("two"),json.writeValueAsString(body));
        } else {
            db.execute("alter table ai_submission_event add constraint test_interrupt check (event_id <> '"+second+"')");
            try {
                assertEquals(409,gatewayResponse("two","submission",body).statusCode());
            } finally {
                db.execute("alter table ai_submission_event drop constraint test_interrupt");
            }
        }
        var partial=invokeGateway("two","submission",lookup);
        assertEquals("PROCESSING",partial.get("status").asString());
        assertEquals(2,partial.get("sessionVersion").asInt());
        assertEquals("SAVED",partial.at("/groups/0/status").asString());
        assertEquals("PENDING",partial.at("/groups/1/status").asString());
        verifyEventCounts(first,1);
        verifyEventCounts(second,0);
        tools.jackson.databind.JsonNode recovered;
        try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
            var start=new java.util.concurrent.CyclicBarrier(2);
            java.util.concurrent.Callable<tools.jackson.databind.JsonNode> retry=()->{
                start.await(10,java.util.concurrent.TimeUnit.SECONDS);
                return invokeGateway("two","submission",body);
            };
            var left=pool.submit(retry);
            var right=pool.submit(retry);
            recovered=left.get(30,java.util.concurrent.TimeUnit.SECONDS);
            assertEquals(recovered,right.get(30,java.util.concurrent.TimeUnit.SECONDS));
        }
        assertEquals("SAVED",recovered.get("status").asString());
        assertEquals(10,recovered.get("sessionVersion").asInt());
        assertEquals("SUBMITTED",recovered.at("/groups/2/status").asString());
        assertEquals(recovered,invokeGateway("two","submission",lookup));
        assertEquals(recovered,invokeGateway("two","submission",body));
        verifyEventCounts(first,1);
        verifyEventCounts(second,1);
        assertEquals(inbox+10,rowCount("ai_inbox_item"));
        assertEquals(links+5,rowCount("ai_session_attempt"));
        assertEquals(feedback+1,rowCount("ai_reading_assessment"));
        assertEquals(answers+5,rowCount("ai_practice_attempt"));
    }

    private void verifyEventCounts(UUID event,int expected) {
        for(String table:List.of("ai_activity","ai_event","ai_session_link","ai_submission_event"))
            assertEquals(expected,db.queryForObject("select count(*) from "+table+" where event_id=?",Integer.class,event),table);
    }

    private void verifyOtherAccount(String batchId, String itemId) throws Exception {
        String originalOwner=owner;
        owner=UUID.randomUUID().toString();
        db.update("""
            insert into user_account(id,username,normalized_username,email,normalized_email,password_hash,
                status,must_change_password,version,created_at,updated_at,security_version,native_language)
            values(?, 'other','other','other@example.com','other@example.com','disabled',
                'ACTIVE',false,0,current_timestamp,current_timestamp,0,'zh-Hans')
            """,UUID.fromString(owner));
        var originalBrowser=browser;
        var originalAccess=Map.copyOf(access);
        browser=HttpClient.newBuilder().cookieHandler(new CookieManager(null,CookiePolicy.ACCEPT_ALL)).build();
        var cookies=((CookieManager)browser.cookieHandler().orElseThrow()).getCookieStore();
        String login=AccountSecrets.token();
        db.update("insert into login_session values (?,cast(? as uuid),0,?)",AccountSecrets.digest(login),owner,
            java.time.OffsetDateTime.now().plusHours(1));
        var cookie=new HttpCookie("LLSESSION",login);
        cookie.setPath("/");
        cookie.setVersion(0);
        cookies.add(uri("/"),cookie);
        connect("reader");
        connect("two");
        assertEquals(404,gateway("reader","inbox?batchId="+batchId,serviceKey).statusCode());
        assertEquals(0,json.readTree(send(api("/api/v1/oauth/inbox")).body()).get("count").asInt());
        assertEquals(404,decide("/api/v1/oauth/inbox/"+batchId+"/decide",null,List.of(itemId)).statusCode());
        assertEquals(403,send(api("/api/v1/oauth/inbox").setHeader("X-Learning-Account",originalOwner)).statusCode());
        if(Boolean.getBoolean("ai.mcp.e2e")) {
            var jwt=com.nimbusds.jwt.SignedJWT.parse(access.get("two")).getJWTClaimsSet();
            var learning=HttpRequest.newBuilder(uri("/internal/ai/v1/learning"))
                .header("Authorization","Bearer "+serviceKey).header("Content-Type","application/json")
                .header("X-AI-Connection",jwt.getStringClaim("connection_id"))
                .header("X-AI-Access-Digest",AccountSecrets.digest(access.get("two")));
            for(String kind:List.of("plan","resource")) {
                var otherId=db.queryForObject("select object_id from ai_learning_version where owner_id=? and kind=? and version=1",
                    UUID.class,UUID.fromString(originalOwner),kind);
                String body=json.writeValueAsString(Map.of("op",kind.equals("plan")?"plans":"resource",kind+"Id",otherId));
                assertEquals(404,send(learning.POST(HttpRequest.BodyPublishers.ofString(body))).statusCode());
            }
            var foreignSession=db.queryForObject("select id from ai_study_session where owner_id=? and state='COMPLETED'",
                UUID.class,UUID.fromString(originalOwner));
            for(var cmd:List.of(Map.of("op","studyList","sessionId",foreignSession),
                    Map.of("op","studyChange","sessionId",foreignSession,"action","RESUME","version",4,"requestId",UUID.randomUUID()))) {
                assertEquals(404,send(learning.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(cmd)))).statusCode());
            }
            var requestId=db.queryForObject("select request_id from ai_learning_receipt limit 1",UUID.class);
            String body=json.writeValueAsString(Map.of("op","receipt","requestId",requestId));
            assertEquals("NOT_RECORDED",json.readTree(send(learning.POST(HttpRequest.BodyPublishers.ofString(body))).body())
                .get("status").asString());
        }
        assertEquals(0,db.queryForObject("select count(*) from mobile_study where user_id=?",Integer.class,UUID.fromString(owner)));
        browser.close();
        browser=originalBrowser;
        owner=originalOwner;
        access.clear();
        access.putAll(originalAccess);
    }
    private void seedLegacyReview() {
        UUID user=UUID.fromString(owner), entry=UUID.randomUUID(), item=UUID.randomUUID(),
            epoch=UUID.randomUUID(), event=UUID.randomUUID();
        String state="{\"stability\":3.25,\"difficulty\":4.5}";
        db.update("""
            insert into personal_custom_entry(id,user_id,language_code,script_code,written,normalized_written_key,
                content_json,created_at,updated_at)
            values(?,?,'ja','Jpan','空','空','{}',current_timestamp,current_timestamp)
            """,entry,user);
        db.update("""
            insert into user_learning_item(id,user_id,personal_custom_entry_id,progress_epoch,fsrs_state,
                review_count,last_review_event_id,last_reviewed_at,next_review_at,created_at,updated_at)
            values(?,?,?,?,?,1,?,current_timestamp,current_timestamp+interval '3 days',current_timestamp,current_timestamp)
            """,item,user,entry,epoch,state,event);
        db.update("""
            insert into learning_review_event(id,user_id,learning_item_id,attempt_id,progress_epoch,base_version,
                completed_at,received_at,final_rating,submission_json,state_before,state_after,
                scheduler_configuration,algorithm_version,next_review_at)
            select ?,user_id,id,?,progress_epoch,'0',last_reviewed_at,current_timestamp,'GOOD','{}','{}',
                fsrs_state,'{}','fixture',next_review_at from user_learning_item where id=?
            """,event,UUID.randomUUID(),item);
    }

    private List<String> legacySnapshot() {
        if(!Boolean.getBoolean("ai.pg.test")) return List.of();
        var rows=db.queryForList("""
            select row_to_json(t)::text from user_learning_item t where user_id=?
            union all select row_to_json(e)::text from learning_review_event e where user_id=? order by 1
            """,String.class,UUID.fromString(owner),UUID.fromString(owner));
        assertEquals(2,rows.size());
        return rows;
    }

    @Test void flow()throws Exception{
        if (!Boolean.getBoolean("ai.pg.test")) {
            var migrations=new org.springframework.jdbc.datasource.init.ResourceDatabasePopulator();
            for (String file:List.of("V28__ai_practice.sql","V29__ai_learning.sql","V30__ai_inbox.sql"))
                migrations.addScript(new org.springframework.core.io.ClassPathResource("db/migration/"+file));
            migrations.execute(Objects.requireNonNull(db.getDataSource()));
        } else {
            assertEquals("PostgreSQL",db.execute((org.springframework.jdbc.core.ConnectionCallback<String>)
                    c->c.getMetaData().getDatabaseProductName()));
        }
        assertEquals(200,get("/.well-known/oauth-authorization-server").statusCode());
        assertEquals(200,get("/oauth2/jwks").statusCode());
        assertEquals(400,get(start("one").replace("S256","plain")).statusCode());
        assertEquals(400,get(start("one").replace("one.example.com","other.example.com")).statusCode());
        assertEquals(400,get(start("one").replace(resource,"https://other.example.com/mcp")).statusCode());
        assertEquals(400,get(start("one").replace("knowledge:read","reviews:write")).statusCode());
        assertTrue(location(get(start("one"))).contains("next=oauth"));
        owner=db.queryForObject("select cast(id as varchar) from user_account where username='owner'",String.class);
        UUID legacyEvent=UUID.randomUUID();
        boolean backfill=!Boolean.getBoolean("ai.pg.test");
        if(backfill) {
            db.update("insert into ai_activity(owner_id,event_id,study_day,payload) values(?,?,date '2020-01-01',?)",
                UUID.fromString(owner),legacyEvent,json.writeValueAsString(Map.of(
                    "date","2020-01-01","eventId",legacyEvent,"type","podcast","minutes",10)));
            new org.springframework.jdbc.datasource.init.ResourceDatabasePopulator(
                new org.springframework.core.io.ClassPathResource("db/migration/V31__ai_events.sql"),
                new org.springframework.core.io.ClassPathResource("db/migration/V32__ai_study_sessions.sql"),
                new org.springframework.core.io.ClassPathResource("db/migration/V33__ai_session_links.sql"),
                new org.springframework.core.io.ClassPathResource("db/migration/V34__ai_submission.sql"),
                new org.springframework.core.io.ClassPathResource("db/migration/V35__ai_submission_event.sql"),
                new org.springframework.core.io.ClassPathResource("db/migration/V36__ai_session_attempt.sql"))
                .execute(Objects.requireNonNull(db.getDataSource()));
            assertEquals(1,db.queryForObject("""
                select count(*) from ai_event e join ai_activity a on e.owner_id=a.owner_id and e.event_id=a.event_id
                where e.received_at=a.recorded_at and e.study_day=a.study_day and e.zone_id is null
                and e.fingerprint is null and e.key_version is null and e.event_id=?
                """,Integer.class,legacyEvent));
        }
        db.update("update user_account set must_change_password=false");
        String token=AccountSecrets.token();
        db.update("insert into login_session values (?,cast(? as uuid),0,?)",AccountSecrets.digest(token),owner,java.time.OffsetDateTime.now().plusHours(1));
        var cookie=new HttpCookie("LLSESSION",token);cookie.setPath("/");cookie.setVersion(0);
        ((CookieManager)browser.cookieHandler().orElseThrow()).getCookieStore().add(uri("/"),cookie);
        assertEquals("/oauth2/authorize", URI.create(location(get("/api/v1/oauth/resume"))).getPath());
        assertTrue(consent("one",false).contains("access_denied"));
        String first=connect("one"), second=connect("two");
        var initialJwt=com.nimbusds.jwt.SignedJWT.parse(access.get("one")).getJWTClaimsSet();
        for(boolean accept:List.of(false,true)) {
            var body="""
                {"requestId":"%s","items":[{"kind":"word","word":"朝","reading":"あさ","meaning":"早晨"}]}
                """.formatted(UUID.randomUUID());
            var initial=json.readTree(send(HttpRequest.newBuilder(uri("/internal/ai/v1/inbox"))
                .header("Authorization","Bearer "+serviceKey).header("Content-Type","application/json")
                .header("X-AI-Connection",initialJwt.getStringClaim("connection_id"))
                .header("X-AI-Access-Digest",AccountSecrets.digest(access.get("one")))
                .POST(HttpRequest.BodyPublishers.ofString(body))).body());
            var initialPath="/api/v1/oauth/inbox/"+initial.get("batchId").asString()+"/decide";
            assertEquals("",json.readTree(send(api("/api/v1/oauth/inbox")).body()).get("revision").asString());
            assertEquals(200,decide(initialPath,null,accept?List.of(initial.get("itemIds").get(0).asString()):List.of()).statusCode());
        }
        var initialData=json.readTree(db.queryForObject("select payload from mobile_study where user_id=?",String.class,UUID.fromString(owner)));
        assertEquals(1,initialData.get("items").size());
        assertEquals("个人生词",initialData.get("items").get(0).get("deck").asString());
        assertEquals(0,initialData.get("reviews").size());
        if(Boolean.getBoolean("ai.pg.test")) seedLegacyReview();
        var legacyBefore=legacySnapshot();
        UUID revision=UUID.randomUUID();
        String snapshot="""
            {"schemaVersion":"mobile-1","decks":["受限词单"],"items":[
              {"id":"a","deck":"受限词单","kind":"word","word":"天気","reading":"てんき","meaning":"天气","notes":"secret-note"},
              {"id":"b","deck":"受限词单","kind":"word","word":"天気","reading":"てんき","meaning":"气候","archived":true},
              {"id":"c","deck":"受限词单","kind":"sentence","word":"いい天気ですね。","reading":"いいてんきですね。","meaning":"天气真好。"},
              {"id":"e67cd5ed-fd81-4561-9ac5-9c0b16ea6d31","deck":"受限词单","kind":"sentence","word":"着きました。","reading":"つきました。","meaning":"到了。","notes":"secret-note","disabledModes":["audio"]}
            ],"reviews":[
              {"eventId":"r1","wordId":"e67cd5ed-fd81-4561-9ac5-9c0b16ea6d31","mode":"puzzle","rating":1,"response":"secret-response","reviewedAt":"2025-01-01T00:00:00Z","after":{"due":"2025-01-02T00:00:00Z"}},
              {"eventId":"r2","wordId":"e67cd5ed-fd81-4561-9ac5-9c0b16ea6d31","mode":"puzzle","rating":2,"reviewedAt":"2025-01-02T00:00:00Z","after":{"due":"2099-01-01T00:00:00Z"}},
              {"eventId":"r3","wordId":"e67cd5ed-fd81-4561-9ac5-9c0b16ea6d31","mode":"audio","rating":3,"reviewedAt":"2025-01-02T00:00:00Z","after":{"due":"2025-01-03T00:00:00Z"}}
            ],"undos":[{"eventId":"undo","target":"r2"}]}
            """;
        db.update("update mobile_study set revision=?,payload=? where user_id=?",revision,snapshot,UUID.fromString(owner));
        assertEquals(401,gateway("one","access",secret).statusCode());
        assertEquals(200,gateway("one","access",serviceKey).statusCode());
        assertEquals(403,gateway("one","stats?from=2026-01-01&to=2026-01-02",serviceKey).statusCode());
        assertEquals(403,gateway("one","reviews/due",serviceKey).statusCode());
        assertEquals(403,gateway("one","inbox?batchId="+UUID.randomUUID(),serviceKey).statusCode());
        assertEquals(200,gateway("two","stats?from=2026-01-01&to=2026-01-02",serviceKey).statusCode());
        assertEquals(400,gateway("two","stats?from=2025-01-01&to=2026-01-02",serviceKey).statusCode());
        var books=gateway("one","collections",serviceKey);
        assertEquals(200,books.statusCode());
        assertEquals("受限词单",json.readTree(books.body()).get("books").get(0).get("name").asString());
        assertEquals(409,gateway("one","collections?offset=1&revision="+UUID.randomUUID(),serviceKey).statusCode());
        String reader=connect("reader");
        String practicePath="/internal/ai/v1/practice";
        var claims=com.nimbusds.jwt.SignedJWT.parse(access.get("reader")).getJWTClaimsSet();
        var writerClaims=com.nimbusds.jwt.SignedJWT.parse(access.get("two")).getJWTClaimsSet();
        var direct=HttpRequest.newBuilder(uri("/internal/ai/v1/learning"))
            .header("Authorization","Bearer "+serviceKey).header("Content-Type","application/json")
            .header("X-AI-Connection",writerClaims.getStringClaim("connection_id"))
            .header("X-AI-Access-Digest",AccountSecrets.digest(access.get("two")));
        for(String field:List.of("ownerId","rating","due","interval","stability","difficulty")) {
            String raw=json.writeValueAsString(Map.of("op","activity","eventId",UUID.randomUUID(),
                "requestId",UUID.randomUUID(),"date","2025-01-01","type","podcast",field,1));
            assertEquals(400,send(direct.POST(HttpRequest.BodyPublishers.ofString(raw))).statusCode(),field);
        }
        String nested=json.writeValueAsString(Map.of("op","savePlan","requestId",UUID.randomUUID(),
            "date","2025-01-01","title","test","tasks",List.of(Map.of("rating",4))));
        assertEquals(400,send(direct.POST(HttpRequest.BodyPublishers.ofString(nested))).statusCode());
        if(backfill) {
            String replay=json.writeValueAsString(Map.of("op","activity","eventId",legacyEvent,
                "requestId",UUID.randomUUID(),"date","2020-01-01","type","podcast","minutes",10));
            assertEquals(409,send(direct.POST(HttpRequest.BodyPublishers.ofString(replay))).statusCode());
        }
        assertEquals(backfill?1:0,db.queryForObject("select count(*) from ai_activity",Integer.class));
        assertEquals(0,db.queryForObject("select count(*) from ai_learning_version",Integer.class));
        assertEquals(0,db.queryForObject("select count(*) from ai_learning_receipt",Integer.class));
        for(String op:List.of("weak","context","history","resume","candidates","status")) {
            String raw=json.writeValueAsString(op.equals("status")?Map.of("op",op,"rating","4","requestId",UUID.randomUUID()):Map.of("op",op,"rating","4"));
            assertEquals(400,send(direct.uri(uri(practicePath)).POST(HttpRequest.BodyPublishers.ofString(raw))).statusCode(),op);
        }
        var readOnly=HttpRequest.newBuilder(uri(practicePath)).header("Authorization","Bearer "+serviceKey)
                .header("X-AI-Connection",claims.getStringClaim("connection_id"))
                .header("X-AI-Access-Digest",AccountSecrets.digest(access.get("reader")))
                .header("Content-Type","application/json");
        assertEquals(200,send(readOnly.POST(HttpRequest.BodyPublishers.ofString("{\"op\":\"context\"}"))).statusCode());
        assertEquals(403,send(readOnly.POST(HttpRequest.BodyPublishers.ofString("{\"op\":\"start\"}"))).statusCode());
        assertEquals(403,send(readOnly.uri(uri("/internal/ai/v1/learning"))
            .POST(HttpRequest.BodyPublishers.ofString("{\"op\":\"savePlan\"}"))).statusCode());
        assertEquals(403,send(readOnly.uri(uri("/internal/ai/v1/inbox"))
            .POST(HttpRequest.BodyPublishers.ofString("{}"))).statusCode());
        assertEquals(0,db.queryForObject("select count(*) from ai_practice_session",Integer.class));
        if (Boolean.getBoolean("ai.mcp.e2e")) {
            runMcpClient("spring.mjs","one","two","reader");
            assertEquals(backfill?5:4,db.queryForObject("select count(*) from ai_event",Integer.class));
            assertEquals(2,db.queryForObject("select count(*) from ai_session_link",Integer.class));
            assertEquals(4,db.queryForObject("select count(*) from ai_action_audit where action='activity' and outcome='SAVED'",Integer.class));
            assertEquals(4,db.queryForObject("""
                select count(*) from ai_event e join ai_activity a on e.owner_id=a.owner_id and e.event_id=a.event_id
                where e.study_day=a.study_day and e.entity_id=a.event_id and e.zone_id='Asia/Tokyo'
                and length(e.fingerprint)=64 and e.kind='activity'
                """,Integer.class));
            var history=json.readTree(send(api("/api/v1/oauth/practice")).body());
            assertEquals(1,history.size());
            var session=history.get(0);
            assertEquals(3,session.get("attempts").size());
            assertFalse(history.toString().contains("てんき"));
            String studyId=db.queryForObject("select session_id from ai_session_attempt",UUID.class).toString();
            String answered=session.at("/attempts/1/attemptId").asString();
            var feedbackBatch=Map.of("op","batchSubmit","requestId",UUID.randomUUID(),"version",4,"sessionId",studyId,
                "groups",List.of(
                    Map.of("kind","assessment","groupId","feedback","eventId",UUID.randomUUID(),
                        "data",Map.of("attemptId",answered,"advice","再练一次。")),
                    Map.of("kind","reference","groupId","duplicate","eventId",UUID.randomUUID(),
                        "data",Map.of("attemptId",session.at("/attempts/0/attemptId").asString()))));
            var feedbackResult=invokeGateway("two","submission",feedbackBatch);
            assertEquals("SAVED",feedbackResult.at("/groups/0/status").asString());
            assertEquals("CONFLICT",feedbackResult.at("/groups/1/code").asString());
            assertEquals(5,feedbackResult.get("sessionVersion").asInt());
            assertFalse(feedbackResult.toString().contains("再练一次"));
            assertEquals(feedbackResult,invokeGateway("two","submission",feedbackBatch));
            assertEquals(2,db.queryForObject("select count(*) from ai_reading_assessment",Integer.class));
            assertEquals(3,db.queryForObject("select count(*) from ai_practice_attempt",Integer.class));
            String delete="/api/v1/oauth/practice/"+session.get("sessionId").asString()+"/delete?version=";
            String exclude="/api/v1/oauth/practice/"+session.get("sessionId").asString()+"/exclude/";
            String suffix="?version="+session.get("version").asInt();
            String firstAttempt=exclude+session.get("attempts").get(0).get("attemptId").asString()+suffix;
            assertEquals(403,send(api(firstAttempt).setHeader("X-Learning-Account",UUID.randomUUID().toString())).statusCode());
            assertEquals(409,send(api(exclude+UUID.randomUUID()+suffix)).statusCode());
            assertEquals(204,send(api(firstAttempt)).statusCode());
            assertEquals(409,send(api(firstAttempt)).statusCode());
            var updated=json.readTree(send(api("/api/v1/oauth/practice")).body()).get(0);
            assertEquals("EXCLUDED",updated.get("attempts").get(0).get("verdict").asString());
            assertEquals(session.get("version").asInt()+1,updated.get("version").asInt());
            var visibleAttempts=invokeGateway("two","learning",Map.of("op","studyList","sessionId",studyId))
                .at("/items/0/recentAttempts");
            assertTrue(visibleAttempts.isArray() && visibleAttempts.isEmpty());
            assertEquals(409,send(api(delete+"1")).statusCode());
            assertEquals(204,send(api(delete+updated.get("version").asInt())).statusCode());
            assertEquals(0,db.queryForObject("select count(*) from ai_practice_receipt",Integer.class));
            assertEquals(0,db.queryForObject("select count(*) from ai_practice_attempt",Integer.class));
            assertEquals(0,db.queryForObject("select count(*) from ai_session_attempt",Integer.class));
            assertEquals(0,db.queryForObject("select count(*) from ai_reading_assessment",Integer.class));
        }
        assertEquals(legacyBefore,legacySnapshot());
        var stored=(tools.jackson.databind.node.ObjectNode)json.readTree(db.queryForObject(
            "select payload from mobile_study where user_id=?",String.class,UUID.fromString(owner)));
        if(Boolean.getBoolean("ai.mcp.e2e")) {
            assertEquals(revision,db.queryForObject("select revision from mobile_study where user_id=?",UUID.class,UUID.fromString(owner)));
            String inbox="/api/v1/oauth/inbox";
            var pending=json.readTree(send(api(inbox)).body());
            assertEquals(1,pending.get("count").asInt());
            var batch=pending.get("batches").get(0);
            String batchId=batch.get("eventId").asString();
            String url=inbox+"/"+batchId+"/decide";
            var ids=List.of(batch.get("itemIds").get(0).asString());
            assertEquals(400,decide(url,revision,List.of(UUID.randomUUID().toString())).statusCode());
            assertEquals(409,decide(url,UUID.randomUUID(),ids).statusCode());
            var accepted=decide(url,revision,ids);
            assertEquals(200,accepted.statusCode());
            assertEquals(200,decide(url,revision,ids).statusCode());
            assertEquals(409,decide(url,revision,List.of()).statusCode());
            assertEquals(0,json.readTree(send(api(inbox)).body()).get("count").asInt());
            assertEquals(0,db.queryForObject("select count(*) from ai_inbox_item where proposal is not null and batch_id=?",Integer.class,UUID.fromString(batchId)));
            var result=json.readTree(accepted.body()).get("items").get(0);
            assertEquals("ADDED",result.get("state").asString());
            String knowledgeId=result.get("knowledgeId").asString();
            var after=json.readTree(db.queryForObject("select payload from mobile_study where user_id=?",String.class,UUID.fromString(owner)));
            assertEquals(stored.path("items").size()+1,after.path("items").size());
            for(String key:List.of("reviews","undos","materials")) assertEquals(stored.path(key),after.path(key));
            var status=json.readTree(gateway("reader","inbox?batchId="+batchId,serviceKey).body());
            assertEquals("DECIDED",status.get("state").asString());
            assertEquals(knowledgeId,status.get("items").get(0).get("knowledgeId").asString());
            assertEquals("IGNORED",status.get("items").get(1).get("state").asString());
            assertEquals(200,gateway("reader","detail?id="+knowledgeId,serviceKey).statusCode());

        }
        assertEquals(json.readTree(snapshot),stored);
        // Exercise the website path even when Node integration is disabled.
        var writer=com.nimbusds.jwt.SignedJWT.parse(access.get("one")).getJWTClaimsSet();
        var content="""
            {"requestId":"%s","items":[
              {"kind":"sentence","word":"着きました。","reading":"つきました。","meaning":"到了。"},
              {"kind":"sentence","word":"着きました。","reading":"つきました。","meaning":"到了。"},
              {"kind":"word","word":"天気","reading":"てんき","meaning":"气候"},
              {"kind":"sentence","word":"出発します。","reading":"しゅっぱつします。","meaning":"出发了。"}
            ]}
            """.formatted(UUID.randomUUID());
        var submitRequest=HttpRequest.newBuilder(uri("/internal/ai/v1/inbox"))
            .header("Authorization","Bearer "+serviceKey).header("Content-Type","application/json")
            .header("X-AI-Connection",writer.getStringClaim("connection_id"))
            .header("X-AI-Access-Digest",AccountSecrets.digest(access.get("one")))
            .POST(HttpRequest.BodyPublishers.ofString(content));
        var submitted=json.readTree(send(submitRequest).body());
        String webInbox="/api/v1/oauth/inbox";
        assertEquals(403,send(api(webInbox).setHeader("X-Learning-Account",UUID.randomUUID().toString())).statusCode());
        var current=json.readTree(send(api(webInbox)).body());
        var requestedIds=new java.util.ArrayList<String>();
        submitted.get("itemIds").forEach(i->requestedIds.add(i.asString()));
        var outcome=decide(webInbox+"/"+submitted.get("batchId").asString()+"/decide",
            UUID.fromString(current.get("revision").asString()),requestedIds);
        assertEquals(200,outcome.statusCode());
        var results=json.readTree(outcome.body()).get("items");
        assertEquals("LINKED",results.get(0).get("state").asString());
        assertEquals("EXISTING",results.get(1).get("state").asString());
        assertEquals("ARCHIVED",results.get(2).get("state").asString());
        assertEquals("ADDED",results.get(3).get("state").asString());
        assertEquals(submitted,json.readTree(send(submitRequest).body()));
        assertEquals(0,json.readTree(send(api(webInbox)).body()).get("count").asInt());
        var saved=json.readTree(db.queryForObject("select payload from mobile_study where user_id=?",String.class,UUID.fromString(owner)));
        var original=saved.get("items").get(3);
        assertEquals("句子收藏",original.get("also").get(0).asString());
        assertEquals(1,original.get("also").size());
        assertEquals(stored.get("items").get(3).get("disabledModes"),original.get("disabledModes"));
        assertEquals(stored.get("reviews"),saved.get("reviews"));
        assertEquals(stored.get("undos"),saved.get("undos"));
        assertEquals(legacyBefore,legacySnapshot());
        verifyInboxRetry();
        verifyBatchRecovery(false);
        if(Boolean.getBoolean("ai.pg.test")) verifyBatchRecovery(true);
        if(Boolean.getBoolean("ai.mcp.e2e")) verifyColdResume();
        assertEquals(saved,json.readTree(db.queryForObject("select payload from mobile_study where user_id=?",String.class,UUID.fromString(owner))));
        assertEquals(legacyBefore,legacySnapshot());
        verifyOtherAccount(submitted.get("batchId").asString(),requestedIds.getFirst());
        assertEquals(200,post("/oauth2/revoke","token="+enc(reader),"reader").statusCode());
        String path="/api/v1/oauth/connections";
        var list=json.readTree(send(api(path)).body());
        assertEquals(2,list.size());
        String id=list.get(0).get("name").asString().equals("one")?list.get(0).get("id").asString():list.get(1).get("id").asString();
        assertEquals(403,send(api(path+"/"+id+"/revoke").setHeader("X-Learning-Account",UUID.randomUUID().toString())).statusCode());
        assertEquals(204,send(api(path+"/"+id+"/revoke")).statusCode());
        assertEquals(401,gateway("one","collections",serviceKey).statusCode());
        assertEquals(200,gateway("two","collections",serviceKey).statusCode());
        assertEquals(400,refresh("one",first).statusCode());
        var next=refresh("two",second);
        assertEquals(200,next.statusCode());
        assertEquals(401,gateway("two","collections",serviceKey).statusCode());
        String rotated=json.readTree(next.body()).get("refresh_token").asString();
        assertNotEquals(second,rotated);
        assertEquals(400,refresh("one",second).statusCode());
        assertEquals(1,json.readTree(send(api(path)).body()).size());
        assertEquals(400,refresh("two",second).statusCode());
        assertEquals(400,refresh("two",rotated).statusCode());
        assertEquals(0,json.readTree(send(api(path)).body()).size());
        String revoked=connect("one");
        assertEquals(200,post("/oauth2/revoke","token="+enc(revoked),"one").statusCode());
        assertEquals(400,refresh("one",revoked).statusCode());
        String outdated=connect("one");
        db.update("update user_account set security_version=security_version+1");
        assertEquals(400,refresh("one",outdated).statusCode());
    }
}
