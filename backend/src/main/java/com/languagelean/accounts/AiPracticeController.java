package com.languagelean.accounts;

import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.OffsetDateTime;
import java.util.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@RestController
@ConditionalOnProperty(name="app.oauth.enabled",havingValue="true")
class AiPracticeController {
    private final AiReadGateway gateway;
    private final JdbcTemplate db;
    private final MobileStudyController mobile;
    private final ObjectMapper json;
    private final String key;
    private static final Set<String> READ=Set.of("knowledge:read","sessions:read","practice:read");
    private static final Set<String> WRITE=Set.of("sessions:write","practice:write");

    AiPracticeController(AiReadGateway gateway, JdbcTemplate db, MobileStudyController mobile,
                         ObjectMapper json, @Value("${app.mcp.service-key:}") String key) {
        this.gateway=gateway;
        this.db=db;
        this.mobile=mobile;
        this.json=json;
        this.key=key;
    }

    record Attempt(UUID attemptId,String targetId,String prompt,String verdict) {}
    record Session(UUID sessionId,int version,boolean closed,OffsetDateTime updatedAt,List<Attempt> attempts) {}
    record Target(String id,String prompt,String reading) {}
    record Receipt(String fingerprint,String json) {}

    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    private static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }

    private static UUID uuid(String value) {
        if(value==null) throw invalid();
        try { return UUID.fromString(value); }
        catch(IllegalArgumentException ex) { throw invalid(); }
    }

    private static String kana(String value) {
        String text=Normalizer.normalize(value,Normalizer.Form.NFKC).strip();
        StringBuilder result=new StringBuilder();
        text.codePoints().forEach(c->result.appendCodePoint(c>='ァ' && c<='ヶ' ? c-96 : c));
        return result.toString();
    }

    private List<Target> targets(MobileStudyController.Snapshot snapshot) {
        var data=snapshot.payload();
        if(data==null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if(!"mobile-1".equals(data.path("schemaVersion").asString("")) || !data.path("items").isArray()) throw conflict();
        var targets=new LinkedHashMap<String,Target>();
        var ambiguous=new HashSet<String>();
        var readings=new HashMap<String,String>();
        var ids=new HashSet<String>();
        for(var item:data.path("items")) {
            if(item.path("archived").asBoolean(false) || !"word".equals(item.path("kind").asString(""))) continue;
            String id=item.path("id").asString("");
            String word=item.path("word").asString("").strip();
            String reading=kana(item.path("reading").asString(""));
            if(id.isBlank() || id.length()>160 || word.length()>160 || !word.matches(".*[一-龯々].*")) continue;
            if(!ids.add(id)) throw conflict();
            if(!reading.equals(readings.computeIfAbsent(word,k->reading))) ambiguous.add(word);
            if(reading.matches("[ぁ-ゖー]{1,160}")) targets.put(id,new Target(id,word,reading));
        }
        return targets.values().stream().filter(t->!ambiguous.contains(t.prompt())).toList();
    }

    private List<Attempt> attempts(UUID session) {
        return db.query("select id,target_id,prompt,verdict from ai_practice_attempt where session_id=? order by position_no",
            (r,i)->new Attempt(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getString(4)),session);
    }

    private List<Session> sessions(UUID owner,UUID id,boolean openOnly,int limit) {
        String sql="select id,version,closed,updated_at from ai_practice_session where owner_id=?"
            +(id==null?"":" and id=?")+(openOnly?" and closed=false":"")+" order by updated_at desc,id limit ?";
        return db.query(sql,(r,i)->{
            var sid=r.getObject(1,UUID.class);
            return new Session(sid,r.getInt(2),r.getBoolean(3),r.getObject(4,OffsetDateTime.class),attempts(sid));
        },id==null?new Object[]{owner,limit}:new Object[]{owner,id,limit});
    }

    // No original answer in the receipt. A keyed fingerprint detects changed retries.
    private String fingerprint(Map<String,String> command) {
        try {
            var mac=Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(key.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal(json.writeValueAsBytes(new TreeMap<>(command))));
        } catch(java.security.GeneralSecurityException ex) { throw new IllegalStateException(ex); }
    }

    private void lock(UUID owner) {
        db.queryForObject("select id from user_account where id=? for update",UUID.class,owner);
    }

    @Transactional
    @PostMapping("/internal/ai/v1/practice")
    Object practice(HttpServletRequest req,@RequestBody Map<String,String> command) {
        String op=command.get("op");
        if(op==null || command.values().stream().anyMatch(Objects::isNull)) throw invalid();
        var access=gateway.check(req,"knowledge:read");
        UUID owner=access.owner().userId();
        var denied=new ResponseStatusException(HttpStatus.FORBIDDEN);
        if(!access.scopes().contains("practice:read")) throw denied;
        Set<String> readFields=switch(op) {
            case "weak" -> Set.of("op");
            case "candidates" -> Set.of("op","offset","revision");
            case "context" -> Set.of("op","scenario");
            case "history","resume" -> Set.of("op","sessionId");
            case "status" -> Set.of("op","requestId");
            default -> null;
        };
        if(readFields!=null && !readFields.containsAll(command.keySet())) throw invalid();
        if(op.equals("context") && !"SESSION_RESUME".equals(command.getOrDefault("scenario","SESSION_RESUME"))) throw invalid();
        if(op.equals("weak")) {
            var counts=new HashMap<Target,int[]>();
            db.query("""
                    select a.target_id,a.prompt,a.expected_reading,a.verdict,count(*)
                    from ai_practice_attempt a join ai_practice_session s on s.id=a.session_id
                    where s.owner_id=? and a.verdict in ('MATCH','MISMATCH')
                    group by a.target_id,a.prompt,a.expected_reading,a.verdict
                    """, (org.springframework.jdbc.core.RowCallbackHandler) r -> {
                        var identity=new Target(r.getString(1),r.getString(2),r.getString(3));
                        counts.computeIfAbsent(identity,k->new int[2])[r.getString(4).equals("MATCH")?0:1]=r.getInt(5);
                    },owner);
            record Weak(String targetId,String prompt,int samples,int mismatches) {}
            var weak=new ArrayList<Weak>();
            for(var target:targets(mobile.load(access.owner()))) {
                var pair=counts.get(target);
                if(pair!=null && pair[1]>0) weak.add(new Weak(target.id(),target.prompt(),pair[0]+pair[1],pair[1]));
            }
            weak.sort(Comparator.comparingInt(Weak::mismatches).reversed().thenComparing(Weak::targetId));
            return Map.of("targets",weak.stream().limit(20).toList());
        }
        if(op.equals("candidates")) {
            var snapshot=mobile.load(access.owner());
            int offset;
            try { offset=Integer.parseInt(command.getOrDefault("offset","0")); }
            catch(NumberFormatException ex) { throw invalid(); }
            if(offset<0 || (offset>0 && !command.containsKey("revision"))) throw invalid();
            if(command.containsKey("revision") && !uuid(command.get("revision")).equals(snapshot.revision())) throw conflict();
            var all=targets(snapshot);
            return Map.of("targets",all.stream().skip(offset).limit(20)
                .map(t->Map.of("targetId",t.id(),"prompt",t.prompt())).toList(),
                "revision",snapshot.revision(),"hasMore",(long)offset+20<all.size());
        }
        if(!access.scopes().containsAll(READ)) throw denied;
        if(op.equals("context")) {
            if(!access.scopes().contains("learning:read")) throw denied;
            var active=sessions(owner,null,true,1);
            var latest=active.isEmpty()?sessions(owner,null,false,1):active;
            String next=active.isEmpty()?"START":active.getFirst().attempts().stream()
                .anyMatch(a->a.verdict().equals("PENDING"))?"ANSWER":
                active.getFirst().attempts().size()>=50?"FINISH":"NEXT";
            return Map.of("scenario","SESSION_RESUME","next",next,"sessions",latest);
        }
        if(op.equals("resume") || op.equals("history")) {
            var id=command.containsKey("sessionId")?uuid(command.get("sessionId")):null;
            return Map.of("sessions",sessions(owner,id,id==null && op.equals("resume"),op.equals("resume")?1:5));
        }
        if(!access.scopes().containsAll(WRITE)) throw denied;
        UUID request=uuid(command.get("requestId"));
        if(!op.equals("status")) {
            lock(owner);
            // An account or authorization may have been revoked while waiting for another writer.
            gateway.check(req,"practice:write");
        }
        var saved=db.query("select fingerprint,result_json from ai_practice_receipt where connection_id=? and request_id=?",
            (r,i)->new Receipt(r.getString(1),r.getString(2)),access.id(),request);
        if(!saved.isEmpty()) {
            if(!op.equals("status") && !saved.getFirst().fingerprint().equals(fingerprint(command))) throw conflict();
            return json.readTree(saved.getFirst().json());
        }
        if(op.equals("status")) return Map.of("status","NOT_RECORDED");
        Set<String> fields=switch(op){
            case "start" -> Set.of("op","requestId","targetId");
            case "next" -> Set.of("op","requestId","sessionId","version","targetId");
            case "answer" -> Set.of("op","requestId","sessionId","version","attemptId","answer");
            case "finish" -> Set.of("op","requestId","sessionId","version");
            default -> throw invalid();
        };
        if(!fields.equals(command.keySet())) throw invalid();
        UUID sid;
        int version;
        List<Attempt> rows;
        if(op.equals("start")) {
            if(!sessions(owner,null,true,1).isEmpty()) throw conflict();
            sid=UUID.randomUUID();
            db.update("insert into ai_practice_session(id,owner_id,version) values(?,?,1)",sid,owner);
            rows=List.of();
            version=1;
        } else {
            sid=uuid(command.get("sessionId"));
            var current=sessions(owner,sid,true,1);
            if(current.isEmpty() || !Integer.toString(current.getFirst().version()).equals(command.get("version"))) throw conflict();
            rows=current.getFirst().attempts();
            version=current.getFirst().version()+1;
        }
        var pending=rows.stream().filter(a->a.verdict().equals("PENDING")).findFirst();
        if(op.equals("answer")) {
            var attempt=pending.orElseThrow(AiPracticeController::conflict);
            if(!attempt.attemptId().equals(uuid(command.get("attemptId")))) throw conflict();
            String answer=kana(command.get("answer"));
            if(!answer.matches("[ぁ-ゖー]{1,160}")) throw invalid();
            String expected=db.queryForObject("select expected_reading from ai_practice_attempt where id=?",String.class,attempt.attemptId());
            db.update("update ai_practice_attempt set verdict=? where id=?",expected.equals(answer)?"MATCH":"MISMATCH",attempt.attemptId());
        } else if(op.equals("finish")) {
            pending.ifPresent(a->db.update("update ai_practice_attempt set verdict='SKIPPED' where id=?",a.attemptId()));
        } else {
            if(pending.isPresent() || rows.size()>=50) throw conflict();
            var target=targets(mobile.load(access.owner())).stream().filter(t->t.id().equals(command.get("targetId")))
                .findFirst().orElseThrow(AiPracticeController::conflict);
            db.update("insert into ai_practice_attempt(id,session_id,position_no,target_id,prompt,expected_reading) values(?,?,?,?,?,?)",
                UUID.randomUUID(),sid,rows.size()+1,target.id(),target.prompt(),target.reading());
        }
        db.update("update ai_practice_session set version=?,closed=?,updated_at=current_timestamp where id=? and owner_id=?",
            version,op.equals("finish"),sid,owner);
        var result=Map.of("status","SAVED","requestId",request,"sessionId",sid,"version",version,"closed",op.equals("finish"),
            "attempt",attempts(sid).getLast());
        db.update("insert into ai_practice_receipt(connection_id,request_id,session_id,fingerprint,result_json) values(?,?,?,?,?)",
            access.id(),request,sid,fingerprint(command),json.writeValueAsString(result));
        return result;
    }

    @PostMapping("/api/v1/oauth/practice")
    List<Session> recent(@AuthenticationPrincipal UserAccountPrincipal user,@RequestHeader("X-Learning-Account") UUID owner) {
        if(!owner.equals(user.userId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        return sessions(owner,null,false,20);
    }

    @PostMapping("/api/v1/oauth/practice/{session}/exclude/{attempt}")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void exclude(@AuthenticationPrincipal UserAccountPrincipal user,@RequestHeader("X-Learning-Account") UUID owner,
                 @PathVariable UUID session,@PathVariable UUID attempt,@RequestParam int version) {
        if(!owner.equals(user.userId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        lock(owner);
        if(db.update("""
            update ai_practice_session set version=version+1, updated_at=current_timestamp
            where id=? and owner_id=? and version=?
            """,session,owner,version)!=1) throw conflict();
        if(db.update("""
            update ai_practice_attempt set verdict='EXCLUDED'
            where session_id=? and id=? and verdict in ('MATCH','MISMATCH')
            """,session,attempt)!=1) throw conflict();
    }

    @PostMapping("/api/v1/oauth/practice/{session}/delete")
    @Transactional
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@AuthenticationPrincipal UserAccountPrincipal user,@RequestHeader("X-Learning-Account") UUID owner,
                @PathVariable UUID session,@RequestParam int version) {
        if(!owner.equals(user.userId())) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        lock(owner);
        if(db.update("delete from ai_practice_session where id=? and owner_id=? and version=?",session,owner,version)!=1) throw conflict();
    }
}
