package com.languagelean.accounts;

import java.time.Instant;
import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Single-instance grants. Restarting the API invalidates all credentials. */
@RestController
class BridgeGrants {
    private record Entry(UUID owner, long version, Instant until, boolean pending, boolean inbox) {}
    record Code(String code, Instant expiresAt) {}
    record Grant(String accessToken, Instant expiresAt, boolean inbox) {}
    record Redemption(String code) {}
    record Status(Instant expiresAt, boolean pending, boolean inbox) {}
    private final Map<String, Entry> entries = new HashMap<>();
    private final AccountSessionService accounts;

    BridgeGrants(AccountSessionService accounts) { this.accounts = accounts; }

    private static ResponseStatusException denied() {
        return new ResponseStatusException(HttpStatus.FORBIDDEN);
    }

    private synchronized Entry lookup(String key, boolean pending) {
        if (key == null || key.length() > 128) throw denied();
        Entry entry = entries.get(AccountSecrets.digest(key));
        if (entry == null || entry.pending != pending || !entry.until.isAfter(Instant.now())) throw denied();
        return entry;
    }

    private UserAccountPrincipal validate(Entry entry) {
        var p = accounts.principal(entry.owner);
        if (p == null || !p.enabled() || p.mustChangePassword() || p.securityVersion() != entry.version) throw denied();
        return p;
    }

    UserAccountPrincipal resolve(String key) {
        return validate(lookup(key, false));
    }

    UserAccountPrincipal resolveInbox(String key) {
        var entry = lookup(key, false);
        if (!entry.inbox) throw denied();
        return validate(entry);
    }

    private void check(UserAccountPrincipal p, UUID owner) {
        if (!p.userId().equals(owner) || p.mustChangePassword()) throw denied();
        Instant now = Instant.now();
        entries.values().removeIf(e -> !e.until.isAfter(now) || (e.owner.equals(owner) && e.version != p.securityVersion()));
    }

    @PostMapping("/api/v1/bridge/code")
    synchronized Code issue(@AuthenticationPrincipal UserAccountPrincipal p,
                            @RequestParam(defaultValue="false") boolean inbox,
                            @RequestHeader("X-Learning-Account") UUID owner) {
        revoke(p, owner);
        var code = new Code(AccountSecrets.token(), Instant.now().plusSeconds(300));
        entries.put(AccountSecrets.digest(code.code), new Entry(owner, p.securityVersion(), code.expiresAt, true, inbox));
        return code;
    }

    @PostMapping("/api/v1/bridge/revoke")
    synchronized Status revoke(@AuthenticationPrincipal UserAccountPrincipal p,
                              @RequestHeader("X-Learning-Account") UUID owner) {
        check(p, owner);
        entries.values().removeIf(e -> e.owner.equals(owner));
        return new Status(null, false, false);
    }

    @PostMapping("/api/v1/bridge/status")
    synchronized Status status(@AuthenticationPrincipal UserAccountPrincipal p,
                              @RequestHeader("X-Learning-Account") UUID owner) {
        check(p, owner);
        return entries.values().stream().filter(e -> e.owner.equals(owner))
                .map(e -> new Status(e.until, e.pending, e.inbox)).findFirst().orElse(new Status(null, false, false));
    }

    @PostMapping("/api/integration/v1/bind")
    Grant bind(@RequestBody Redemption request) {
        var entry = lookup(request.code, true);
        validate(entry);
        synchronized (this) {
            if (lookup(request.code, true) != entry) throw denied();
            entries.remove(AccountSecrets.digest(request.code));
            var grant = new Grant(AccountSecrets.token(), Instant.now().plusSeconds(30 * 86400L), entry.inbox);
            entries.put(AccountSecrets.digest(grant.accessToken), new Entry(entry.owner, entry.version, grant.expiresAt, false, entry.inbox));
            return grant;
        }
    }
}
