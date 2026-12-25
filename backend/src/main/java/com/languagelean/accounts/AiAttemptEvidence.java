package com.languagelean.accounts;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import static com.languagelean.accounts.AiLearningFields.*;

@Service
class AiAttemptEvidence {
    private final JdbcTemplate db;

    AiAttemptEvidence(JdbcTemplate db) {
        this.db=db;
    }

    // Call while holding the same owner lock as practice exclusion and deletion.
    void requireAnswered(UUID owner,UUID attempt) {
        if(db.queryForObject("""
            select count(*) from ai_practice_attempt a join ai_practice_session s on s.id=a.session_id
            where s.owner_id=? and a.id=? and a.verdict in ('MATCH','MISMATCH')
            """,Integer.class,owner,attempt)!=1) throw missing();
    }

    void link(UUID owner,UUID session,UUID attempt,int version) {
        requireAnswered(owner,attempt);
        if(db.queryForObject("""
            select count(*) from ai_session_attempt where owner_id=? and session_id=? and attempt_id=?
            """,Integer.class,owner,session,attempt)!=0) throw conflict();
        db.update("""
            insert into ai_session_attempt(owner_id,session_id,attempt_id,session_version) values(?,?,?,?)
            """,owner,session,attempt,version);
    }
}
