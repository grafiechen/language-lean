package com.languagelean.accounts;

import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.*;
import tools.jackson.databind.node.ObjectNode;
import static com.languagelean.accounts.AiLearningFields.*;

@RestController
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiSubmissionController {
    private final AiReadGateway gateway;
    private final AiLearningController learning;
    private final AiInboxController inbox;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final AiEventService events;
    private final AiAttemptEvidence evidence;

    AiSubmissionController(AiReadGateway gateway,AiLearningController learning,AiInboxController inbox,
            JdbcTemplate db,ObjectMapper json,TransactionTemplate tx,AiEventService events,AiAttemptEvidence evidence) {
        this.evidence=evidence;
        this.gateway=gateway;
        this.learning=learning;
        this.inbox=inbox;
        this.db=db;
        this.json=json;
        this.tx=tx;
        this.events=events;
    }

    private record Batch(UUID id,UUID session,int version,String fingerprint) {}

    private Batch find(String connection,UUID request) {
        var rows=db.query("select * from ai_submission where connection_id=? and request_id=?",
            (r,n)->new Batch(r.getObject("id",UUID.class),r.getObject("session_id",UUID.class),
                r.getInt("session_version"),r.getString("fingerprint")),connection,request);
        return rows.isEmpty()?null:rows.getFirst();
    }

    private JsonNode canonical(JsonNode value) {
        if(value.isObject()) {
            var out=json.createObjectNode();
            for(String name:new TreeSet<>(value.propertyNames())) out.set(name,canonical(value.get(name)));
            return out;
        }
        if(value.isArray()) {
            var out=json.createArrayNode();
            for(var entry:value) out.add(canonical(entry));
            return out;
        }
        return value;
    }

    private void validate(ObjectNode body) {
        if(!body.propertyNames().equals(Set.of("op","requestId","sessionId","version","groups"))
                || json.writeValueAsBytes(body).length>131072) throw bad();
        id(body,"sessionId");
        number(body.path("version"),1,Integer.MAX_VALUE-20);
        var groups=body.path("groups");
        if(!groups.isArray() || groups.isEmpty() || groups.size()>20) throw bad();
        var keys=new HashSet<String>();
        var ids=new HashSet<UUID>();
        int total=0;
        for(var g:groups) {
            if(!g.isObject() || !g.propertyNames().equals(Set.of("groupId","kind","eventId","data"))) throw bad();
            String key=text(g.path("groupId"),64);
            if(!key.equals(g.get("groupId").asString()) || !key.matches("[a-zA-Z0-9_-]+") || !keys.add(key) || !ids.add(id(g,"eventId"))) throw bad();
            var data=g.path("data");
            if(!data.isObject()) throw bad();
            Set<String> fields=switch(g.path("kind").asString("")) {
                case "activity" -> Set.of("type","date","minutes","note","resourceId","completedStages","version");
                case "task" -> Set.of("planId","taskId","state","reason","version");
                case "inbox" -> Set.of("items");
                case "reference" -> Set.of("attemptId");
                case "assessment" -> Set.of("attemptId","advice");
                default -> throw bad();
            };
            if(!fields.containsAll(data.propertyNames())) throw bad();
            for(String field:data.propertyNames()) {
                var value=data.get(field);
                if(field.equals("items")) {
                    if(!value.isArray() || value.isEmpty()) throw bad();
                    total+=value.size()-1;
                    for(var card:value) {
                        if(!card.isObject() || !Set.of("word","kind","meaning","reading","example").containsAll(card.propertyNames())) throw bad();
                        for(var v:card) if(!v.isString()) throw bad();
                    }
                } else if(field.equals("completedStages")) {
                    if(!value.isArray()) throw bad();
                    for(var stage:value) if(!stage.isString()) throw bad();
                } else if(!value.isString() && !value.isIntegralNumber()) throw bad();
            }
            if(++total>100) throw bad();
        }
    }

    private AiReadGateway.Access lock(HttpServletRequest req,UUID owner) {
        db.queryForObject("select id from user_account where id=? for update",UUID.class,owner);
        var access=gateway.check(req,"sessions:read");
        if(!access.owner().userId().equals(owner) || !access.scopes().contains("sessions:write"))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return access;
    }

    @PostMapping("/internal/ai/v1/submission")
    Object execute(HttpServletRequest req,@RequestBody ObjectNode body) {
        var access=gateway.check(req,"sessions:read");
        UUID owner=access.owner().userId(),request=id(body,"requestId");
        String op=text(body.path("op"),16);
        if(op.equals("batchSubmit")) {
            validate(body);
            tx.executeWithoutResult(status->{
                var auth=lock(req,owner);
                var previous=find(auth.id(),request);
                String fingerprint=events.fingerprint(owner,"submission",json.writeValueAsString(canonical(body)));
                if(previous!=null) {
                    if(!previous.fingerprint.equals(fingerprint)) throw conflict();
                    return;
                }
                UUID session=id(body,"sessionId"),batch=UUID.randomUUID();
                int version=body.get("version").asInt();
                if(db.queryForObject("""
                    select count(*) from ai_study_session where owner_id=? and id=? and version=? and state='ACTIVE'
                    """,Integer.class,owner,session,version)!=1) throw conflict();
                db.update("""
                    insert into ai_submission(id,owner_id,connection_id,request_id,session_id,session_version,fingerprint)
                    values(?,?,?,?,?,?,?)
                    """,batch,owner,auth.id(),request,session,version,fingerprint);
                int index=0;
                for(var g:body.get("groups")) db.update("""
                    insert into ai_submission_group(id,submission_id,position_no,group_key,event_id) values(?,?,?,?,?)
                    """,UUID.randomUUID(),batch,index++,g.get("groupId").asString(),id(g,"eventId"));
            });
            for(var group:body.get("groups")) {
                try {
                    tx.executeWithoutResult(status->process(req,owner,request,group,null));
                } catch(ResponseStatusException e) {
                    int code=e.getStatusCode().value();
                    if(code==401 || code>=500) throw e;
                    tx.executeWithoutResult(status->process(req,owner,request,group,code));
                }
            }
        } else if(!op.equals("batchGet") || body.size()!=2) throw bad();
        return tx.execute(status->{
            var auth=lock(req,owner);
            Batch batch=find(auth.id(),request);
            var out=json.createObjectNode().put("requestId",request.toString());
            var results=out.putArray("groups");
            if(batch==null) return out.put("status","NOT_RECORDED");
            var rows=db.queryForList("select group_key,result_json from ai_submission_group where submission_id=? order by position_no",batch.id);
            int failures=0,pending=0;
            for(var row:rows) {
                if(row.get("result_json")==null) {
                    pending++;
                    results.addObject().put("groupId",row.get("group_key").toString()).put("status","PENDING");
                } else {
                    var item=json.readTree(row.get("result_json").toString());
                    if(item.has("code")) failures++;
                    results.add(item);
                }
            }
            return out.put("sessionVersion",batch.version).put("status",pending>0?"PROCESSING":
                failures==0?"SAVED":failures==rows.size()?"FAILED":"PARTIAL");
        });
    }

    // Each group commits with its own receipt. The account lock serializes concurrent retries.
    private void process(HttpServletRequest req,UUID owner,UUID request,JsonNode group,Integer error) {
        var auth=lock(req,owner);
        var batch=find(auth.id(),request);
        if(batch==null) throw missing();
        String key=group.get("groupId").asString();
        var ids=db.queryForList("""
            select id from ai_submission_group where submission_id=? and group_key=? and result_json is null
            """,UUID.class,batch.id,key);
        if(ids.isEmpty()) return;
        var result=json.createObjectNode().put("groupId",key);
        if(error!=null) {
            result.put("status","FAILED").put("code",switch(error) {
                case 403 -> "MISSING_SCOPE";
                case 404 -> "NOT_FOUND";
                case 409 -> "CONFLICT";
                case 429 -> "LIMIT";
                default -> "INVALID_ARGUMENT";
            });
        } else {
            String kind=group.get("kind").asString();
            var data=(ObjectNode)group.get("data").deepCopy();
            UUID event=id(group,"eventId");
            var scopes=auth.scopes();
            boolean allowed=switch(kind) {
                case "activity" -> scopes.contains("activities:write")
                    && (!data.has("resourceId") || scopes.contains("resources:read"))
                    && (!data.has("completedStages") || scopes.contains("resources:write"));
                case "task" -> scopes.containsAll(Set.of("plans:read","plans:write"));
                case "reference" -> scopes.contains("practice:read");
                case "assessment" -> scopes.containsAll(Set.of("practice:read","assessment:write"));
                case "inbox" -> scopes.contains("inbox:write");
                default -> false;
            };
            if(!allowed) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
            String digest=events.fingerprint(owner,"batch-"+kind,json.writeValueAsString(canonical(data)));
            var previous=db.queryForList("""
                select session_id,fingerprint,result_id from ai_submission_event
                where owner_id=? and kind=? and event_id=?
                """,owner,kind,event);
            if(!previous.isEmpty()) {
                if(kind.equals("reference") || kind.equals("assessment"))
                    evidence.requireAnswered(owner,id(data,"attemptId"));
                var row=previous.getFirst();
                if(!batch.session.equals(row.get("session_id")) || !digest.equals(row.get("fingerprint"))) throw conflict();
                result.put("status",kind.equals("inbox")?"SUBMITTED":"SAVED").put("reused",true);
                if(!kind.equals("inbox") || scopes.contains("inbox:read"))
                    result.put("id",row.get("result_id").toString());
                db.update("update ai_submission_group set result_json=? where id=?",json.writeValueAsString(result),ids.getFirst());
                return;
            }
            data.put("requestId",ids.getFirst().toString());
            if(kind.equals("activity")) {
                data.put("op",kind).put("eventId",event.toString()).put("sessionId",batch.session.toString())
                    .put("sessionVersion",batch.version);
                var saved=(ObjectNode)learning.execute(req,data);
                if(saved.path("sessionVersion").asInt()!=batch.version+1) throw conflict();
                result.put("status","SAVED").put("id",event.toString());
            } else {
                if(db.update("""
                    update ai_study_session set version=version+1,updated_at=current_timestamp
                    where owner_id=? and id=? and version=? and state='ACTIVE'
                    """,owner,batch.session,batch.version)!=1) throw conflict();
                if(kind.equals("inbox")) {
                    var receipt=inbox.submit(req,data);
                    result.put("status","SUBMITTED").put("id",receipt.get("batchId").toString());
                } else if(kind.equals("reference")) {
                    UUID attempt=id(data,"attemptId");
                    evidence.link(owner,batch.session,attempt,batch.version+1);
                    result.put("status","SAVED").put("id",attempt.toString());
                } else if(kind.equals("assessment")) {
                    var saved=(ObjectNode)learning.execute(req,data.put("op","assess"));
                    result.put("status","SAVED").put("id",saved.get("id").asString());
                } else {
                    if(db.queryForObject("select count(*) from ai_study_session where id=? and owner_id=? and plan_id=?",
                        Integer.class,batch.session,owner,id(data,"planId"))!=1) throw conflict();
                    var saved=(ObjectNode)learning.execute(req,data.put("op","task"));
                    result.put("status","SAVED").put("id",saved.get("id").asString());
                }
            }
            db.update("""
                insert into ai_submission_event(owner_id,session_id,kind,event_id,fingerprint,result_id)
                values(?,?,?,?,?,?)
                """,owner,batch.session,kind,event,digest,id(result,"id"));
            db.update("update ai_submission set session_version=session_version+1 where id=?",batch.id);
        }
        db.update("update ai_submission_group set result_json=? where id=?",json.writeValueAsString(result),ids.getFirst());
    }
}
