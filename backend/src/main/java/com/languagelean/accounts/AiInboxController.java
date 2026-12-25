package com.languagelean.accounts;

import jakarta.servlet.http.HttpServletRequest;
import java.time.OffsetDateTime;
import java.text.Normalizer;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/** MCP writes only to the inbox. Website approval merges cards under the account lock. */
@RestController
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiInboxController {
    private final AiReadGateway gateway;
    private final MobileStudyController mobile;
    private final UserAccountRepository accounts;
    private final ObjectMapper json;
    private final JdbcTemplate db;

    AiInboxController(AiReadGateway gateway, MobileStudyController mobile, UserAccountRepository accounts, ObjectMapper json, JdbcTemplate db) {
        this.db=db;
        this.gateway=gateway;
        this.mobile=mobile;
        this.accounts=accounts;
        this.json=json;
    }

    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    private static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }

    private static String text(JsonNode node,int max) {
        if(!node.isString()) throw invalid();
        String value=node.asString();
        if(value.isBlank() || !value.equals(value.strip()) || value.length()>max
                || value.chars().anyMatch(Character::isISOControl)) throw invalid();
        return value;
    }

    private ObjectNode data(MobileStudyController.Snapshot snapshot) {
        // Keep initial values consistent with frontend Study.fresh(). Only called on acceptance.
        if(snapshot.payload()==null && snapshot.revision()==null) return (ObjectNode)json.readTree("""
            {"schemaVersion":"mobile-1","timezone":"Asia/Tokyo","decks":["我的词书"],
             "items":[],"reviews":[],"undos":[],"session":null,"limit":20,
             "quotas":{"words":30,"wordCards":60,"sentences":5,"sentenceCards":10},
             "retention":0.9,"speed":1}
            """);
        if(!(snapshot.payload() instanceof ObjectNode data) || !"mobile-1".equals(data.path("schemaVersion").asString(""))
                || (data.has("materials") && !data.path("materials").isArray())) throw conflict();
        return data;
    }

    private record Row(UUID id, String state, UUID knowledgeId, String proposal) {}
    private record Batch(UUID id,OffsetDateTime at) {}
    record Approval(UUID revision,List<UUID> selected) {}

    private List<Row> rows(UUID batch) {
        return db.query("select id,state,knowledge_id,proposal from ai_inbox_item where batch_id=? order by position_no",
            (r,n)->new Row(r.getObject(1,UUID.class),r.getString(2),r.getObject(3,UUID.class),r.getString(4)),batch);
    }

    private Map<String,Object> receipt(UUID batch) {
        return Map.of("batchId",batch,"status","SUBMITTED","itemIds",rows(batch).stream().map(Row::id).toList());
    }

    @PostMapping("/internal/ai/v1/inbox")
    @Transactional
    Map<String,Object> submit(HttpServletRequest req,@RequestBody JsonNode body) {
        var auth=gateway.check(req,"inbox:write");
        UUID owner=auth.owner().userId();
        var items=body.path("items");
        if(!body.isObject() || body.size()!=2 || !items.isArray() || items.isEmpty() || items.size()>100) throw invalid();
        String request=text(body.path("requestId"),36);
        try {
            if(!UUID.fromString(request).toString().equalsIgnoreCase(request)) throw invalid();
        } catch(IllegalArgumentException e) { throw invalid(); }
        for(var item:items) {
            if(!item.isObject() || item.size()!=(item.has("example")?5:4)
                || !Set.of("word","sentence").contains(text(item.path("kind"),8))) throw invalid();
            text(item.path("word"),500);
            text(item.path("reading"),1000);
            text(item.path("meaning"),500);
            if(item.has("example")) text(item.path("example"),1000);
        }
        String key=AccountSecrets.digest(auth.id()+"/"+request.toLowerCase(Locale.ROOT));
        accounts.lockById(owner).orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        gateway.check(req,"inbox:write");
        var canonical=new ArrayList<Map<String,String>>();
        for(var item:items) {
            var fields=new TreeMap<String,String>();
            for(String name:item.propertyNames()) fields.put(name,item.get(name).asString());
            canonical.add(fields);
        }
        String digest=AccountSecrets.digest(json.writeValueAsString(canonical));
        var replay=db.query("select id,content_digest from ai_inbox_batch where owner_id=? and request_key=?",
            (r,n)->{
                if(!digest.equals(r.getString(2))) throw conflict();
                return r.getObject(1,UUID.class);
            },owner,key);
        if(!replay.isEmpty()) return receipt(replay.getFirst());
        if(db.queryForObject("select count(*) from ai_inbox_batch where owner_id=? and decided_at is null",Long.class,owner)>=50)
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        UUID batch=UUID.randomUUID();
        db.update("insert into ai_inbox_batch(id,owner_id,request_key,content_digest) values(?,?,?,?)",batch,owner,key,digest);
        for(int i=0;i<items.size();i++)
            db.update("insert into ai_inbox_item(id,batch_id,position_no,proposal) values(?,?,?,?)",
                UUID.randomUUID(),batch,i,json.writeValueAsString(items.get(i)));
        return receipt(batch);
    }

    @GetMapping("/internal/ai/v1/inbox")
    @Transactional(readOnly=true)
    Map<String,Object> status(HttpServletRequest req,@RequestParam UUID batchId) {
        var auth=gateway.check(req,"inbox:read");
        return statusFor(auth.owner().userId(),batchId,auth.scopes().contains("knowledge:read"));
    }

    private Map<String,Object> statusFor(UUID owner,UUID batchId,boolean details) {
        var results=json.createArrayNode();
        db.query("""
            select i.id,i.state,i.knowledge_id from ai_inbox_item i join ai_inbox_batch b on b.id=i.batch_id
            where b.owner_id=? and b.id=? order by i.position_no
            """,(org.springframework.jdbc.core.RowCallbackHandler)r->{
                var row=results.addObject().put("itemId",r.getString(1)).put("state",r.getString(2));
                if(details && r.getString(3)!=null) row.put("knowledgeId",r.getString(3));
            },owner,batchId);
        if(results.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return Map.of("batchId",batchId,"state","PENDING".equals(results.get(0).get("state").asString())?"PENDING":"DECIDED","items",results);
    }

    @PostMapping("/api/v1/oauth/inbox")
    @Transactional(readOnly=true)
    Map<String,Object> pending(@AuthenticationPrincipal UserAccountPrincipal user,@RequestHeader("X-Learning-Account") UUID owner) {
        if(!owner.equals(user.userId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var snapshot=mobile.load(user);
        var batches=db.query("""
            select id,created_at from ai_inbox_batch where owner_id=? and decided_at is null
            order by created_at,id limit 1
            """,(r,n)->new Batch(r.getObject(1,UUID.class),r.getObject(2,OffsetDateTime.class)),owner);
        var list=json.createArrayNode();
        for(var batch:batches) {
            var out=list.addObject().put("eventId",batch.id().toString()).put("at",batch.at().toInstant().toString());
            var ids=out.putArray("itemIds");
            var items=out.putArray("items");
            for(var row:rows(batch.id())) {
                if(row.proposal()==null) throw conflict();
                ids.add(row.id().toString());
                items.add(json.readTree(row.proposal()));
            }
        }
        return Map.of("revision",snapshot.revision()==null?"":snapshot.revision().toString(),"batches",list,
            "count",db.queryForObject("select count(*) from ai_inbox_batch where owner_id=? and decided_at is null",Long.class,owner));
    }

    private static List<String> identity(JsonNode card) {
        return List.of("kind","word","reading","meaning").stream()
            .map(field->Normalizer.normalize(card.path(field).asString(""),Normalizer.Form.NFKC).strip()).toList();
    }

    @PostMapping("/api/v1/oauth/inbox/{batch}/decide")
    @Transactional
    Map<String,Object> decide(@AuthenticationPrincipal UserAccountPrincipal user,@RequestHeader("X-Learning-Account") UUID owner,
                              @PathVariable UUID batch,@RequestBody Approval approval) {
        if(!owner.equals(user.userId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if(approval.selected()==null || approval.selected().size()>100 || approval.selected().stream().anyMatch(Objects::isNull)) throw invalid();
        var selected=new TreeSet<>(approval.selected());
        if(selected.size()!=approval.selected().size()) throw invalid();
        var digest=AccountSecrets.digest(selected.toString());
        accounts.lockById(owner).orElseThrow(()->new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var previous=db.query("select decision_digest from ai_inbox_batch where owner_id=? and id=?",
            (r,n)->r.getString(1),owner,batch);
        if(previous.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(previous.getFirst()!=null) {
            if(!digest.equals(previous.getFirst())) throw conflict();
            return statusFor(owner,batch,true);
        }
        var entries=rows(batch);
        if(!entries.stream().map(Row::id).toList().containsAll(selected)) throw invalid();
        if(selected.isEmpty()) {
            db.update("update ai_inbox_item set state='IGNORED',proposal=null where batch_id=?",batch);
        } else {
            var snapshot=mobile.load(user);
            if(!Objects.equals(snapshot.revision(),approval.revision())) throw conflict();
            var payload=data(snapshot);
            if(!(payload.get("items") instanceof ArrayNode cards) || !(payload.get("decks") instanceof ArrayNode decks)) throw conflict();
            var known=new HashMap<List<String>,ObjectNode>();
            for(var card:cards) {
                if(!(card instanceof ObjectNode existing)) throw conflict();
                known.put(identity(card),existing);
            }
            boolean changed=false;
            for(var entry:entries) {
                String state="IGNORED";
                UUID knowledge=null;
                if(selected.contains(entry.id())) {
                    var proposed=(ObjectNode)json.readTree(entry.proposal());
                    var key=identity(proposed);
                    String deck="word".equals(key.getFirst())?"个人生词":"句子收藏";
                    var old=known.get(key);
                    if(old==null) {
                        knowledge=UUID.randomUUID();
                        proposed.put("id",knowledge.toString()).put("deck",deck).put("archived",false)
                            .put("notes","").put("source","MCP 插件").put("sourceId",entry.id().toString()).put("level","").put("tags","");
                        if(!proposed.has("example")) proposed.put("example","");
                        cards.add(proposed);
                        known.put(key,proposed);
                        state="ADDED";
                    } else if(old.path("archived").asBoolean(false)) state="ARCHIVED";
                    else {
                        knowledge=UUID.fromString(old.get("id").asString());
                        boolean linked=deck.equals(old.path("deck").asString(""));
                        for(var other:old.path("also")) if(deck.equals(other.asString(""))) linked=true;
                        state=linked?"EXISTING":"LINKED";
                        if(!linked) {
                            if(!old.has("also")) old.putArray("also");
                            ((ArrayNode)old.get("also")).add(deck);
                        }
                    }
                    if("ADDED".equals(state) || "LINKED".equals(state)) {
                        changed=true;
                        boolean exists=false;
                        for(var name:decks) if(deck.equals(name.asString(""))) exists=true;
                        if(!exists) {
                            decks.add(deck);
                            if(payload.get("bookRefs") instanceof ArrayNode refs)
                                refs.addObject().put("name",deck).put("key",UUID.randomUUID().toString());
                        }
                    }
                }
                db.update("update ai_inbox_item set state=?,knowledge_id=?,proposal=null where id=?",state,knowledge,entry.id());
            }
            if(changed) mobile.save(user,new MobileStudyController.Change(owner,snapshot.revision(),UUID.randomUUID(),payload));
        }
        db.update("update ai_inbox_batch set decision_digest=?,decided_at=current_timestamp where id=?",digest,batch);
        return statusFor(owner,batch,true);
    }
}
