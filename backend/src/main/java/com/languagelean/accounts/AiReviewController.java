package com.languagelean.accounts;

import jakarta.servlet.http.HttpServletRequest;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

/** Read the existing self-rating log. Never schedule or return answers. */
@RestController
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
@RequestMapping("/internal/ai/v1/reviews")
@Transactional(readOnly=true)
class AiReviewController {
    private static final Set<String> WORD=Set.of("meaning","kana","reading","listening","recall");
    private static final Set<String> SENTENCE=Set.of("translate","compose","audio","shadow","puzzle","cloze");
    private final MobileStudyController mobile;
    private final AiReadGateway gateway;

    AiReviewController(MobileStudyController mobile,AiReadGateway gateway) {
        this.mobile=mobile;
        this.gateway=gateway;
    }

    record Key(String id,String mode) {}
    record Event(String id,String mode,Instant at,int rating,Instant dueAt) {}
    record Due(String id,String mode,Instant dueAt) {}
    record Snapshot(UUID revision,Map<String,JsonNode> items,List<Event> events) {}

    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    private static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }
    private static boolean known(String mode) { return WORD.contains(mode) || SENTENCE.contains(mode); }

    private Snapshot load(HttpServletRequest req,UUID revision,int offset,int limit,String mode) {
        var owner=gateway.check(req,"reviews:read").owner();
        if(offset<0 || limit<1 || limit>50 || (offset>0 && revision==null) || (mode!=null && !known(mode))) throw invalid();
        var snapshot=mobile.load(owner);
        var data=snapshot.payload();
        if(data==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if((revision!=null && !revision.equals(snapshot.revision())) || !"mobile-1".equals(data.path("schemaVersion").asString(""))
                || !data.path("items").isArray() || !data.path("reviews").isArray() || !data.path("undos").isArray()) throw conflict();
        var items=new HashMap<String,JsonNode>();
        for(var item:data.path("items")) items.put(item.path("id").asString(""),item);
        var removed=new HashSet<String>();
        for(var u:data.path("undos")) removed.add(u.path("target").asString(""));
        var events=new ArrayList<Event>();
        for(var row:data.path("reviews")) {
            String current=row.path("mode").asString("");
            String id=row.path("wordId").asString("");
            var item=items.get(id);
            if(item==null || item.path("archived").asBoolean(false) || removed.contains(row.path("eventId").asString(""))
                    || (mode!=null && !mode.equals(current))) continue;
            var resets=item.path("resetHistory");
            if(resets.size()>0 && !resets.path(resets.size()-1).asString("").equals(row.path("progressEpoch").asString(""))) continue;
            int rating=row.path("rating").asInt(0);
            if(!known(current) || rating<1 || rating>4) throw conflict();
            try {
                events.add(new Event(id,current,Instant.parse(row.path("reviewedAt").asString("")),rating,
                    Instant.parse(row.path("after").path("due").asString(""))));
            } catch(DateTimeParseException e) { throw conflict(); }
        }
        events.sort(Comparator.comparing(Event::at));
        return new Snapshot(snapshot.revision(),items,events);
    }

    private static boolean eligible(JsonNode item,String mode) {
        if(item.path("meaning").asString("").isBlank()) return false;
        for(var disabled:item.path("disabledModes")) if(mode.equals(disabled.asString(""))) return false;
        if(!(WORD.contains(mode)?"word":"sentence").equals(item.path("kind").asString(""))) return false;
        String kana=item.path("reading").asString("").strip();
        if(mode.equals("reading")) return !kana.isEmpty();
        if(mode.equals("kana")) return kana.matches("(?U)[ぁ-ゖァ-ヺー・\\s]+");
        return true;
    }

    @GetMapping("/due")
    Map<String,Object> due(HttpServletRequest req,@RequestParam(required=false) String mode,
            @RequestParam(required=false) UUID revision,@RequestParam(required=false) Instant asOf,
            @RequestParam(defaultValue="0") int offset,@RequestParam(defaultValue="20") int limit) {
        var snapshot=load(req,revision,offset,limit,mode);
        Instant now=Instant.now();
        if((offset>0 && asOf==null) || (asOf!=null && asOf.isAfter(now))) throw invalid();
        Instant cutoff=asOf==null?now:asOf;
        var latest=new HashMap<Key,Event>();
        for(var event:snapshot.events()) if(!event.at().isAfter(cutoff))
            latest.put(new Key(event.id(),event.mode()),event);
        var cards=latest.values().stream().filter(e->!e.dueAt().isAfter(cutoff) && eligible(snapshot.items().get(e.id()),e.mode()))
            .map(e->new Due(e.id(),e.mode(),e.dueAt()))
            .sorted(Comparator.comparing(Due::dueAt).thenComparing(Due::id).thenComparing(Due::mode)).toList();
        return Map.of("cards",cards.stream().skip(offset).limit(limit).toList(),"revision",snapshot.revision(),
            "total",cards.size(),"hasMore",(long)offset+limit<cards.size(),"asOf",cutoff);
    }

    @GetMapping("/history")
    Map<String,Object> history(HttpServletRequest req,@RequestParam UUID id,@RequestParam(required=false) String mode,
            @RequestParam(required=false) UUID revision,@RequestParam(defaultValue="0") int offset,
            @RequestParam(defaultValue="20") int limit) {
        var snapshot=load(req,revision,offset,limit,mode);
        var events=snapshot.events().reversed().stream().filter(e->e.id().equals(id.toString())).toList();
        return Map.of("events",events.stream().skip(offset).limit(limit).toList(),"revision",snapshot.revision(),
            "total",events.size(),"hasMore",(long)offset+limit<events.size());
    }
}
