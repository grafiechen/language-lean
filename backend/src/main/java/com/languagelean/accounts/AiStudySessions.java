package com.languagelean.accounts;

import java.time.OffsetDateTime;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;
import static com.languagelean.accounts.AiLearningFields.*;

@Service
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
@Transactional(propagation=Propagation.MANDATORY)
class AiStudySessions {
    private final JdbcTemplate db;
    private final AiLearningVersions versions;
    private final ObjectMapper json;

    AiStudySessions(JdbcTemplate db,AiLearningVersions versions,ObjectMapper json) {
        this.db=db;
        this.versions=versions;
        this.json=json;
    }

    ObjectNode start(AiReadGateway.Access access,ObjectNode body) {
        UUID owner=access.owner().userId();
        String scenario=choice(body.path("scenario"),Set.of("DAILY_PLAN","DAILY_PRACTICE","VOCABULARY",
            "GRAMMAR","LISTENING","SPEAKING","REVIEW","LEARNING_REPORT"));
        UUID plan=reference(access,body,"plan"),resource=reference(access,body,"resource");
        String key=scenario+"/"+plan+"/"+resource;
        if(db.queryForObject("select count(*) from ai_study_session where owner_id=? and active_key=?",
                Integer.class,owner,key)>0) throw conflict();
        UUID session=UUID.randomUUID();
        db.update("""
            insert into ai_study_session(id,owner_id,scenario,plan_id,resource_id,active_key,state,version)
            values(?,?,?,?,?,?,'ACTIVE',1)
            """,session,owner,scenario,plan,resource,key);
        return json.createObjectNode().put("id",session.toString()).put("version",1).put("state","ACTIVE");
    }

    private UUID reference(AiReadGateway.Access access,ObjectNode body,String kind) {
        String field=kind+"Id";
        if(!body.has(field)) return null;
        if(!access.scopes().contains(kind+"s:read")) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        UUID ref=id(body,field);
        versions.current(access.owner().userId(),kind,ref);
        return ref;
    }

    Object list(AiReadGateway.Access access,ObjectNode body) {
        UUID session=body.has("sessionId")?id(body,"sessionId"):null;
        if(session!=null && (body.has("offset") || body.has("state"))) throw bad();
        var params=new ArrayList<Object>();
        params.add(access.owner().userId());
        String sql="select * from ai_study_session where owner_id=?";
        if(session!=null) {
            sql+=" and id=?";
            params.add(session);
        } else if(body.has("state")) {
            sql+=" and state=?";
            params.add(choice(body.get("state"),Set.of("ACTIVE","PAUSED","COMPLETED","ABANDONED")));
        } else sql+=" and active_key is not null";
        params.add(offset(body));
        var rows=db.query(sql+" order by updated_at desc,id limit 11 offset ?",(r,i)->{
            var item=json.createObjectNode().put("sessionId",r.getString("id"))
                .put("scenario",r.getString("scenario")).put("version",r.getInt("version"))
                .put("state",r.getString("state"))
                .put("updatedAt",r.getObject("updated_at",OffsetDateTime.class).toInstant().toString());
            for(String kind:List.of("plan","resource")) {
                String ref=r.getString(kind+"_id");
                if(ref!=null && access.scopes().contains(kind+"s:read")) item.put(kind+"Id",ref);
            }
            return item;
        },params.toArray());
        if(session!=null && rows.isEmpty()) throw missing();
        if(session!=null) detail(access,session,rows.getFirst());
        return Map.of("items",rows.stream().limit(10).toList(),"hasMore",rows.size()>10);
    }

    private void detail(AiReadGateway.Access access,UUID session,ObjectNode item) {
        UUID owner=access.owner().userId();
        for(String kind:List.of("plan","resource")) {
            if(!item.has(kind+"Id")) continue;
            var current=versions.current(owner,kind,id(item,kind+"Id"));
            boolean plan=kind.equals("plan");
            item.put(kind+"Version",current.get("version").asInt());
            var pending=item.putArray(plan?"pendingTasks":"pendingStages");
            for(var child:current.get(plan?"tasks":"stages")) {
                String state=child.get("state").asString();
                if(!Set.of("COMPLETED","CANCELLED","SKIPPED").contains(state))
                    pending.addObject().put("id",child.get("id").asString())
                        .put("title",child.get("title").asString()).put("state",state);
            }
        }
        if(access.scopes().contains("practice:read")) {
            var attempts=db.query("""
                select a.id,a.session_id,a.verdict from ai_session_attempt l
                join ai_practice_attempt a on a.id=l.attempt_id
                join ai_practice_session p on p.id=a.session_id and p.owner_id=l.owner_id
                where l.owner_id=? and l.session_id=? and l.session_version<=?
                and a.verdict in ('MATCH','MISMATCH')
                order by l.session_version desc limit 6
                """,(r,n)->json.createObjectNode().put("attemptId",r.getString("id"))
                    .put("practiceSessionId",r.getString("session_id")).put("verdict",r.getString("verdict")),
                    owner,session,item.get("version").asInt());
            var linked=item.putArray("recentAttempts");
            attempts.stream().limit(5).forEach(linked::add);
            item.put("hasMoreAttempts",attempts.size()>5);
        }
        if(!access.scopes().contains("activities:read")) return;
        var recent=db.query("""
            select a.payload from ai_session_link l join ai_activity a
            on a.owner_id=l.owner_id and a.event_id=l.event_id
            where l.owner_id=? and l.session_id=? and l.kind='activity' and l.session_version<=?
            order by l.session_version desc,l.event_id limit 6
            """,(r,i)->json.readTree(r.getString(1)),owner,session,item.get("version").asInt());
        var events=item.putArray("recentActivities");
        for(var event:recent.stream().limit(5).toList()) {
            var brief=events.addObject();
            for(String field:List.of("eventId","date","type","minutes"))
                if(event.has(field)) brief.set(field,event.get(field));
        }
        item.put("hasMoreActivities",recent.size()>5);
    }

    // Called inside the account-locked transaction, after the activity insert.
    void linkActivity(UUID owner,ObjectNode body,ObjectNode result) {
        UUID session=id(body,"sessionId");
        int version=number(body.path("sessionVersion"),1,Integer.MAX_VALUE-1);
        var rows=db.queryForList("select resource_id from ai_study_session where owner_id=? and id=?",
            UUID.class,owner,session);
        if(rows.isEmpty()) throw missing();
        UUID resource=rows.getFirst();
        if(resource!=null && (!body.has("resourceId") || !resource.equals(id(body,"resourceId")))) throw conflict();
        if(db.update("""
            update ai_study_session set version=version+1,updated_at=current_timestamp
            where owner_id=? and id=? and state='ACTIVE' and version=?
            """,owner,session,version)!=1) throw conflict();
        db.update("""
            insert into ai_session_link(owner_id,session_id,kind,event_id,session_version)
            values(?,?,'activity',?,?)
            """,owner,session,id(body,"eventId"),version+1);
        result.put("sessionVersion",version+1);
    }

    ObjectNode change(UUID owner,ObjectNode body) {
        UUID session=id(body,"sessionId");
        int version=number(body.path("version"),1,Integer.MAX_VALUE-1);
        String action=choice(body.path("action"),Set.of("PAUSE","RESUME","COMPLETE","ABANDON"));
        var rows=db.queryForList("select state from ai_study_session where owner_id=? and id=?",String.class,owner,session);
        if(rows.isEmpty()) throw missing();
        String state=rows.getFirst();
        if(!Set.of("ACTIVE","PAUSED").contains(state)) throw conflict();
        String next=switch(action) {
            case "PAUSE" -> "PAUSED";
            case "RESUME" -> "ACTIVE";
            case "COMPLETE" -> "COMPLETED";
            default -> "ABANDONED";
        };
        if(next.equals(state)) throw conflict();
        String end=Set.of("COMPLETED","ABANDONED").contains(next)?",active_key=null,ended_at=current_timestamp":"";
        if(db.update("update ai_study_session set state=?,version=version+1,updated_at=current_timestamp"+end+
            " where owner_id=? and id=? and version=?",next,owner,session,version)!=1) throw conflict();
        return json.createObjectNode().put("id",session.toString()).put("version",version+1).put("state",next);
    }
}
