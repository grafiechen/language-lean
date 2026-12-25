package com.languagelean.accounts;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HexFormat;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
@Transactional(propagation=Propagation.MANDATORY)
class AiEventService {
    private final JdbcTemplate db;
    private final String key;

    AiEventService(JdbcTemplate db,@Value("${app.mcp.service-key:}") String key) {
        this.db=db;
        this.key=key;
    }

    private String fingerprint(UUID owner,String kind,String payload) {
        try {
            var mac=Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
            String message="ai-event-v1/"+owner+"/"+kind+"/"+payload;
            return HexFormat.of().formatHex(mac.doFinal(message.getBytes(StandardCharsets.UTF_8)));
        } catch(java.security.GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    void record(UUID owner,String kind,UUID event,UUID entity,Integer version,LocalDate day,
                ZoneId zone,String payload,long started) {
        db.update("""
            insert into ai_event(owner_id,kind,event_id,entity_id,entity_version,study_day,zone_id,fingerprint,key_version)
            values(?,?,?,?,?,?,?,?,?)
            """,owner,kind,event,entity,version,day,zone.getId(),fingerprint(owner,kind,payload),"service-v1");
        db.update("insert into ai_action_audit(trace_id,owner_id,action,outcome,duration_ms) values(?,?,?,?,?)",
            UUID.randomUUID(),owner,kind,"SAVED",(System.nanoTime()-started)/1_000_000L);
    }
}
