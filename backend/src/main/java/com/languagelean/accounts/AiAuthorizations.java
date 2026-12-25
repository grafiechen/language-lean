package com.languagelean.accounts;

import java.time.*;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.authorization.authentication.OAuth2ClientAuthenticationToken;
import org.springframework.security.oauth2.server.authorization.*;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.transaction.annotation.Transactional;

class AiAuthorizations implements OAuth2AuthorizationService {
    private final JdbcTemplate db;
    private final JdbcOAuth2AuthorizationService store;

    AiAuthorizations(JdbcTemplate db, RegisteredClientRepository clients) {
        this.db = db;
        store = new JdbcOAuth2AuthorizationService(db, clients);
    }

    private boolean active(String id) {
        return Boolean.TRUE.equals(db.queryForObject("""
                select exists(select 1 from ai_connection c join user_account u on u.id=c.owner_id
                where c.id=? and c.security_version=u.security_version and u.status='ACTIVE'
                and not u.must_change_password and c.expires_at>current_timestamp)
                """, Boolean.class, id));
    }

    @Override @Transactional
    public void save(OAuth2Authorization auth) {
        Authentication principal = auth.getAttribute(java.security.Principal.class.getName());
        long version = Long.parseLong((String) principal.getDetails());
        UUID owner = UUID.fromString(auth.getPrincipalName());
        String id = auth.getId();
        var previous = store.findById(id);
        if (previous != null && !active(id)) throw new IllegalStateException("Expired connection");
        var token = auth.getAccessToken();
        if ((token != null && token.isInvalidated()) ||
                (auth.getRefreshToken() != null && auth.getRefreshToken().isInvalidated())) {
            remove(auth);
            return;
        }
        if (previous != null && previous.getRefreshToken() != null && auth.getRefreshToken() != null) {
            String old = previous.getRefreshToken().getToken().getTokenValue();
            if (!old.equals(auth.getRefreshToken().getToken().getTokenValue()))
                db.update("insert into ai_refresh_history(digest,connection_id) values (?,?)", AccountSecrets.digest(old), id);
        }
        store.save(auth);
        if (previous == null) {
            db.update("""
                    insert into ai_connection(id,owner_id,security_version,created_at,expires_at)
                    values (?,?,?,current_timestamp,?)
                    """, id, owner, version, OffsetDateTime.now(ZoneOffset.UTC).plusMinutes(10));
        }
        if (token != null && (previous == null || previous.getAccessToken() == null))
            db.update("update ai_connection set expires_at=? where id=?",
                    OffsetDateTime.now(ZoneOffset.UTC).plusDays(30), id);
        if (!active(id)) throw new IllegalStateException("Account no longer active");
    }

    @Override public void remove(OAuth2Authorization auth) { store.remove(auth); }

    @Override public OAuth2Authorization findById(String id) {
        return active(id) ? store.findById(id) : null;
    }

    @Override public OAuth2Authorization findByToken(String token, OAuth2TokenType type) {
        var auth = store.findByToken(token, type);
        // Only an authenticated original client may invalidate its refresh-token family.
        if (auth == null && OAuth2TokenType.REFRESH_TOKEN.equals(type)
                && SecurityContextHolder.getContext().getAuthentication() instanceof OAuth2ClientAuthenticationToken client
                && client.isAuthenticated() && client.getRegisteredClient() != null) {
            db.update("""
                    delete from oauth2_authorization where registered_client_id=? and id in
                    (select connection_id from ai_refresh_history where digest=?)
                    """, client.getRegisteredClient().getId(), AccountSecrets.digest(token));
        }
        if (auth == null || !active(auth.getId())) return null;
        return auth;
    }

    @Scheduled(fixedDelay = 3600000)
    @Transactional
    public void expire() {
        db.update("""
                delete from oauth2_authorization a where not exists
                (select 1 from ai_connection c join user_account u on u.id=c.owner_id
                 where c.id=a.id and c.expires_at>current_timestamp and c.security_version=u.security_version
                 and u.status='ACTIVE' and not u.must_change_password)
                """);
    }
}
