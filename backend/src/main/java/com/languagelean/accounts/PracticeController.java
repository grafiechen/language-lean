package com.languagelean.accounts;

import java.math.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 单人部署的可选文字练习。调用前提交预算预留，网络请求期间不持有数据库锁。 */
@RestController
@RequestMapping("/api/v1/practice")
class PracticeController {
    private final PracticeProvider provider;
    private final ObjectMapper json;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final UserAccountRepository accounts;
    private final AtomicBoolean running = new AtomicBoolean();

    @Value("${LL_AI_ENABLED:false}") boolean enabled;
    @Value("${LL_AI_USER:}") String allowed;
    @Value("${LL_AI_MODEL:}") String model;
    @Value("${LL_AI_INPUT_PRICE:0}") BigDecimal inputPrice;
    @Value("${LL_AI_OUTPUT_PRICE:0}") BigDecimal outputPrice;
    @Value("${LL_AI_DAY_USD:0}") BigDecimal daily;
    @Value("${LL_AI_MONTH_USD:0}") BigDecimal monthly;
    @Value("${LL_AI_DAY_COUNT:20}") int dayCount;
    @Value("${LL_AI_MONTH_COUNT:200}") int monthCount;

    PracticeController(PracticeProvider provider, ObjectMapper json, JdbcTemplate db, TransactionTemplate tx, UserAccountRepository accounts) {
        this.provider=provider; this.json=json; this.db=db; this.tx=tx; this.accounts=accounts;
    }

    record Task(UUID id, String topic, String answer, boolean confirmed, String action) {
        Task(UUID id, String topic, String answer, boolean confirmed) {
            this(id, topic, answer, confirmed, null);
        }
    }
    record Spent(long calls, BigDecimal usd) {}
    record Result(JsonNode content, int input, int output, BigDecimal usd) {}

    private boolean available(UUID owner) {
        return enabled && owner.toString().equals(allowed) && provider.ready() && !model.isBlank() && model.length()<=160
            && inputPrice.signum()>0 && outputPrice.signum()>0 && daily.signum()>0 && monthly.signum()>0;
    }

    private LocalDate today() { return LocalDate.now(ZoneId.of("Asia/Tokyo")); }

    private Spent spent(UUID owner, LocalDate since) {
        return db.queryForObject("select count(*), coalesce(sum(estimated_usd),0) from practice_usage where user_id=? and study_day>=?",
            (rs,n)->new Spent(rs.getLong(1),rs.getBigDecimal(2)),owner,since);
    }

    /** 价格为美元每百万 token，按非缓存上限保守估算。 */
    private BigDecimal price(int in, int out) {
        return inputPrice.multiply(BigDecimal.valueOf(in)).add(outputPrice.multiply(BigDecimal.valueOf(out)))
            .movePointLeft(6).setScale(10,RoundingMode.UP);
    }

    @GetMapping
    Map<String,Object> info(@AuthenticationPrincipal UserAccountPrincipal user) {
        UUID owner=user.userId();
        if (!available(owner)) return Map.of("enabled",false);
        var day=today();
        return Map.of("enabled",true,"model",model,"reserve",price(8192,2048),
            "today",spent(owner,day),"month",spent(owner,day.withDayOfMonth(1)),"daily",daily,"monthly",monthly);
    }

    /** 同账户按行锁串行预留。未知结果保留占用，重复 ID 不再向外请求。 */
    private void reserve(UUID owner, UUID id) {
        tx.executeWithoutResult(status -> {
            accounts.lockById(owner).orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED));
            if (db.queryForObject("select count(*) from practice_usage where user_id=? and request_id=?",Long.class,owner,id)>0)
                throw new ResponseStatusException(HttpStatus.CONFLICT);
            var day=today();
            var d=spent(owner,day);
            var m=spent(owner,day.withDayOfMonth(1));
            var cost=price(8192,2048);
            if (d.calls()>=dayCount || m.calls()>=monthCount || d.usd().add(cost).compareTo(daily)>0 || m.usd().add(cost).compareTo(monthly)>0)
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
            db.update("insert into practice_usage(user_id,request_id,study_day,model_name,input_price,output_price,estimated_usd) values(?,?,?,?,?,?,?)",
                owner,id,day,model,inputPrice,outputPrice,cost);
        });
    }

    @PostMapping
    Result practice(@AuthenticationPrincipal UserAccountPrincipal user, @RequestBody Task task) {
        UUID owner=user.userId();
        if (!available(owner)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (task.id()==null || !task.confirmed() || task.topic()==null || task.topic().isBlank() || task.topic().length()>500
            || task.answer()==null || task.answer().length()>("dialogueReview".equals(task.action())?1600:800)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String action = task.action()==null ? (task.answer().isBlank() ? "questions" : "grade") : task.action();
        if (!List.of("questions","grade","scene","dialogue","dialogueReview","split").contains(action)
                || (List.of("grade","dialogueReview").contains(action) != !task.answer().isBlank()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (!running.compareAndSet(false,true)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        try {
            reserve(owner,task.id());
            var response=provider.call(model,json.writeValueAsString(Map.of("topic",task.topic(),"answer",task.answer())),action);
            var usage=response.path("usage");
            int in=usage.path("input_tokens").asInt(-1),out=usage.path("output_tokens").asInt(-1);
            if (in<=0 || out<0) throw new IllegalArgumentException();
            var cost=price(in,out);
            db.update("update practice_usage set input_tokens=?,output_tokens=?,estimated_usd=? where user_id=? and request_id=?",
                in,out,cost,owner,task.id());
            return new Result(parse(response,action,task.topic()),in,out,cost);
        } catch (ResponseStatusException ex) { throw ex; }
        catch (Exception ex) {
            if(ex instanceof InterruptedException) Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        } finally { running.set(false); }
    }

    /** 二次验证模型结果，不接受工具调用、截断结果及未知属性。 */
    private JsonNode parse(JsonNode response, String action, String topic) {
        if ("completed".equals(response.path("status").asString("")))
            for (var msg : response.path("output")) for (var part : msg.path("content")) {
                if (!"output_text".equals(part.path("type").asString(""))) continue;
                var value=json.readTree(part.path("text").asString(""));
                if (!value.isObject()) break;
                if ("split".equals(action) && value.size()==1 && value.path("parts").isArray()) {
                    StringBuilder joined = new StringBuilder();
                    // 位置由已核验的原文推导，与浏览器一样使用 UTF-16 半开区间。
                    var segments = json.createArrayNode();
                    for (JsonNode piece : value.path("parts")) {
                        String surface = piece.path("text").asString("");
                        String role = piece.path("role").asString("");
                        String difficulty = piece.path("difficulty").asString("");
                        if (piece.size()!=3 || !piece.path("text").isString() || surface.isBlank() || surface.contains("｜")
                            || !piece.path("role").isString() || role.isBlank() || role.length()>200
                            || !List.of("basic","standard","advanced").contains(difficulty)
                            || Character.isLowSurrogate(surface.charAt(0)) || Character.isHighSurrogate(surface.charAt(surface.length()-1)))
                            throw new IllegalArgumentException();
                        int start = joined.length();
                        joined.append(surface);
                        segments.addObject().put("text",surface).put("role",role).put("difficulty",difficulty)
                            .put("start",start).put("end",joined.length());
                    }
                    if (topic.contentEquals(joined) && segments.size()>=2 && segments.size()<=40)
                        return json.valueToTree(Map.of("parts", segments, "promptVersion","ja-split-1","model",model));
                }
                if (("scene".equals(action)||"dialogue".equals(action)) && value.size()==1 && value.path("lines").isArray()) {
                    var lines = value.path("lines");
                    if (lines.size()!=("scene".equals(action)?3:1)) throw new IllegalArgumentException();
                    for (JsonNode line : lines) {
                        if (line.size()!=4 || !List.of("word","reading","meaning","notes").stream()
                                .allMatch(k->line.path(k).isString() && !line.path(k).asString().isBlank() && line.path(k).asString().length()<=500))
                            throw new IllegalArgumentException();
                    }
                    return value;
                }
                if (List.of("grade","dialogueReview").contains(action) && value.size()==9 && List.of("正确","错误","部分正确","无法判断").contains(value.path("verdict").asString("")) &&
                    List.of("corrected","natural","kana","translation","errorType","grammar","explanation","retest").stream()
                    .allMatch(k->value.path(k).isString() && !value.path(k).asString().isBlank() && value.path(k).asString().length()<=1000)) return value;
                var qs=value.path("questions");
                if ("questions".equals(action) && value.size()==1 && qs.isArray() && qs.size()==5) {
                    for (var q:qs) if (!q.isString() || q.asString().isBlank() || q.asString().length()>500) throw new IllegalArgumentException();
                    return value;
                }
            }
        throw new IllegalArgumentException();
    }
}
