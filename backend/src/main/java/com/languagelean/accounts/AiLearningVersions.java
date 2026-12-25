package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.*;
import tools.jackson.databind.node.ObjectNode;

import static com.languagelean.accounts.AiLearningFields.*;
import org.springframework.stereotype.Service;

@Service
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiLearningVersions {
    private final JdbcTemplate db;
    private final ObjectMapper json;
    AiLearningVersions(JdbcTemplate db,ObjectMapper json) {
        this.db=db;
        this.json=json;
    }

    ObjectNode current(UUID owner,String kind,UUID id) {
        var rows=db.query("""
            select payload from ai_learning_version where owner_id=? and kind=? and object_id=?
            order by version desc limit 1
            """,(r,i)->(ObjectNode)json.readTree(r.getString(1)),owner,kind,id);
        if(rows.isEmpty()) throw missing();
        return rows.getFirst();
    }

    ObjectNode append(UUID owner,String kind,ObjectNode data) {
        int version=data.path("version").asInt(0)+1;
        var ref=id(data,"id");
        data.put("version",version);
        db.update("insert into ai_learning_version(owner_id,kind,object_id,version,payload) values(?,?,?,?,?)",
            owner,kind,ref,version,json.writeValueAsString(data));
        return json.createObjectNode().put("id",ref.toString()).put("version",version);
    }
}
