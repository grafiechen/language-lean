package com.languagelean.accounts;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

/** 一个浏览器登录凭据对应一行，不持久化 Spring 认证对象或密码。 */
@Entity
@Table(name = "login_session")
class LoginSession {
    @Id @Column(name = "token_digest", length = 64) String digest;
    @Column(name = "account_id") UUID accountId;
    @Column(name = "security_version") long versionAtLogin;
    @Column(name = "expires_at") Instant expiry;

    protected LoginSession() {}
    LoginSession(String digest, UserAccountPrincipal user, Instant expiry) {
        this.digest = digest;
        this.accountId = user.userId();
        this.versionAtLogin = user.securityVersion();
        this.expiry = expiry;
    }
}
