package com.languagelean.accounts;

import java.nio.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

/** 使用固定响应验证语音评分边界，不连接外部服务。 */
class PronunciationControllerTest {
    private final ObjectMapper json = new ObjectMapper();
    private final PronunciationController controller = new PronunciationController(json);

    @Test void distinguishesMissingAndZero() {
        String body = """
            {"RecognitionStatus":"Success","NBest":[{"PronScore":71,"AccuracyScore":70,
            "FluencyScore":80,"CompletenessScore":90,"Words":[{"Word":"もう","AccuracyScore":0,
            "ErrorType":"Mispronunciation"},{"Word":"帰る","ErrorType":"Omission"}]}]}
            """;
        var result = PronunciationController.parse(json.readTree(body));
        assertEquals(71,result.score());
        assertEquals(0.0,result.words().getFirst().score());
        assertNull(result.words().getLast().score());
        assertEquals("Omission",result.words().getLast().error());
        for(String invalid : List.of("{}",body.replace("71","101"),body.replace("71","null"),body.replace("Success","NoMatch")))
            assertThrows(IllegalArgumentException.class,()->PronunciationController.parse(json.readTree(invalid)));
    }

    @Test void validatesAudio() {
        var b = ByteBuffer.allocate(3244).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(0x46464952).putInt(3236).putInt(0x45564157).putInt(0x20746d66).putInt(16)
            .putInt(65537).putInt(16000).putInt(32000).putInt(1048578).putInt(0x61746164).putInt(3200);
        assertTrue(PronunciationController.valid(b.array()));
        b.putInt(24,44100);
        assertFalse(PronunciationController.valid(b.array()));
        assertFalse(PronunciationController.valid(new byte[1920046]));
    }

    @Test void requiresOwnerConsentAndLimitsRequests() {
        var id = UUID.randomUUID();
        var principal = new UserAccountPrincipal(id,"test","","",true,false,0,List.of());
        controller.owner=id.toString();
        controller.resource="test";
        controller.key="mock";
        controller.limit=1;
        assertFalse(controller.status(principal).get("enabled"));
        controller.enabled=true;
        assertTrue(controller.status(principal).get("enabled"));
        for(var user : List.of(id,UUID.randomUUID())) {
            var input = new PronunciationController.Input(user,id,!user.equals(id),"文",null);
            assertEquals(403,assertThrows(ResponseStatusException.class,()->controller.assess(principal,input)).getStatusCode().value());
        }
        controller.reserve(id);
        assertEquals(409,assertThrows(ResponseStatusException.class,()->controller.reserve(id)).getStatusCode().value());
        assertEquals(429,assertThrows(ResponseStatusException.class,()->controller.reserve(UUID.randomUUID())).getStatusCode().value());
    }
}
