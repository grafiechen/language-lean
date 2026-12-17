package com.languagelean.accounts;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.stereotype.Component;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** 拦截已禁用账号和改密前的会话；不删除浏览器离线学习缓存。 */
@Component
public class AccountSessionFilter extends OncePerRequestFilter {
    private final AccountSessionService accounts;
    private final LoginSessions sessions;
    AccountSessionFilter(AccountSessionService accounts, LoginSessions sessions) {
        this.accounts = accounts;
        this.sessions = sessions;
    }
    @Override protected boolean shouldNotFilter(HttpServletRequest request) {
        return java.util.Set.of("/api/v1/auth/csrf", "/actuator/health", "/api/v1/languages", "/error",
                "/api/v1/auth/password-key", "/api/v1/auth/password-recovery", "/api/v1/auth/password-reset").contains(request.getServletPath());
    }
    /** 每次授权前从数据库恢复当前角色，失效的凭证不得续期。 */
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String raw = sessions.token(request);
        var old = raw == null ? null : sessions.find(raw);
        if (old != null) {
            var current = accounts.principal(old.accountId);
            if (current == null || !current.enabled() || current.securityVersion() != old.versionAtLogin) {
                SecurityContextHolder.clearContext();
                sessions.logout(request, response);
                response.setStatus(401); response.setContentType("application/json");
                response.getWriter().write(current == null
                        ? "{\"code\":\"ACCOUNT_DELETED\",\"accountId\":\"" + old.accountId + "\",\"detail\":\"账号已注销\"}"
                        : "{\"code\":\"ACCOUNT_SESSION_EXPIRED\",\"detail\":\"账号状态或密码已变更，请重新登录\"}");
                return;
            }
            var context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(org.springframework.security.authentication.UsernamePasswordAuthenticationToken
                    .authenticated(current, null, current.getAuthorities()));
            SecurityContextHolder.setContext(context);
            if (!request.getServletPath().equals("/api/v1/auth/password") &&
                    !request.getServletPath().equals("/api/v1/auth/close-account")) sessions.renew(raw, response);
        }
        chain.doFilter(request, response);
    }
}
