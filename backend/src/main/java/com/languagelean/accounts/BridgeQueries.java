package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/integration/v1")
class BridgeQueries {
    private final BridgeGrants grants;
    private final MobileStudyController mobile;
    private static final Set<String> MODES = Set.of("meaning","kana","reading","listening","recall",
            "translate","compose","audio","shadow","puzzle","cloze");

    BridgeQueries(BridgeGrants grants, MobileStudyController mobile) {
        this.grants = grants;
        this.mobile = mobile;
    }

    private MobileStudyController.Snapshot snapshot(UserAccountPrincipal principal) {
        var s = mobile.load(principal);
        if (s.payload() == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (!"mobile-1".equals(s.payload().path("schemaVersion").asString("")))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        return s;
    }

    private static List<JsonNode> active(JsonNode data) {
        Set<String> removed = new HashSet<>();
        for (var u : data.path("undos")) removed.add(u.path("target").asString(""));
        List<JsonNode> result = new ArrayList<>();
        for (var r : data.path("reviews"))
            if (!removed.contains(r.path("eventId").asString(""))) result.add(r);
        return result;
    }

    record Book(String key, String name, int total, int studied) {}

    @GetMapping("/books")
    Map<String,Object> books(@RequestHeader(value="X-Learning-Grant", required=false) String grant) {
        return booksFor(grants.resolve(grant));
    }

    Map<String,Object> booksFor(UserAccountPrincipal principal) {
        var s = snapshot(principal);
        var data = s.payload();
        Set<String> learned = new HashSet<>();
        for (var r : active(data)) learned.add(r.path("wordId").asString(""));
        var keys = new HashMap<String,String>();
        for (var ref : data.path("bookRefs"))
            keys.put(ref.path("name").asString(""), ref.path("key").asString(""));
        var books = new LinkedHashMap<String, Book>();
        for (var deck : data.path("decks")) {
            String name = deck.asString("");
            books.put(name, new Book(keys.getOrDefault(name, "legacy/" + name), name, 0, 0));
        }
        for (var item : data.path("items")) {
            if (item.path("archived").asBoolean(false)) continue;
            var names = new HashSet<String>();
            names.add(item.path("deck").asString(""));
            for (var other : item.path("also")) names.add(other.asString(""));
            int studied = learned.contains(item.path("id").asString("")) ? 1 : 0;
            for (String name : names) books.computeIfPresent(name, (k,b) ->
                    new Book(b.key, k, b.total + 1, b.studied + studied));
        }
        return Map.of("revision", s.revision(), "books", books.values());
    }

    @GetMapping("/stats")
    Map<String,Object> stats(@RequestHeader(value="X-Learning-Grant", required=false) String grant,
                             @RequestParam LocalDate from, @RequestParam LocalDate to) {
        return statsFor(grants.resolve(grant), from, to);
    }

    Map<String,Object> statsFor(UserAccountPrincipal principal, LocalDate from, LocalDate to) {
        var s = snapshot(principal);
        var data = s.payload();
        var now = Instant.now();
        try {
            var zone = ZoneId.of(data.path("timezone").asString("Asia/Tokyo"));
            if (from.isAfter(to) || to.isAfter(now.atZone(zone).toLocalDate()))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            Set<LocalDate> days = new HashSet<>();
            Set<String> items = new HashSet<>();
            Map<String,Integer> byMode = new TreeMap<>();
            int[] ratings = new int[4];
            long ms = 0;
            for (var row : active(data)) {
                var instant = Instant.parse(row.path("reviewedAt").asString(""));
                var date = instant.atZone(zone).toLocalDate();
                if (instant.isAfter(now) || date.isBefore(from) || date.isAfter(to)) continue;
                var mode = row.path("mode").asString("");
                int rating = row.path("rating").asInt(0);
                if (!MODES.contains(mode) || rating < 1 || rating > 4)
                    throw new ResponseStatusException(HttpStatus.CONFLICT);
                days.add(date);
                items.add(row.path("wordId").asString(""));
                byMode.merge(mode, 1, Integer::sum);
                ratings[rating-1]++;
                ms += row.path("durationMs").asLong(0);
            }
            Map<String,Object> summary = new LinkedHashMap<>(Map.of("revision", s.revision(), "timezone", zone.getId(), "from", from, "to", to,
                    "days", days.size(), "events", Arrays.stream(ratings).sum(), "items", items.size(),
                    "responseMs", ms, "ratings", ratings, "byMode", byMode));
            summary.put("externalPodcastMinutes", BridgeInbox.minutes(data, from, to));
            return summary;
        } catch (DateTimeException invalid) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }
}
