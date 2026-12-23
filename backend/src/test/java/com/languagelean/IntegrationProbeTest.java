package com.languagelean;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "spring.datasource.url=jdbc:h2:mem:probe;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
    "spring.datasource.username=sa", "spring.datasource.password=",
    "spring.flyway.enabled=false",
    "spring.sql.init.mode=always",
    "spring.sql.init.schema-locations=classpath:db/migration/V1__language_configuration.sql,classpath:db/migration/V2__user_accounts.sql,classpath:db/migration/V3__dictionary.sql,classpath:db/migration/V4__language_edit_version.sql,classpath:db/migration/V5__dictionary_import.sql,classpath:db/migration/V6__system_dictionary.sql,classpath:db/migration/V7__dictionary_source_release.sql,classpath:db/migration/V8__learning_items_and_wordbooks.sql,classpath:db/migration/V9__review_events.sql,classpath:audio/v10-h2.sql,classpath:db/migration/V11__personal_entry_overrides.sql,classpath:db/migration/V12__private_entries.sql,classpath:db/migration/V13__personal_pronunciations_and_examples.sql,classpath:db/migration/V14__dictionary_contributions.sql,classpath:dictionary/v15-h2.sql,classpath:db/migration/V16__native_language.sql,classpath:accounts/v17-h2.sql,classpath:db/migration/V18__account_closure.sql,classpath:db/migration/V19__audio_feedback.sql,classpath:db/migration/V20__password_transport_keys.sql,classpath:db/migration/V21__audio_generation_usage.sql,classpath:db/migration/V22__database_backups.sql,classpath:db/migration/V25__login_session.sql"
})
class IntegrationProbeTest {
    private static final String TOKEN = java.util.UUID.randomUUID().toString();
    private static final String PING = "/api/integration/ping";
    private static final String ECHO = "/api/integration/echo";
    @Value("${local.server.port}") int port;
    private final HttpClient client = HttpClient.newHttpClient();

    @org.springframework.test.context.DynamicPropertySource
    static void configure(org.springframework.test.context.DynamicPropertyRegistry properties) {
        properties.add("INTEGRATION_BEARER_TOKEN", () -> TOKEN);
    }

    private HttpResponse<String> send(String path, String token, String body) throws Exception {
        var req = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (token != null) req.header("Authorization", "Bearer " + token);
        if (body != null) req.header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body));
        return client.send(req.build(), HttpResponse.BodyHandlers.ofString());
    }

    @Test void authenticationIsIsolated() throws Exception {
        for (String path : java.util.List.of(PING, ECHO)) {
            for (String token : new String[]{null, "invalid-probe"}) {
                var result = send(path, token, path.equals(ECHO) ? "{" : null);
                assertEquals(401, result.statusCode());
                assertEquals("Bearer", result.headers().firstValue("WWW-Authenticate").orElse(""));
                assertEquals("{\"code\":\"UNAUTHORIZED\"}", result.body());
            }
        }
        assertEquals(401, send("/api/v1/learning/mobile", TOKEN, null).statusCode());
        var ping = send(PING, TOKEN, null);
        assertEquals(200, ping.statusCode());
        assertTrue(ping.headers().allValues("Set-Cookie").isEmpty());
        assertFalse(ping.body().contains(TOKEN));
        var data = new tools.jackson.databind.ObjectMapper().readTree(ping.body());
        assertEquals("ok", data.path("status").asString());
        java.time.Instant.parse(data.path("serverTime").asString());
        assertFalse(data.path("version").asString().isBlank());
    }

    @Test void preservesOriginalJson() throws Exception {
        String item = "{ \"中文\":\"学习\", \"日本語\":[\"仮名\",\"かな\",\"カナ\",null,true,9007199254740993] }";
        for (String body : java.util.List.of(item, "[" + (item + ",").repeat(999) + item + "]", "null", "123.00", "\"漢字\"")) {
            var result = send(ECHO, TOKEN, body);
            assertEquals(200, result.statusCode());
            assertTrue(result.body().equals(body));
            assertTrue(result.headers().allValues("Set-Cookie").isEmpty());
        }
        for (String invalid : java.util.List.of("", "{", "{} []"))
            assertEquals(400, send(ECHO, TOKEN, invalid).statusCode());
        assertEquals(413, send(ECHO, TOKEN, "\"" + "a".repeat(1048576) + "\"").statusCode());
    }
}
