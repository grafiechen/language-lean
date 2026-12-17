package com.languagelean.accounts;

import jakarta.persistence.EntityManager;
import jakarta.servlet.http.*;
import java.time.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseCookie;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 持久登录与密码加密用的临时 Servlet 会话分离。 */
@Service
public class LoginSessions {
    private static final Duration TTL = Duration.ofDays(30);
    private final EntityManager db;
    private final boolean secure;
    private final String name;

    LoginSessions(EntityManager db, @Value("${server.servlet.session.cookie.secure:false}") boolean secure) {
        this.db = db;
        this.secure = secure;
        this.name = secure ? "__Host-LLSESSION" : "LLSESSION";
    }

    /** 只接受本应用签发的固定长度随机值。 */
    String token(HttpServletRequest request) {
        if (request.getCookies() != null) for (var c : request.getCookies())
            if (name.equals(c.getName()) && c.getValue().matches("[a-zA-Z0-9_-]{43}")) return c.getValue();
        return null;
    }

    private void cookie(HttpServletResponse response, String token, Duration age) {
        response.addHeader("Set-Cookie", ResponseCookie.from(name, token).httpOnly(true).secure(secure)
                .sameSite("Strict").path("/").maxAge(age).build().toString());
    }

    /** 登录、改密均替换原凭据，防止沿用旧会话。 */
    @Transactional
    public void issue(HttpServletRequest request, HttpServletResponse response, UserAccountPrincipal user) {
        remove(request);
        String raw = AccountSecrets.token();
        db.persist(new LoginSession(AccountSecrets.digest(raw), user, Instant.now().plus(TTL)));
        cookie(response, raw, TTL);
    }

    @Transactional(readOnly = true)
    LoginSession find(String raw) {
        var row = db.find(LoginSession.class, AccountSecrets.digest(raw));
        return row != null && row.expiry.isAfter(Instant.now()) ? row : null;
    }

    /** 条件更新，避免并发退出后重新创建会话或缩短较新的期限。 */
    @Transactional
    void renew(String raw, HttpServletResponse response) {
        Instant now = Instant.now();
        db.createQuery("update LoginSession s set s.expiry=:expiry where s.digest=:key and s.expiry>:now and s.expiry<:expiry")
                .setParameter("key", AccountSecrets.digest(raw)).setParameter("now", now)
                .setParameter("expiry", now.plus(TTL)).executeUpdate();
        cookie(response, raw, TTL);
    }

    private void remove(HttpServletRequest request) {
        var raw = token(request);
        if (raw != null) db.createQuery("delete from LoginSession s where s.digest=:key")
                .setParameter("key", AccountSecrets.digest(raw)).executeUpdate();
    }

    /** 注销只撤销当前浏览器的凭据。 */
    @Transactional
    public void logout(HttpServletRequest request, HttpServletResponse response) {
        remove(request);
        cookie(response, "", Duration.ZERO);
    }

    /** 到期立即拒绝，清理任务只回收存储空间。 */
    @Scheduled(fixedDelayString = "PT6H", initialDelayString = "PT5M")
    @Transactional
    public void cleanup() {
        db.createQuery("delete from LoginSession s where s.expiry<=:now").setParameter("now", Instant.now()).executeUpdate();
    }
}
