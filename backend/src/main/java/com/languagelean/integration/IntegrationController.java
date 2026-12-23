package com.languagelean.integration;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.time.Instant;
import java.util.Objects;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/integration")
class IntegrationController {
    private static final int LIMIT = 1024 * 1024;
    private final ObjectMapper json;

    IntegrationController(ObjectMapper json) {
        this.json = json;
    }

    record Status(String status, Instant serverTime, String version) {}

    @GetMapping(value = "/ping", produces = "application/json")
    Status ping() {
        return new Status("ok", Instant.now(), Objects.requireNonNullElse(
                getClass().getPackage().getImplementationVersion(), "dev"));
    }

    @PostMapping(value = "/echo", consumes = "application/json", produces = "application/json")
    ResponseEntity<byte[]> echo(HttpServletRequest request) throws IOException {
        byte[] body = request.getInputStream().readNBytes(LIMIT + 1);
        if (body.length > LIMIT) return ResponseEntity.status(413).build();
        try {
            var node = json.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(body);
            if (node == null || node.isMissingNode()) return ResponseEntity.badRequest().build();
        } catch (JacksonException invalid) {
            return ResponseEntity.badRequest().build();
        }
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_JSON).body(body);
    }
}
