package com.languagelean.accounts;

import java.net.URI;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** 日语短句发音评测。独立授权、默认关闭，录音仅在本次请求内转发。 */
@RestController
@RequestMapping("/api/v1/pronunciation")
class PronunciationController {
    private final ObjectMapper json;
    @Value("${LL_SPEECH_ENABLED:false}") boolean enabled;
    @Value("${LL_SPEECH_USER:}") String owner;
    @Value("${LL_SPEECH_RESOURCE:}") String resource;
    @Value("${LL_SPEECH_KEY:}") String key;
    @Value("${LL_SPEECH_DAY_COUNT:20}") int limit;
    private LocalDate day;
    private final Set<UUID> requests = new HashSet<>();

    PronunciationController(ObjectMapper json) { this.json = json; }
    record Input(UUID userId, UUID requestId, boolean confirmed, String reference, byte[] wav) {}
    record Word(String word, Double score, String error) {}
    record Assessment(double score, double accuracy, double fluency, double completeness, List<Word> words) {}

    private boolean allowed(UUID userId) {
        return enabled && userId.toString().equals(owner) && !key.isBlank() && limit>0
            && resource.matches("[a-zA-Z0-9][a-zA-Z0-9-]{0,62}");
    }

    @GetMapping
    Map<String,Boolean> status(@AuthenticationPrincipal UserAccountPrincipal principal) {
        return Map.of("enabled",allowed(principal.userId()));
    }

    /** 单进程按东京日期限制调用，失败也计次，避免自动重试产生额外费用。 */
    synchronized void reserve(UUID id) {
        LocalDate today=LocalDate.now(ZoneId.of("Asia/Tokyo"));
        if (!today.equals(day)) { requests.clear(); day=today; }
        if (requests.contains(id)) throw new ResponseStatusException(HttpStatus.CONFLICT);
        if (requests.size()>=limit) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS);
        requests.add(id);
    }

    /** 只允许本站编码器输出的 16 kHz 单声道 PCM WAV，不接收任意媒体地址。 */
    static boolean valid(byte[] bytes) {
        if (bytes==null || bytes.length<3244 || bytes.length>1920044 || bytes.length%2!=0) return false;
        var b=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        return b.getInt()==0x46464952 && b.getInt()==bytes.length-8 && b.getInt()==0x45564157
            && b.getInt()==0x20746d66 && b.getInt()==16 && b.getShort()==1 && b.getShort()==1
            && b.getInt()==16000 && b.getInt()==32000 && b.getShort()==2 && b.getShort()==16
            && b.getInt()==0x61746164 && b.getInt()==bytes.length-44;
    }

    @PostMapping
    Assessment assess(@AuthenticationPrincipal UserAccountPrincipal principal,@RequestBody Input input) {
        if (!allowed(principal.userId()) || !principal.userId().equals(input.userId()) || !input.confirmed())
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (input.requestId()==null || input.reference()==null || input.reference().isBlank()
                || input.reference().length()>300 || !valid(input.wav()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        reserve(input.requestId());
        try (var client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).build()) {
            String options=Base64.getEncoder().encodeToString(json.writeValueAsBytes(Map.of(
                "ReferenceText",input.reference(),"GradingSystem","HundredMark","Granularity","Word",
                "Dimension","Comprehensive","EnableMiscue",true)));
            var request=HttpRequest.newBuilder(URI.create("https://"+resource+
                ".cognitiveservices.azure.com/stt/speech/recognition/conversation/cognitiveservices/v1?language=ja-JP&format=detailed"))
                .header("Ocp-Apim-Subscription-Key",key).header("Pronunciation-Assessment",options)
                .header("Content-Type","audio/wav; codecs=audio/pcm; samplerate=16000")
                .timeout(Duration.ofSeconds(45)).POST(HttpRequest.BodyPublishers.ofByteArray(input.wav())).build();
            var result=client.send(request,HttpResponse.BodyHandlers.ofString());
            if(result.statusCode()!=200) throw new IllegalArgumentException();
            return parse(json.readTree(result.body()));
        } catch(Exception ex) {
            if(ex instanceof InterruptedException)Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY);
        }
    }

    /** 不填补缺失分数，错误响应不能生成模拟评价。 */
    private static double score(JsonNode row,String field) {
        JsonNode value=row.path(field);
        if(!value.isNumber() || !(value.asDouble()>=0 && value.asDouble()<=100))throw new IllegalArgumentException();
        return value.asDouble();
    }
    static Assessment parse(JsonNode result) {
        if(!"Success".equals(result.path("RecognitionStatus").asString(""))) throw new IllegalArgumentException();
        var row=result.path("NBest").path(0);
        var words=new ArrayList<Word>();
        for (var part:row.path("Words")) {
            String word=part.path("Word").asString("");
            if(word.isBlank())throw new IllegalArgumentException();
            words.add(new Word(word,part.has("AccuracyScore")?score(part,"AccuracyScore"):null,part.path("ErrorType").asString("None")));
        }
        if(words.isEmpty())throw new IllegalArgumentException();
        return new Assessment(score(row,"PronScore"),score(row,"AccuracyScore"),score(row,"FluencyScore"),score(row,"CompletenessScore"),words);
    }
}
