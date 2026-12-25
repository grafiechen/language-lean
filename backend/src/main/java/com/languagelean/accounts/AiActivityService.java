package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.*;
import tools.jackson.databind.node.ObjectNode;

import static com.languagelean.accounts.AiLearningFields.*;
import org.springframework.stereotype.Service;

@Service
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiActivityService {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    private final AiLearningVersions versions;
    private final AiEventService events;
    AiActivityService(JdbcTemplate db,ObjectMapper json,AiLearningVersions versions,AiEventService events) {
        this.db=db;
        this.json=json;
        this.versions=versions;
        this.events=events;
    }

    @Transactional(propagation=org.springframework.transaction.annotation.Propagation.MANDATORY)
    ObjectNode record(UUID owner,ZoneId zone,ObjectNode body) {
        long started=System.nanoTime();
        if(body.has("version")!=body.has("completedStages")) throw bad();
        UUID event=id(body,"eventId");
        LocalDate date=day(body,"date");
        if(date.isAfter(LocalDate.now(zone))) throw bad();
        var data=json.createObjectNode().put("eventId",event.toString()).put("date",date.toString())
            .put("type",choice(body.path("type"),TYPES));
        if(body.has("minutes")) data.put("minutes",number(body.path("minutes"),0,1440));
        if(body.has("note")) data.put("note",text(body.path("note"),500));
        if(db.queryForObject("select count(*) from ai_activity where owner_id=? and event_id=?",Long.class,owner,event)>0) throw conflict();
        UUID resource=body.has("resourceId")?id(body,"resourceId"):null;
        var result=json.createObjectNode().put("id",event.toString());
        if(resource!=null) {
            var book=versions.current(owner,"resource",resource);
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
                result.put("version",versions.append(owner,"resource",book).path("version").asInt());
            }
        } else if(body.has("completedStages")) throw bad();
        String payload=json.writeValueAsString(data);
        events.record(owner,"activity",event,event,result.has("version")?result.get("version").asInt():null,
            date,zone,payload,started);
        db.update("insert into ai_activity(owner_id,event_id,study_day,resource_id,payload) values(?,?,?,?,?)",
            owner,event,date,resource,payload);
        return result;
    }
}
