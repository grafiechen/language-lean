package com.languagelean.accounts;

import jakarta.servlet.http.*;
import java.io.IOException;
import java.time.*;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.security.oauth2.server.authorization.OAuth2TokenType;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.HtmlUtils;

@RestController
@RequestMapping("/api/v1/oauth")
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiConnectionController {
    private final AiAuthorizations grants;
    private final RegisteredClientRepository clients;
    private final JdbcTemplate db;

    AiConnectionController(AiAuthorizations grants, RegisteredClientRepository clients, JdbcTemplate db) {
        this.grants = grants;
        this.clients = clients;
        this.db = db;
    }

    @GetMapping("/resume")
    void resume(HttpSession session, HttpServletResponse response) throws IOException {
        var item = session.getAttribute("ai.resume");
        session.removeAttribute("ai.resume");
        if (!(item instanceof AiOAuthFilter.Resume saved) || !saved.expires().isAfter(Instant.now()))
            throw new ResponseStatusException(HttpStatus.GONE);
        response.sendRedirect(AiOAuthConfiguration.AUTHORIZE+"?"+saved.query());
    }

    @GetMapping(value="/consent", produces="text/html;charset=UTF-8")
    ResponseEntity<String> consent(@AuthenticationPrincipal UserAccountPrincipal p, @RequestParam String state) {
        var auth = grants.findByToken(state, new OAuth2TokenType("state"));
        if (auth == null || !p.userId().toString().equals(auth.getPrincipalName()) || p.mustChangePassword())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var client = clients.findById(auth.getRegisteredClientId());
        OAuth2AuthorizationRequest request = auth.getAttribute(OAuth2AuthorizationRequest.class.getName());
        StringBuilder fields = new StringBuilder();
        for (var scope : new TreeSet<>(request.getScopes())) {
            String[] parts = scope.split(":");
            String label = switch (parts[0]) {
                case "reviews" -> "正式复习";
                case "profile" -> "学习偏好";
                case "knowledge" -> "个人词句";
                case "learning" -> "学习进度";
                case "statistics" -> "学习统计";
                case "inbox" -> "学习收件箱";
                case "practice" -> "专项练习";
                case "assessment" -> "能力评价";
                case "activities" -> "学习活动";
                case "sessions" -> "学习会话";
                case "resources" -> "教材进度";
                case "plans" -> "学习计划";
                default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            };
            boolean read = parts[1].equals("read");
            fields.append("<p><label><input type=checkbox name=scope value=\"")
                    .append(HtmlUtils.htmlEscape(scope)).append(read ? "\" checked>读取" : "\">写入")
                    .append(label).append("</label></p>");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .header("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
                .header("Referrer-Policy","no-referrer")
                .body("""
                <!doctype html><html lang="zh"><meta charset="utf-8">
                <meta name="viewport" content="width=device-width,initial-scale=1">
                <title>Language Learn 授权</title><main><h1>连接 %s</h1>
                <p>当前账户 %s</p><p>只勾选你愿意共享的内容。应用不能修改正式复习评分。</p>
                <form method="post" action="/oauth2/authorize">
                <input type="hidden" name="client_id" value="%s">
                <input type="hidden" name="state" value="%s">
                %s<button type="submit">同意所选权限</button></form>
                <form method="post" action="/oauth2/authorize">
                <input type="hidden" name="client_id" value="%s">
                <input type="hidden" name="state" value="%s">
                <button type="submit">拒绝</button></form></main></html>
                """.formatted(HtmlUtils.htmlEscape(client.getClientName()), HtmlUtils.htmlEscape(p.username()),
                        client.getClientId(),HtmlUtils.htmlEscape(state),fields,client.getClientId(),HtmlUtils.htmlEscape(state)));
    }

    record Connection(String id, String name, String scopes, OffsetDateTime createdAt,
                      OffsetDateTime lastUsedAt, OffsetDateTime expiresAt) {}

    @PostMapping("/connections")
    List<Connection> list(@AuthenticationPrincipal UserAccountPrincipal p,
                          @RequestHeader("X-Learning-Account") UUID owner) {
        if (!p.userId().equals(owner)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return db.query("""
            select c.id,a.registered_client_id,a.authorized_scopes,c.created_at,c.last_used_at,c.expires_at
            from ai_connection c join oauth2_authorization a on a.id=c.id
            where c.owner_id=? and c.security_version=? and c.expires_at>current_timestamp
            and a.access_token_issued_at is not null order by c.created_at desc
            """, (rs,i) -> {
                var client=clients.findById(rs.getString(2));
                return new Connection(rs.getString(1),client==null ? "已移除应用" : client.getClientName(),
                        rs.getString(3),rs.getObject(4,OffsetDateTime.class),rs.getObject(5,OffsetDateTime.class),
                        rs.getObject(6,OffsetDateTime.class));
            },owner,p.securityVersion());
    }

    @Transactional
    @PostMapping("/connections/{id}/revoke")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revoke(@AuthenticationPrincipal UserAccountPrincipal p, @RequestHeader("X-Learning-Account") UUID owner,
                @PathVariable String id) {
        if (!p.userId().equals(owner)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        db.update("delete from oauth2_authorization where id=? and id in (select id from ai_connection where owner_id=?)",id,owner);
    }
}
