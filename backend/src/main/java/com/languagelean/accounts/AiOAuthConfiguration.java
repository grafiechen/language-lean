package com.languagelean.accounts;

import com.nimbusds.jose.jwk.*;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.SecurityContext;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.*;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.oauth2.server.authorization.OAuth2AuthorizationServerConfigurer;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.server.authorization.*;
import org.springframework.security.oauth2.server.authorization.client.*;
import org.springframework.security.oauth2.server.authorization.settings.*;
import org.springframework.security.oauth2.server.authorization.token.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.*;
import org.springframework.transaction.support.TransactionTemplate;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "app.oauth.enabled", havingValue = "true")
@EnableConfigurationProperties(AiOAuthConfiguration.Settings.class)
class AiOAuthConfiguration {
    @ConfigurationProperties("app.oauth")
    record Settings(String issuer, String resource, String website, String keyFile, List<Client> clients) {}
    record Client(String id, String name, String redirect, String secretHash) {}

    static final String AUTHORIZE = "/oauth2/authorize";
    static final Set<String> SCOPES = Set.of("profile:read","knowledge:read","learning:read",
            "statistics:read","reviews:read","inbox:read","inbox:write","practice:read","practice:write",
            "assessment:read","assessment:write","sessions:read","sessions:write","activities:read",
            "activities:write","resources:read","resources:write","plans:read","plans:write");

    private static String https(String address, boolean origin) {
        URI uri = URI.create(address);
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null
                || address.contains("*") || uri.getFragment() != null || uri.getQuery() != null
                || (origin && !uri.getPath().isEmpty()))
            throw new IllegalArgumentException("Invalid OAuth HTTPS configuration");
        return address;
    }

    @Bean
    AuthorizationServerSettings aiServerSettings(Settings cfg) {
        https(cfg.website(), true);
        https(cfg.resource(), false);
        return AuthorizationServerSettings.builder().issuer(https(cfg.issuer(), true)).build();
    }

    @Bean
    RegisteredClientRepository aiClients(Settings cfg) {
        List<RegisteredClient> clients = new ArrayList<>();
        for (var c : cfg.clients()) {
            if (!c.id().matches("[a-zA-Z0-9_-]{1,64}") || c.name().isBlank()
                    || !c.secretHash().matches("\\{bcrypt}\\$2[aby]\\$[0-9]{2}\\$[./a-zA-Z0-9]{53}"))
                throw new IllegalArgumentException("Invalid OAuth client registration");
            clients.add(RegisteredClient.withId(c.id()).clientId(c.id()).clientName(c.name())
                    .clientSecret(c.secretHash()).clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_BASIC)
                    .redirectUri(https(c.redirect(), false))
                    .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                    .authorizationGrantType(AuthorizationGrantType.REFRESH_TOKEN)
                    .scopes(scopes -> scopes.addAll(SCOPES))
                    .clientSettings(ClientSettings.builder().requireProofKey(true).requireAuthorizationConsent(true).build())
                    .tokenSettings(TokenSettings.builder().authorizationCodeTimeToLive(Duration.ofSeconds(90))
                            .accessTokenTimeToLive(Duration.ofMinutes(5)).refreshTokenTimeToLive(Duration.ofDays(30))
                            .reuseRefreshTokens(false).build()).build());
        }
        return new InMemoryRegisteredClientRepository(clients);
    }

    @Bean
    JWKSource<SecurityContext> aiKeys(Settings cfg) throws Exception {
        var key = RSAKey.parse(Files.readString(Path.of(cfg.keyFile())));
        if (!key.isPrivate() || key.size() < 2048 || key.getKeyID() == null)
            throw new IllegalArgumentException("Expected private RSA JWK with kid");
        var keys = new JWKSet(key);
        return (selector, context) -> selector.select(keys);
    }

    @Bean
    OAuth2TokenCustomizer<JwtEncodingContext> aiClaims(Settings cfg) {
        // Spring Security's JDBC Jackson allowlist supports ArrayList across JDK versions.
        return context -> context.getClaims().audience(new ArrayList<>(List.of(cfg.resource())))
                .claim("client_id", context.getRegisteredClient().getClientId())
                .claim("connection_id", Objects.requireNonNull(context.getAuthorization()).getId());
    }

    @Bean
    AiAuthorizations aiGrants(JdbcTemplate db, RegisteredClientRepository clients) {
        return new AiAuthorizations(db, clients);
    }

    @Bean
    @Order(2)
    SecurityFilterChain aiChain(HttpSecurity http, Settings cfg, AccountSessionFilter sessions,
            JdbcTemplate db, TransactionTemplate transactions, RegisteredClientRepository clients,
            AiAuthorizations grants) throws Exception {
        var server = new OAuth2AuthorizationServerConfigurer();
        // Consent is bound to a single authorization. Never silently reuse a previous grant.
        var consent = new OAuth2AuthorizationConsentService() {
            public void save(OAuth2AuthorizationConsent value) {}
            public void remove(OAuth2AuthorizationConsent value) {}
            public OAuth2AuthorizationConsent findById(String client, String user) { return null; }
        };
        return http.securityMatcher(server.getEndpointsMatcher())
                .with(server, s -> s.authorizationService(grants).authorizationConsentService(consent)
                        .authorizationEndpoint(e -> e.consentPage("/api/v1/oauth/consent")))
                .requestCache(c -> c.disable())
                .securityContext(c -> c.securityContextRepository(new RequestAttributeSecurityContextRepository()))
                .addFilterAfter(new AiOAuthFilter(cfg, sessions, db, transactions, clients), SecurityContextHolderFilter.class)
                .authorizeHttpRequests(a -> a.anyRequest().authenticated()).build();
    }
}
