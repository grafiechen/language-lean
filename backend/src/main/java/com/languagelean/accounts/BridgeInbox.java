package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

/** Append a proposal only. The learning client owns book membership and grading. */
@RestController
class BridgeInbox {
    record Card(String kind, String word, String reading, String meaning, String example) {}
    record Batch(UUID requestId, LocalDate date, String source, String book, int podcastMinutes, List<Card> items) {}
    record Receipt(UUID requestId, boolean replayed, int count) {}

    private final BridgeGrants grants;
    private final MobileStudyController mobile;
    private final ObjectMapper mapper;

    BridgeInbox(BridgeGrants grants, MobileStudyController mobile, ObjectMapper mapper) {
        this.grants = grants;
        this.mobile = mobile;
        this.mapper = mapper;
    }

    private static void require(boolean valid) {
        if (!valid) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
    }

    private static boolean text(String s, int max) {
        return s != null && !s.isBlank() && s.length() <= max && s.equals(s.strip())
                && s.chars().noneMatch(Character::isISOControl);
    }

    @PostMapping("/api/integration/v1/inbox")
    @Transactional
    Receipt submit(@RequestHeader(value="X-Learning-Grant", required=false) String grant,
                   @RequestBody Batch batch) {
        var owner = grants.resolveInbox(grant);
        require(batch.requestId != null && batch.requestId.version() == 4 && batch.requestId.variant() == 2
                && batch.date != null && text(batch.source, 150) && text(batch.book, 80)
                && batch.podcastMinutes >= 0 && batch.podcastMinutes <= 1440
                && batch.items != null && batch.items.size() <= 100
                && (!batch.items.isEmpty() || batch.podcastMinutes > 0));
        for (var card : batch.items) {
            require(card != null && ("word".equals(card.kind) || "sentence".equals(card.kind))
                    && text(card.word, 500) && text(card.meaning, 500) && text(card.reading, 1000)
                    && (card.example == null || card.example.isEmpty() || text(card.example, 1000)));
        }
        var snapshot = mobile.load(owner);
        if (!(snapshot.payload() instanceof ObjectNode payload)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        require(!batch.date.isAfter(LocalDate.now(ZoneId.of(payload.path("timezone").asString("Asia/Tokyo")))));
        ObjectNode event = mapper.createObjectNode();
        event.put("eventId", batch.requestId.toString());
        event.put("type", "bridge-batch-1");
        event.set("batch", mapper.valueToTree(batch));
        Set<String> pending = new HashSet<>();
        for (var row : payload.path("materials")) {
            String id = row.path("eventId").asString("");
            if (id.equals(batch.requestId.toString())) {
                if (!row.equals(event)) throw new ResponseStatusException(HttpStatus.CONFLICT);
                return new Receipt(batch.requestId, true, batch.items.size());
            }
            if ("bridge-batch-1".equals(row.path("type").asString(""))) pending.add(id);
            if ("bridge-decision-1".equals(row.path("type").asString(""))) pending.remove(row.path("target").asString(""));
        }
        if (pending.size() >= 50) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        if (!payload.has("materials")) payload.putArray("materials");
        if (!(payload.path("materials") instanceof tools.jackson.databind.node.ArrayNode events))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        events.add(event);
        mobile.save(owner, new MobileStudyController.Change(owner.userId(), snapshot.revision(), UUID.randomUUID(), payload));
        return new Receipt(batch.requestId, false, batch.items.size());
    }

    static long minutes(JsonNode data, LocalDate from, LocalDate to) {
        Map<String,JsonNode> batches = new HashMap<>();
        long total = 0;
        for (var row : data.path("materials")) {
            String type = row.path("type").asString("");
            if ("bridge-batch-1".equals(type)) batches.put(row.path("eventId").asString(""), row.path("batch"));
            if (!"bridge-decision-1".equals(type)) continue;
            var batch = batches.remove(row.path("target").asString(""));
            if (batch == null || !row.path("accepted").asBoolean(false)) continue;
            String date = batch.path("date").asString("");
            if (date.compareTo(from.toString()) >= 0 && date.compareTo(to.toString()) <= 0)
                total += batch.path("podcastMinutes").asInt(0);
        }
        return total;
    }
}
