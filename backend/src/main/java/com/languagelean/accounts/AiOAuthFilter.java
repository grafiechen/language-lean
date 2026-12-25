package com.languagelean.accounts;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ContentCachingResponseWrapper;

final class AiOAuthFilter extends OncePerRequestFilter {
    record Resume(String query, Instant expires) {}
    private final AiOAuthConfiguration.Settings settings;
    private final AccountSessionFilter sessions;
    private final JdbcTemplate db;
    private final TransactionTemplate tx;
    private final RegisteredClientRepository clients;

    AiOAuthFilter(AiOAuthConfiguration.Settings settings, AccountSessionFilter sessions, JdbcTemplate db,
                  TransactionTemplate tx, RegisteredClientRepository clients) {
        this.settings = settings;
        this.sessions = sessions;
        this.db = db;
        this.tx = tx;
        this.clients = clients;
    }

    private static String one(HttpServletRequest req, String name) {
        String[] values = req.getParameterValues(name);
        return values != null && values.length == 1 ? values[0] : "";
    }

    private static void reject(HttpServletResponse res) throws IOException {
        res.setStatus(400);
        res.setContentType("application/json");
        res.getWriter().write("{\"error\":\"invalid_request\"}");
    }

    @Override protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws IOException, ServletException {
        String path = req.getServletPath();
        res.setHeader("Cache-Control","no-store");
        res.setHeader("Referrer-Policy","no-referrer");
        if (path.equals(AiOAuthConfiguration.AUTHORIZE)) {
            boolean start = req.getMethod().equals("GET");
            String clientId = one(req,"client_id");
            var client = clientId.isBlank() ? null : clients.findByClientId(clientId);
            if (client == null || (start && (!settings.resource().equals(one(req,"resource"))
                    || !client.getRedirectUris().contains(one(req,"redirect_uri"))
                    || !"S256".equals(one(req,"code_challenge_method"))
                    || !one(req,"code_challenge").matches("[A-Za-z0-9_-]{43}")
                    || one(req,"state").isBlank() || one(req,"state").length()>256
                    || one(req,"scope").isBlank()
                    || !client.getScopes().containsAll(Arrays.asList(one(req,"scope").split(" ")))
                    || req.getQueryString().length()>4096))) {
                reject(res);
                return;
            }
            if (!start && (!req.getMethod().equals("POST") || req.getParameter("response_type") != null
                    || !settings.issuer().equals(req.getHeader("Origin")) || one(req,"state").isBlank())) {
                reject(res);
                return;
            }
            sessions.doFilter(req, res, (request,response) -> {
                var ctx = SecurityContextHolder.getContext();
                if (ctx.getAuthentication() == null || !(ctx.getAuthentication().getPrincipal() instanceof UserAccountPrincipal p)) {
                    if (!start) { res.sendError(401); return; }
                    req.getSession().setAttribute("ai.resume",new Resume(req.getQueryString(),Instant.now().plusSeconds(300)));
                    res.sendRedirect(settings.website()+"/login?reauth=1&next=oauth");
                    return;
                }
                if (p.mustChangePassword()) { res.sendError(403); return; }
                // Do not serialize the website principal (contains the password hash) in OAuth state.
                var minimal = UsernamePasswordAuthenticationToken.authenticated(p.userId().toString(), null, List.of());
                minimal.setDetails(Long.toString(p.securityVersion()));
                ctx.setAuthentication(minimal);
                if (start) chain.doFilter(req,res);
                else locked(req,res,chain,"state",one(req,"state"));
            });
            return;
        }
        if (path.equals("/oauth2/token")) {
            var grant = one(req,"grant_type");
            boolean refresh = grant.equals("refresh_token");
            String value = one(req,refresh ? "refresh_token" : "code");
            if ((!refresh && !grant.equals("authorization_code")) || value.isBlank()
                    || !settings.resource().equals(one(req,"resource"))) { reject(res); return; }
            locked(req,res,chain,refresh ? "refresh_token_value" : "authorization_code_value",value);
            return;
        }
        if (path.equals("/oauth2/revoke")) {
            locked(req,res,chain,"revocation",one(req,"token"));
            return;
        }
        if (!Set.of("/.well-known/oauth-authorization-server","/oauth2/jwks","/oauth2/introspect").contains(path)) {
            res.sendError(404);
            return;
        }
        chain.doFilter(req,res);
    }

    private void locked(HttpServletRequest req, HttpServletResponse res, FilterChain chain, String kind, String value)
            throws IOException {
        var buffered = new ContentCachingResponseWrapper(res);
        tx.executeWithoutResult(status -> {
            // Only constants from the endpoint allowlist are used as columns.
            if (kind.equals("revocation"))
                db.queryForList("select id from oauth2_authorization where refresh_token_value=? or access_token_value=? for update", value,value);
            else db.queryForList("select id from oauth2_authorization where "+kind+"=? for update",value);
            try { chain.doFilter(req,buffered); }
            catch (IOException | ServletException e) { throw new IllegalStateException("OAuth request failed",e); }
        });
        buffered.copyBodyToResponse();
    }
}
