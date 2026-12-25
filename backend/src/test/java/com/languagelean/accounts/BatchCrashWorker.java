package com.languagelean.accounts;

import java.io.*;
import java.nio.file.Path;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestContextManager;
import static org.junit.jupiter.api.Assertions.*;

/** Only runs against the disposable cluster provisioned by postgres.ps1. */
final class BatchCrashWorker {
    public static void main(String[] args) {
        try {
            if(!Boolean.getBoolean("ai.pg.test")) throw new IllegalStateException();
            var input=new DataInputStream(System.in);
            AiOAuthIntegrationTest.key=Path.of(input.readUTF());
            AiOAuthIntegrationTest.serviceKey=input.readUTF();
            var test=new AiOAuthIntegrationTest();
            test.access.put("two",input.readUTF());
            String body=input.readUTF();
            new TestContextManager(AiOAuthIntegrationTest.class).prepareTestInstance(test);
            var reply=test.gatewayResponse("two","submission",test.json.readTree(body));
            // The parent should have terminated this process before the response.
            System.exit(reply.statusCode()/100);
        } catch(Throwable failure) {
            System.exit(10);
        }
    }

    static void interrupt(JdbcTemplate db,UUID event,Path key,String serviceKey,String token,String body) throws Exception {
        assertTrue(Boolean.getBoolean("ai.pg.test"));
        assertTrue(db.queryForObject("select current_user",String.class).matches("ll_test_[0-9a-f]{32}"));
        db.execute("""
            create function test_pause_receipt() returns trigger language plpgsql as $$
            begin
              if new.event_id = '%s' then
                perform pg_advisory_xact_lock(7182, 351);
              end if;
              return new;
            end $$
            """.formatted(event));
        try {
            db.execute("""
                create trigger test_pause before insert on ai_submission_event
                for each row execute function test_pause_receipt()
                """);
            try(var lock=db.getDataSource().getConnection()) {
                lock.setAutoCommit(false);
                try(var statement=lock.createStatement()) {
                    statement.execute("select pg_advisory_xact_lock(7182, 351)");
                    runUntilBlocked(db,key,serviceKey,token,body);
                } finally {
                    lock.rollback();
                }
            }
        } finally {
            db.execute("drop trigger if exists test_pause on ai_submission_event");
            db.execute("drop function test_pause_receipt()");
        }
    }

    private static void runUntilBlocked(JdbcTemplate db,Path key,String serviceKey,String token,String body) throws Exception {
        var process=new ProcessBuilder(Path.of(System.getProperty("java.home"),"bin","java").toString(),
            "-Dai.pg.test=true","-cp",System.getProperty("java.class.path"),BatchCrashWorker.class.getName())
            .redirectOutput(ProcessBuilder.Redirect.DISCARD).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        try {
            try(var out=new DataOutputStream(process.getOutputStream())) {
                for(String value:new String[]{key.toString(),serviceKey,token,body}) out.writeUTF(value);
            }
            long deadline=System.nanoTime()+TimeUnit.SECONDS.toNanos(90);
            while(System.nanoTime()<deadline) {
                if(!process.isAlive()) fail("Worker exited early with code "+process.exitValue());
                if(db.queryForObject("""
                    select exists(select 1 from pg_locks where locktype='advisory'
                    and classid=7182 and objid=351 and objsubid=2 and not granted)
                    """,Boolean.class)) return;
                Thread.sleep(100);
            }
            fail("Worker did not reach second receipt");
        } finally {
            process.destroyForcibly();
            assertTrue(process.waitFor(15,TimeUnit.SECONDS),"Test worker still running");
        }
    }
}
