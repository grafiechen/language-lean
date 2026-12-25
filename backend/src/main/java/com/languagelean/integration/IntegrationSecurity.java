package com.languagelean.integration;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
class IntegrationSecurity {
    /** 仅开放显式列出的内部 POST 入口，网关逐次核验用户授权。 */
    @Bean
    @Order(0)
    SecurityFilterChain aiInternal(HttpSecurity http,
            @Value("${app.mcp.service-key:}") String serviceKey) throws Exception {
        byte[] expected = serviceKey.getBytes(StandardCharsets.UTF_8);
        return http.securityMatcher("/internal/ai/**")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(c -> c.disable())
                .csrf(c -> c.disable()).logout(c -> c.disable())
                .exceptionHandling(e -> e.authenticationEntryPoint((req,res,ex) -> reject(res))
                        .accessDeniedHandler((req,res,ex) -> reject(res)))
                .authorizeHttpRequests(a -> a.anyRequest().access((auth,ctx) -> {
                    var req = ctx.getRequest();
                    return new AuthorizationDecision(expected.length >= 32 && !serviceKey.isBlank()
                            && (req.getMethod().equals("GET") || (req.getMethod().equals("POST")
                                && java.util.Set.of("/internal/ai/v1/practice","/internal/ai/v1/inbox",
                                    "/internal/ai/v1/learning","/internal/ai/v1/submission").contains(req.getRequestURI())))
                            && matches(req, expected));
                })).build();
    }

    @Bean
    @Order(1)
    SecurityFilterChain integrationProbe(HttpSecurity http,
            @Value("${INTEGRATION_BEARER_TOKEN:}") String token) throws Exception {
        byte[] expected = token.getBytes(StandardCharsets.UTF_8);
        return http.securityMatcher("/api/integration/ping", "/api/integration/echo", "/api/integration/v1/inbox",
                        "/api/integration/v1/bind", "/api/integration/v1/books", "/api/integration/v1/stats")
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(c -> c.disable())
                .csrf(c -> c.disable())
                .logout(c -> c.disable())
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((req, res, ex) -> reject(res))
                        .accessDeniedHandler((req, res, ex) -> reject(res)))
                .authorizeHttpRequests(a -> a.anyRequest().access((auth, ctx) ->
                        new AuthorizationDecision(!token.isBlank() && matches(ctx.getRequest(), expected))))
                .build();
    }

    private static boolean matches(HttpServletRequest request, byte[] expected) {
        var headers = request.getHeaders("Authorization");
        if (!headers.hasMoreElements()) return false;
        String value = headers.nextElement();
        if (headers.hasMoreElements() || !value.regionMatches(true, 0, "Bearer ", 0, 7)) return false;
        return MessageDigest.isEqual(expected, value.substring(7).getBytes(StandardCharsets.UTF_8));
    }

    private static void reject(HttpServletResponse response) throws IOException {
        response.setStatus(401);
        response.setHeader("WWW-Authenticate", "Bearer");
        response.setContentType("application/json");
        response.getWriter().write("{\"code\":\"UNAUTHORIZED\"}");
    }
}
