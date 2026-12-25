package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.*;

@RestController
@RequestMapping("/api/v1/practice/sentence-sets")
class SentenceSetController {
    static final Map<String,String> SCENES = Map.of(
        "work","向同事汇报工作进度","interview","面试中介绍开发经验",
        "travel","车站问路与换乘","food","餐厅点餐与结账","daily","聊周末的安排");
    static final Map<String,String> POOLS = Map.of(
        "gpt-4.1-mini-2025-04-14","mini","gpt-5-mini-2025-08-07","mini",
        "gpt-4.1-2025-04-14","standard","gpt-5-2025-08-07","standard");
    // Fixed short prompts and schema only. Reserve 8192 input plus 2048 output.
    static final int RESERVE = 10240;
    private final PracticeProvider provider;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final ObjectMapper json;
    private final Clock clock;

    @Value("${LL_SHARED_ENABLED:false}") boolean enabled;
    @Value("${LL_SHARED_USER:}") String allowed;
    @Value("${LL_SHARED_MODEL:gpt-4.1-mini-2025-04-14}") String model;
    @Value("${LL_SHARED_LIMIT:0}") int limit;
    @Value("${LL_SHARED_DAY_COUNT:20}") int dayCount;

    @Autowired
    SentenceSetController(JdbcTemplate db, TransactionTemplate tx, ObjectMapper json,
            @Value("${LL_SHARED_KEY:}") String key, @Value("${LL_OPENAI_KEY:}") String privateKey) {
        this(db,tx,json,new OpenAiPractice(json,key.trim().equals(privateKey.trim()) ? "" : key.trim()),Clock.systemUTC());
    }

    SentenceSetController(JdbcTemplate db, TransactionTemplate tx, ObjectMapper json, PracticeProvider provider, Clock clock) {
        this.db=db;
        this.tx=tx;
        this.json=json;
        this.provider=provider;
        this.clock=clock;
    }

    private boolean available(UUID owner) {
        return enabled && owner.toString().equals(allowed) && provider.ready()
            && POOLS.containsKey(model) && limit>0 && dayCount>0;
    }

    private int cap() {
        return Math.min(limit,"mini".equals(POOLS.get(model)) ? 2000000 : 200000);
    }

    private long used(LocalDate day) {
        return db.queryForObject("select coalesce(sum(tokens),0) from generation_usage where pool=? and utc_day=?",
            Long.class,POOLS.get(model),day);
    }

    @GetMapping
    Map<String,Object> info(@AuthenticationPrincipal UserAccountPrincipal user) {
        if (!available(user.userId())) return Map.of("enabled",false);
        var day=LocalDate.now(clock);
        return Map.of("enabled",true,"model",model,"pool",POOLS.get(model),"scenes",SCENES,
            "limit",cap(),"used",used(day),"reserve",RESERVE,"utcDay",day);
    }

    record Request(UUID id, String scene, boolean confirmed) {}

    private void reserve(UUID owner, UUID id) {
        tx.executeWithoutResult(status -> {
            String pool=POOLS.get(model);
            db.queryForObject("select pool from generation_pool where pool=? for update",String.class,pool);
            var now=LocalDateTime.now(clock);
            var day=now.toLocalDate();
            if (now.toLocalTime().isAfter(LocalTime.of(23,58)))
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            if (db.queryForObject("select count(*) from generation_usage where request_id=?",Long.class,id)>0)
                throw new ResponseStatusException(HttpStatus.CONFLICT);
            long calls=db.queryForObject("select count(*) from generation_usage where user_id=? and utc_day=?",Long.class,owner,day);
            if (calls>=dayCount || used(day)+RESERVE>cap())
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            db.update("insert into generation_usage(request_id,user_id,pool,utc_day,model_name,tokens) values(?,?,?,?,?,?)",
                id,owner,pool,day,model,RESERVE);
        });
    }

    @PostMapping
    Map<String,Object> generate(@AuthenticationPrincipal UserAccountPrincipal user,@RequestBody Request task) {
        if (!available(user.userId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (!task.confirmed() || task.id()==null || task.scene()==null || !SCENES.containsKey(task.scene()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        reserve(user.userId(),task.id());
        try {
            var response=provider.call(model,SCENES.get(task.scene()),"publicSet");
            var usage=response.path("usage");
            var input=usage.path("input_tokens");
            var output=usage.path("output_tokens");
            if (!input.isIntegralNumber() || !output.isIntegralNumber() || input.asLong()<=0 || output.asLong()<0)
                throw new IllegalArgumentException();
            long tokens=Math.addExact(input.asLong(),output.asLong());
            db.update("update generation_usage set tokens=?,settled=true where request_id=?",tokens,task.id());
            return Map.of("lines",parse(response),"tokens",tokens);
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        }
    }

    private List<Map<String,String>> parse(JsonNode response) {
        if (!"completed".equals(response.path("status").asString(""))) throw new IllegalArgumentException();
        for (var msg:response.path("output")) for (var part:msg.path("content")) {
            if (!"output_text".equals(part.path("type").asString(""))) continue;
            var data=json.readTree(part.path("text").asString(""));
            var lines=data.path("lines");
            if (data.size()!=1 || !lines.isArray() || lines.size()!=3) throw new IllegalArgumentException();
            var result=new ArrayList<Map<String,String>>();
            var seen=new HashSet<String>();
            for (var line:lines) {
                var row=new HashMap<String,String>();
                for (String field:List.of("word","reading","meaning","notes")) {
                    var value=line.path(field);
                    if (!value.isString() || value.asString().isBlank() || value.asString().length()>500)
                        throw new IllegalArgumentException();
                    row.put(field,value.asString());
                }
                if (line.size()!=5 || !seen.add(row.get("word").strip())) throw new IllegalArgumentException();
                var chunks=line.path("chunks");
                if (!chunks.isArray() || chunks.size()<2 || chunks.size()>12) throw new IllegalArgumentException();
                var pieces=new ArrayList<String>();
                for (var chunk:chunks) {
                    if (!chunk.isString() || chunk.asString().isBlank() || chunk.asString().contains("｜"))
                        throw new IllegalArgumentException();
                    pieces.add(chunk.asString());
                }
                if (!String.join("",pieces).equals(row.get("word"))) throw new IllegalArgumentException();
                row.put("segmentation",String.join("｜",pieces));
                result.add(row);
            }
            return result;
        }
        throw new IllegalArgumentException();
    }
}
