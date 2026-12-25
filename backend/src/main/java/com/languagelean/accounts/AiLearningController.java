package com.languagelean.accounts;

import jakarta.servlet.http.HttpServletRequest;
import java.time.*;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.*;
import tools.jackson.databind.node.ObjectNode;

/** Auxiliary records only. A new version never replaces an existing learning snapshot. */
@RestController
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiLearningController {
    private final AiReadGateway gateway;
    private final MobileStudyController mobile;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private static final Set<String> TYPES=Set.of("podcast","book","video","course","other");
    private static final Map<String,Set<String>> REQUIRED=Map.ofEntries(
        Map.entry("context",Set.of("learning:read")),
        Map.entry("receipt",Set.of("learning:read")),
        Map.entry("profile",Set.of("profile:read")),
        Map.entry("progress",Set.of("learning:read","plans:read")),
        Map.entry("plans",Set.of("plans:read")),
        Map.entry("savePlan",Set.of("plans:write")),
        Map.entry("task",Set.of("plans:read","plans:write")),
        Map.entry("resources",Set.of("resources:read")),
        Map.entry("createResource",Set.of("resources:write")),
        Map.entry("resource",Set.of("resources:read")),
        Map.entry("activity",Set.of("activities:write")),
        Map.entry("history",Set.of("activities:read")),
        Map.entry("assess",Set.of("assessment:write","practice:read")),
        Map.entry("assessments",Set.of("assessment:read","practice:read"))
    );
    private static final Set<String> WRITES=Set.of("savePlan","task","createResource","activity","assess");

    AiLearningController(AiReadGateway gateway,MobileStudyController mobile,JdbcTemplate db,ObjectMapper json) {
        this.gateway=gateway;
        this.mobile=mobile;
        this.db=db;
        this.json=json;
    }

    private static ResponseStatusException bad() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    private static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }
    private static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND); }
    private static String text(JsonNode node,int max) {
        if(!node.isString()) throw bad();
        String s=node.asString().strip();
        if(s.isBlank() || s.length()>max || s.chars().anyMatch(Character::isISOControl)) throw bad();
        return s;
    }
    private static UUID id(JsonNode node,String name) {
        try {return UUID.fromString(text(node.path(name),36));}
        catch(IllegalArgumentException e){throw bad();}
    }
    private static LocalDate day(JsonNode node,String name) {
        try {return LocalDate.parse(text(node.path(name),10));}
        catch(DateTimeException e){throw bad();}
    }
    private static int number(JsonNode node,int min,int max) {
        if(!node.isIntegralNumber() || node.asLong()<min || node.asLong()>max) throw bad();
        return node.asInt();
    }
    private static String choice(JsonNode node,Set<String> choices) {
        String value=text(node,32);
        if(!choices.contains(value)) throw bad();
        return value;
    }
    private static int offset(JsonNode body) {
        return body.has("offset")?number(body.path("offset"),0,1000000):0;
    }

    @PostMapping("/internal/ai/v1/learning")
    @Transactional
    Object execute(HttpServletRequest request,@RequestBody ObjectNode body) {
        String op=text(body.path("op"),32);
        var scopes=REQUIRED.get(op);
        if(scopes==null) throw bad();
        var access=gateway.check(request,null);
        var owner=access.owner().userId();
        var denied=new ResponseStatusException(HttpStatus.FORBIDDEN);
        if(!access.scopes().containsAll(scopes)) throw denied;
        Set<String> fields=switch(op) {
            case "profile" -> Set.of("op");
            case "context" -> Set.of("op","scenario","date","offset");
            case "receipt" -> Set.of("op","requestId");
            case "plans" -> Set.of("op","planId","offset");
            case "resources","assessments" -> Set.of("op","offset");
            case "resource" -> Set.of("op","resourceId");
            case "progress" -> Set.of("op","planId");
            case "history" -> Set.of("op","from","to","offset");
            case "savePlan" -> Set.of("op","requestId","title","date","tasks");
            case "createResource" -> Set.of("op","requestId","title","type","stages");
            case "task" -> Set.of("op","requestId","planId","taskId","version","state","reason");
            case "activity" -> Set.of("op","requestId","eventId","date","type","minutes","note",
                "resourceId","completedStages","version");
            case "assess" -> Set.of("op","requestId","attemptId","advice");
            default -> throw bad();
        };
        if(!fields.containsAll(body.propertyNames())) throw bad();
        if(op.equals("activity") && body.has("resourceId") && !access.scopes().contains("resources:read")) throw denied;
        if(op.equals("activity") && body.has("completedStages") && !access.scopes().contains("resources:write")) throw denied;
        if(!WRITES.contains(op)) return switch(op) {
            case "context" -> context(access,body);
            case "receipt" -> {
                UUID requestId=id(body,"requestId");
                var rows=db.query("select result_json from ai_learning_receipt where connection_id=? and request_id=?",
                    (r,n)->json.readTree(r.getString(1)),access.id(),requestId);
                var response=json.createObjectNode().put("requestId",requestId.toString()).put("status","NOT_RECORDED");
                if(!rows.isEmpty()) {
                    var saved=rows.getFirst();
                    String operation=saved.path("operation").asString("");
                    if(!WRITES.contains(operation)) yield response.put("status","UNAVAILABLE");
                    if(!access.scopes().containsAll(REQUIRED.get(operation))) throw denied;
                    if(operation.equals("activity") && saved.has("version") &&
                        !access.scopes().containsAll(Set.of("resources:read","resources:write"))) throw denied;
                    response.put("status","SAVED").put("operation",operation).put("id",saved.get("id").asString());
                    if(saved.has("version")) response.put("version",saved.get("version").asInt());
                }
                yield response;
            }
            case "profile" -> profile(access.owner());
            case "plans" -> list(owner,"plan",body);
            case "resources" -> list(owner,"resource",body);
            case "resource" -> current(owner,"resource",id(body,"resourceId"));
            case "progress" -> progress(current(owner,"plan",id(body,"planId")));
            case "history" -> history(owner,body,access.scopes().contains("resources:read"));
            case "assessments" -> assessments(owner,body);
            default -> throw bad();
        };
        UUID requestId=id(body,"requestId");
        db.queryForObject("select id from user_account where id=? for update",UUID.class,owner);
        gateway.check(request,null);
        var canonical=new java.util.TreeMap<String,JsonNode>();
        for(String field:body.propertyNames()) canonical.put(field,body.get(field));
        String fingerprint=AccountSecrets.digest(json.writeValueAsString(canonical));
        var saved=db.query("select fingerprint,result_json from ai_learning_receipt where connection_id=? and request_id=?",
            (r,i)->{
                var replay=(ObjectNode)json.readTree(r.getString(2));
                if(!fingerprint.equals(r.getString(1)) && (replay.has("operation") ||
                        !AccountSecrets.digest(json.writeValueAsString(body)).equals(r.getString(1)))) throw conflict();
                replay.remove("operation");
                return replay;
            },access.id(),requestId);
        if(!saved.isEmpty()) return saved.getFirst();
        var result=switch(op) {
            case "savePlan" -> create(owner,"plan",body);
            case "createResource" -> create(owner,"resource",body);
            case "task" -> task(owner,body);
            case "activity" -> activity(access.owner(),body);
            case "assess" -> assess(owner,access.id(),body);
            default -> throw bad();
        };
        result.put("requestId",requestId.toString()).put("status","SAVED");
        db.update("insert into ai_learning_receipt(connection_id,request_id,fingerprint,result_json,attempt_id) values(?,?,?,?,?)",
            access.id(),requestId,fingerprint,json.writeValueAsString(result.deepCopy().put("operation",op)),op.equals("assess")?id(body,"attemptId"):null);
        return result;
    }

    private Object context(AiReadGateway.Access access,ObjectNode body) {
        var owner=access.owner().userId();
        String scenario=choice(body.path("scenario"),Set.of("DAILY_PLAN","LISTENING","LEARNING_REPORT"));
        String required=switch(scenario) {
            case "DAILY_PLAN" -> "plans:read";
            case "LISTENING" -> "resources:read";
            default -> "activities:read";
        };
        if(!access.scopes().contains(required)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var now=Instant.now();
        var result=json.createObjectNode().put("scenario",scenario).put("generatedAt",now.toString());
        if(scenario.equals("LEARNING_REPORT")) {
            if(body.has("offset")) throw bad();
            var date=day(body,"date");
            var totals=new TreeMap<String,int[]>();
            db.query("select payload from ai_activity where owner_id=? and study_day=?",
                (org.springframework.jdbc.core.RowCallbackHandler)row->{
                    var event=json.readTree(row.getString(1));
                    var values=totals.computeIfAbsent(event.get("type").asString(),k->new int[3]);
                    values[0]++;
                    if(event.has("minutes")) values[1]=Math.addExact(values[1],event.get("minutes").asInt());
                    else values[2]++;
                },owner,date);
            var groups=result.put("date",date.toString()).put("source","PLUGIN_ACTIVITIES").putArray("groups");
            totals.forEach((type,v)->groups.addObject().put("type",type).put("events",v[0])
                .put("knownMinutes",v[1]).put("unknownDuration",v[2]));
            return result;
        }
        boolean plans=scenario.equals("DAILY_PLAN");
        if(!plans && body.has("date")) throw bad();
        var date=plans && body.has("date")?day(body,"date"):null;
        if(date!=null) result.put("date",date.toString());
        int start=offset(body);
        var rows=db.query("""
            select v.payload,v.recorded_at from ai_learning_version v
            where v.owner_id=? and v.kind=? and not exists (
                select 1 from ai_learning_version w where w.owner_id=v.owner_id and w.kind=v.kind
                and w.object_id=v.object_id and w.version>v.version)
            order by v.recorded_at desc,v.object_id limit 6 offset ?
            """,(r,i)->((ObjectNode)json.readTree(r.getString(1))).put("updatedAt",r.getObject(2,OffsetDateTime.class).toInstant().toString()),
            owner,plans?"plan":"resource",start);
        var entries=result.putArray("entries");
        for(var row:rows.stream().limit(5).toList()) {
            if(date!=null && day(row,"date").isAfter(date)) continue;
            if(!plans && !Set.of("podcast","video").contains(row.get("type").asString())) continue;
            var open=new ArrayList<JsonNode>();
            for(var item:row.get(plans?"tasks":"stages")) {
                if(!Set.of("COMPLETED","SKIPPED","CANCELLED").contains(item.get("state").asString())) open.add(item);
            }
            if(open.isEmpty()) continue;
            var entry=entries.addObject().put("openCount",open.size());
            for(String field:List.of("id","version","title","updatedAt",plans?"date":"type")) entry.set(field,row.get(field));
            var preview=entry.putArray("pending");
            for(var item:open.stream().limit(2).toList()) {
                var brief=preview.addObject();
                for(String field:List.of("id","title","state")) brief.set(field,item.get(field));
            }
        }
        result.put("hasMore",rows.size()>5);
        if(rows.size()>5) result.put("nextOffset",start+5);
        return result;
    }

    private ObjectNode profile(UserAccountPrincipal user) {
        var data=mobile.load(user).payload();
        if(data==null) throw missing();
        if(!"mobile-1".equals(data.path("schemaVersion").asString(""))) throw conflict();
        var result=json.createObjectNode().put("language","ja").put("timezone",ZoneId.of(data.path("timezone").asString("Asia/Tokyo")).getId());
        var quotas=result.putObject("quotas");
        for(String name:List.of("words","wordCards","sentences","sentenceCards")) {
            var n=data.path("quotas").path(name);
            if(n.isIntegralNumber()) quotas.put(name,number(n,0,500));
        }
        return result;
    }

    private ObjectNode current(UUID owner,String kind,UUID id) {
        var rows=db.query("""
            select payload from ai_learning_version where owner_id=? and kind=? and object_id=?
            order by version desc limit 1
            """,(r,i)->(ObjectNode)json.readTree(r.getString(1)),owner,kind,id);
        if(rows.isEmpty()) throw missing();
        return rows.getFirst();
    }

    private Object list(UUID owner,String kind,ObjectNode body) {
        if(kind.equals("plan") && body.has("planId"))
            return Map.of("items",List.of(current(owner,kind,id(body,"planId"))),"hasMore",false);
        var rows=db.query("""
            select v.payload from ai_learning_version v where v.owner_id=? and v.kind=?
            and not exists (select 1 from ai_learning_version w where w.owner_id=v.owner_id and w.kind=v.kind
                and w.object_id=v.object_id and w.version>v.version)
            order by v.recorded_at desc,v.object_id limit 11 offset ?
            """,(r,i)->json.readTree(r.getString(1)),owner,kind,offset(body));
        return Map.of("items",rows.stream().limit(10).toList(),"hasMore",rows.size()>10);
    }

    private ObjectNode append(UUID owner,String kind,ObjectNode data) {
        int version=data.path("version").asInt(0)+1;
        var ref=id(data,"id");
        data.put("version",version);
        db.update("insert into ai_learning_version(owner_id,kind,object_id,version,payload) values(?,?,?,?,?)",
            owner,kind,ref,version,json.writeValueAsString(data));
        return json.createObjectNode().put("id",ref.toString()).put("version",version);
    }

    private ObjectNode create(UUID owner,String kind,ObjectNode body) {
        boolean plan=kind.equals("plan");
        var data=json.createObjectNode().put("id",UUID.randomUUID().toString()).put("title",text(body.path("title"),160));
        if(plan) data.put("date",day(body,"date").toString());
        else data.put("type",choice(body.path("type"),TYPES));
        String key=plan?"tasks":"stages";
        var values=body.path(key);
        if(!values.isArray() || values.size()>30 || (plan && values.isEmpty())) throw bad();
        var items=data.putArray(key);
        for(var value:values) items.addObject().put("id",UUID.randomUUID().toString())
            .put("title",text(value,160)).put("state","PENDING");
        return append(owner,kind,data);
    }

    private ObjectNode task(UUID owner,ObjectNode body) {
        var plan=current(owner,"plan",id(body,"planId"));
        if(number(body.path("version"),1,Integer.MAX_VALUE)!=plan.path("version").asInt()) throw conflict();
        String target=id(body,"taskId").toString();
        String state=choice(body.path("state"),Set.of("IN_PROGRESS","PARTIALLY_COMPLETED","COMPLETED","PAUSED","SKIPPED","CANCELLED"));
        for(var task:plan.path("tasks")) if(target.equals(task.path("id").asString())) {
            if(Set.of("COMPLETED","SKIPPED","CANCELLED").contains(task.path("state").asString())) throw conflict();
            ((ObjectNode)task).put("state",state).put("reason",text(body.path("reason"),240));
            return append(owner,"plan",plan);
        }
        throw missing();
    }

    private Object progress(ObjectNode plan) {
        int completed=0;
        for(var task:plan.path("tasks")) if("COMPLETED".equals(task.path("state").asString())) completed++;
        return Map.of("planId",plan.path("id"),"version",plan.path("version"),"total",plan.path("tasks").size(),"completed",completed);
    }

    private ObjectNode activity(UserAccountPrincipal user,ObjectNode body) {
        if(body.has("version")!=body.has("completedStages")) throw bad();
        UUID owner=user.userId(),event=id(body,"eventId");
        LocalDate date=day(body,"date");
        ZoneId zone=ZoneId.of(profile(user).path("timezone").asString());
        if(date.isAfter(LocalDate.now(zone))) throw bad();
        var data=json.createObjectNode().put("eventId",event.toString()).put("date",date.toString())
            .put("type",choice(body.path("type"),TYPES));
        if(body.has("minutes")) data.put("minutes",number(body.path("minutes"),0,1440));
        if(body.has("note")) data.put("note",text(body.path("note"),500));
        if(db.queryForObject("select count(*) from ai_activity where owner_id=? and event_id=?",Long.class,owner,event)>0) throw conflict();
        UUID resource=body.has("resourceId")?id(body,"resourceId"):null;
        var result=json.createObjectNode().put("id",event.toString());
        if(resource!=null) {
            var book=current(owner,"resource",resource);
            if(!book.path("type").equals(data.path("type"))) throw bad();
            data.put("resourceId",resource.toString());
            if(body.has("completedStages")) {
                if(number(body.path("version"),1,Integer.MAX_VALUE)!=book.path("version").asInt()) throw conflict();
                var stages=body.path("completedStages");
                if(!stages.isArray() || stages.isEmpty() || stages.size()>30) throw bad();
                var requested=new HashSet<String>();
                for(var stage:stages) if(!requested.add(text(stage,36))) throw bad();
                for(var stage:book.path("stages")) if(requested.remove(stage.path("id").asString())) {
                    if(!"PENDING".equals(stage.path("state").asString())) throw conflict();
                    ((ObjectNode)stage).put("state","COMPLETED");
                }
                if(!requested.isEmpty()) throw bad();
                data.set("completedStages",stages);
                result.put("version",append(owner,"resource",book).path("version").asInt());
            }
        } else if(body.has("completedStages")) throw bad();
        db.update("insert into ai_activity(owner_id,event_id,study_day,resource_id,payload) values(?,?,?,?,?)",
            owner,event,date,resource,json.writeValueAsString(data));
        return result;
    }

    private Object history(UUID owner,ObjectNode body,boolean includeResources) {
        var from=day(body,"from");
        var to=day(body,"to");
        if(to.isBefore(from) || to.toEpochDay()-from.toEpochDay()>=90) throw bad();
        var rows=db.query("""
            select payload from ai_activity where owner_id=? and study_day between ? and ?
            order by study_day desc,recorded_at desc,event_id limit 21 offset ?
            """,(r,i)->json.readTree(r.getString(1)),owner,from,to,offset(body));
        if(!includeResources) for(var row:rows) {
            ((ObjectNode)row).remove("resourceId");
            ((ObjectNode)row).remove("completedStages");
        }
        return Map.of("items",rows.stream().limit(20).toList(),"hasMore",rows.size()>20);
    }

    private ObjectNode assess(UUID owner,String connection,ObjectNode body) {
        UUID attempt=id(body,"attemptId"),assessment=UUID.randomUUID();
        String client=db.queryForObject("select registered_client_id from oauth2_authorization where id=?",String.class,connection);
        var valid=db.queryForObject("""
            select count(*) from ai_practice_attempt a join ai_practice_session s on s.id=a.session_id
            where s.owner_id=? and a.id=? and a.verdict in ('MATCH','MISMATCH')
            """,Long.class,owner,attempt);
        if(valid!=1) throw missing();
        if(db.queryForObject("select count(*) from ai_reading_assessment where owner_id=? and attempt_id=? and client_id=?",
                Long.class,owner,attempt,client)>0) throw conflict();
        db.update("insert into ai_reading_assessment(id,owner_id,attempt_id,client_id,rubric,advice) values(?,?,?,?,?,?)",
            assessment,owner,attempt,client,"kana-v1",text(body.path("advice"),500));
        return json.createObjectNode().put("id",assessment.toString());
    }

    private Object assessments(UUID owner,ObjectNode body) {
        var rows=db.query("""
            select e.id,e.attempt_id,e.rubric,e.advice,a.verdict,e.recorded_at
            from ai_reading_assessment e join ai_practice_attempt a on a.id=e.attempt_id
            join ai_practice_session s on s.id=a.session_id
            where e.owner_id=? and s.owner_id=? and a.verdict in ('MATCH','MISMATCH')
            order by e.recorded_at desc,e.id limit 21 offset ?
            """,(r,i)->Map.of("id",r.getString(1),"attemptId",r.getString(2),"rubric",r.getString(3),
                "advice",r.getString(4),"verdict",r.getString(5),"at",r.getObject(6,OffsetDateTime.class)),owner,owner,offset(body));
        return Map.of("items",rows.stream().limit(20).toList(),"hasMore",rows.size()>20);
    }
}
