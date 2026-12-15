package com.languagelean.accounts;

import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.HashMap;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 登录用户私有的新版学习同步，旧版 FSRS 与公开辞书不参与写入。 */
@RestController
@RequestMapping("/api/v1/learning/mobile")
class MobileStudyController {
    private final EntityManager db;
    private final UserAccountRepository accounts;
    private final ObjectMapper json;

    MobileStudyController(EntityManager db, UserAccountRepository accounts, ObjectMapper json) {
        this.db = db;
        this.accounts = accounts;
        this.json = json;
    }

    record Snapshot(UUID owner, UUID revision, JsonNode payload) {}
    record Change(UUID owner, UUID base, UUID revision, JsonNode payload) {}

    /** 从登录主体取得归属，禁止按请求参数读取其他人的学习记录。 */
    @GetMapping
    @Transactional(readOnly = true)
    public Snapshot load(@AuthenticationPrincipal UserAccountPrincipal principal) {
        UUID owner = principal.userId();
        var rows = db.createNativeQuery("select cast(revision as varchar(36)), payload from mobile_study where user_id = :owner")
            .setParameter("owner", owner).getResultList();
        if (rows.isEmpty()) return new Snapshot(owner, null, null);
        Object[] row = (Object[]) rows.getFirst();
        return new Snapshot(owner, UUID.fromString((String) row[0]), json.readTree((String) row[1]));
    }

    /** 同一用户串行比较基准版本。响应丢失时只确认完全相同的提交。 */
    @PostMapping
    @Transactional
    public UUID save(@AuthenticationPrincipal UserAccountPrincipal principal, @RequestBody Change change) {
        UUID owner = principal.userId();
        if (!owner.equals(change.owner())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        JsonNode data = change.payload();
        if (change.revision() == null || data == null || !"mobile-1".equals(data.path("schemaVersion").asString(""))
                || !data.path("items").isArray() || !data.path("decks").isArray())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String payload = json.writeValueAsString(data);
        if (payload.getBytes(StandardCharsets.UTF_8).length > 20 * 1024 * 1024)
            throw new ResponseStatusException(HttpStatus.valueOf(413));
        accounts.lockById(owner).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        Snapshot old = load(principal);
        if (change.revision().equals(old.revision()) && data.equals(old.payload())) return old.revision();
        if (!Objects.equals(old.revision(), change.base()) || change.revision().equals(old.revision()))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        var seen = new HashSet<String>();
        for (String key : new String[]{"reviews", "undos", "materials"}) {
            // 允许旧版快照无教材字段，但不能回传旧快照抹掉已同步的历史。
            if ("materials".equals(key) && !data.has(key)) {
                if (old.payload() != null && old.payload().path(key).size() > 0)
                    throw new ResponseStatusException(HttpStatus.CONFLICT);
                continue;
            }
            JsonNode events = data.path(key);
            if (!events.isArray()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            for (JsonNode event : events) {
                String id = event.path("eventId").asString("");
                if (id.isBlank() || !seen.add(id)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            }
            if (old.payload() != null) {
                int index = 0;
                for (JsonNode prior : old.payload().path(key))
                    if (!prior.equals(events.path(index++))) throw new ResponseStatusException(HttpStatus.CONFLICT);
            }
        }
        validateEpochs(old.payload(), data);
        String statement = old.revision() == null
            ? "insert into mobile_study(user_id, revision, payload) values (:owner, :revision, :payload)"
            : "update mobile_study set revision=:revision, payload=:payload where user_id=:owner";
        db.createNativeQuery(statement).setParameter("owner", owner).setParameter("revision", change.revision())
            .setParameter("payload", payload).executeUpdate();
        return change.revision();
    }

    /** 旧客户端不能截断重置历史。跨周期补传的事件必须同时标记为失效。 */
    private static void validateEpochs(JsonNode old, JsonNode data) {
        var histories = new HashMap<String, JsonNode>();
        for (JsonNode item : data.path("items")) {
            String id = item.path("id").asString("");
            if (item.has("resetHistory")) {
                var history = item.path("resetHistory");
                if (id.isBlank() || !history.isArray() || histories.put(id, history) != null)
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                var tokens = new HashSet<String>();
                for (JsonNode token : history) {
                    String value = token.asString("");
                    if (value.isBlank() || !tokens.add(value))
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
                }
            }
        }
        if (old != null) for (JsonNode item : old.path("items")) {
            if (!item.has("resetHistory")) continue;
            var current = histories.get(item.path("id").asString(""));
            int n = 0;
            for (JsonNode prior : item.path("resetHistory"))
                if (current == null || !prior.equals(current.path(n++)))
                    throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
        var removed = new HashSet<String>();
        for (JsonNode undo : data.path("undos")) removed.add(undo.path("target").asString(""));
        for (JsonNode review : data.path("reviews")) {
            if (removed.contains(review.path("eventId").asString(""))) continue;
            var history = histories.get(review.path("wordId").asString(""));
            String expected = history == null || history.size() == 0 ? "" : history.path(history.size()-1).asString("");
            if (!expected.equals(review.path("progressEpoch").asString("")))
                throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }
}
