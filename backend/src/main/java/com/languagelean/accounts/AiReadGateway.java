package com.languagelean.accounts;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.server.authorization.client.RegisteredClientRepository;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** 服务端重查实际签发的令牌、连接与账户。请求中没有用户选择器。 */
@RestController
@ConditionalOnProperty(name="app.oauth.enabled", havingValue="true")
@RequestMapping("/internal/ai/v1")
class AiReadGateway {
    private final AiAuthorizations grants;
    private final RegisteredClientRepository clients;
    private final AccountSessionService accounts;
    private final BridgeQueries queries;
    private final JdbcTemplate db;
    private final MobileStudyController mobile;

    AiReadGateway(AiAuthorizations grants, RegisteredClientRepository clients, AccountSessionService accounts,
                  BridgeQueries queries, JdbcTemplate db, MobileStudyController mobile) {
        this.mobile = mobile;
        this.grants = grants;
        this.clients = clients;
        this.accounts = accounts;
        this.queries = queries;
        this.db = db;
    }

    record Access(String id, UserAccountPrincipal owner, Set<String> scopes) {}

    Access check(HttpServletRequest req, String scope) {
        var denied = new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String id = req.getHeader("X-AI-Connection");
        String digest = req.getHeader("X-AI-Access-Digest");
        if (id == null || !id.matches("[a-zA-Z0-9_-]{1,100}") ||
                digest == null || !digest.matches("[0-9a-f]{64}")) throw denied;
        var auth = grants.findById(id);
        if (auth == null || clients.findById(auth.getRegisteredClientId()) == null ||
                auth.getAccessToken() == null || !auth.getAccessToken().isActive()) throw denied;
        var token = auth.getAccessToken().getToken();
        if (!MessageDigest.isEqual(AccountSecrets.digest(token.getTokenValue()).getBytes(StandardCharsets.US_ASCII),
                digest.getBytes(StandardCharsets.US_ASCII))) throw denied;
        if (scope != null && !token.getScopes().contains(scope))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var owner = accounts.principal(UUID.fromString(auth.getPrincipalName()));
        if (owner == null || !owner.enabled() || owner.mustChangePassword()) throw denied;
        return new Access(id, owner, token.getScopes());
    }

    @GetMapping("/access")
    @Transactional
    Map<String,Object> access(HttpServletRequest req) {
        var access = check(req, null);
        db.update("update ai_connection set last_used_at=current_timestamp where id=?", access.id());
        return Map.of("scopes", access.scopes());
    }

    @GetMapping("/collections")
    @Transactional(readOnly=true)
    Map<String,Object> collections(HttpServletRequest req, @RequestParam(defaultValue="0") int offset,
                                    @RequestParam(defaultValue="20") int limit,
                                    @RequestParam(required=false) UUID revision) {
        var access = check(req, "knowledge:read");
        if (offset < 0 || limit < 1 || limit > 50 || (offset != 0 && revision == null))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var result = queries.booksFor(access.owner());
        if (revision != null && !revision.equals(result.get("revision")))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        var books = (Collection<?>) result.get("books");
        var page = books.stream().skip(offset).limit(limit).toList();
        return Map.of("revision", result.get("revision"), "books", page, "hasMore", (long)offset+limit < books.size());
    }

    private static String normalize(String value) {
        return java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFKC)
                .strip().toLowerCase(Locale.ROOT);
    }

    @GetMapping("/knowledge")
    @Transactional(readOnly=true)
    Map<String,Object> knowledge(HttpServletRequest req, @RequestHeader("X-AI-Query") String encoded,
            @RequestParam(defaultValue="0") int offset, @RequestParam(defaultValue="10") int limit,
            @RequestParam(required=false) UUID revision, @RequestParam(required=false) String kind) {
        var access = check(req, "knowledge:read");
        var invalid = new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if (offset < 0 || limit < 1 || limit > 50 || (offset > 0 && revision == null)
                || (kind != null && !Set.of("word","sentence").contains(kind)) || encoded.length()>900) throw invalid;
        String query;
        try {
            query = normalize(new String(Base64.getUrlDecoder().decode(encoded),StandardCharsets.UTF_8));
        } catch (IllegalArgumentException e) { throw invalid; }
        if (query.isBlank() || query.length()>160) throw invalid;
        var snapshot = mobile.load(access.owner());
        var data = snapshot.payload();
        if (data == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (!"mobile-1".equals(data.path("schemaVersion").asString("")) || !data.path("items").isArray()
                || (revision!=null && !revision.equals(snapshot.revision())))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        var matches = new ArrayList<Map<String,String>>();
        boolean more = false;
        for (var item : data.path("items")) {
            String type = item.path("kind").asString("");
            if (item.path("archived").asBoolean(false) || !Set.of("word","sentence").contains(type)
                    || (kind!=null && !kind.equals(type))) continue;
            String term = item.path("word").asString("");
            String reading = item.path("reading").asString("");
            String meaning = item.path("meaning").asString("");
            if (!normalize(term).contains(query) && !normalize(reading).contains(query)
                    && !normalize(meaning).contains(query)) continue;
            if (offset>0) { offset--; continue; }
            if (matches.size()==limit) { more=true; break; }
            matches.add(Map.of("id",item.path("id").asString(""),"kind",type,
                    "word",term,"reading",reading,"meaning",meaning));
        }
        return Map.of("revision",snapshot.revision(),"matches",matches,"hasMore",more);
    }

    @GetMapping("/detail")
    @Transactional(readOnly=true)
    Map<String,Object> detail(HttpServletRequest req,@RequestParam UUID id) {
        var snapshot=mobile.load(check(req,"knowledge:read").owner());
        var data=snapshot.payload();
        if(data==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!"mobile-1".equals(data.path("schemaVersion").asString("")) || !data.path("items").isArray())
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        for(var row:data.path("items")) {
            if(!id.toString().equals(row.path("id").asString("")) || row.path("archived").asBoolean(false)) continue;
            return Map.of("id",id,"revision",snapshot.revision(),"kind",row.path("kind").asString(""),
                "word",row.path("word").asString(""),"reading",row.path("reading").asString(""),
                "meaning",row.path("meaning").asString(""),"example",row.path("example").asString(""));
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }

    @GetMapping("/stats")
    @Transactional(readOnly=true)
    Map<String,Object> stats(HttpServletRequest req, @RequestParam LocalDate from, @RequestParam LocalDate to) {
        var access = check(req, "statistics:read");
        if (to.toEpochDay()-from.toEpochDay() >= 90) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return queries.statsFor(access.owner(), from, to);
    }
}
