import {createLocalJWKSet} from 'jose';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createService} from '../dist/server.js';
import {rpc} from './request.mjs';

let input='';
for await(const chunk of process.stdin) input+=chunk;
const [port,serviceKey,token]=JSON.parse(input);
const gateway='http://127.0.0.1:'+port;
const keys=createLocalJWKSet(await (await fetch(gateway+'/oauth2/jwks')).json());
const server=createService({issuer:'https://api.example.com',resource:'https://mcp.example.com/mcp',
  keys,gateway,serviceKey,origins:[]});
server.listen(0,'127.0.0.1');
await once(server,'listening');

async function tool(name,args={}){
  const reply=await rpc(server,token,'tools/call',{name,arguments:args});
  const result=reply.body?.result;
  assert.ok(result?.structuredContent && !result.isError,name+' HTTP '+reply.status);
  return result.structuredContent;
}
const resume=()=>tool('get_learning_context',{scenario:'SESSION_RESUME'});
const edit=({sessionId,version})=>({sessionId,version,requestId:randomUUID()});
const answer=(state,attempt,value)=>tool('record_practice_result',
  {...edit(state),attemptId:attempt.attemptId,answer:value});

try {
  const {next,sessions}=await resume();
  if(next==='START'){
    const {targetId}=(await tool('get_practice_candidates')).targets.find(t=>t.prompt==='天気');
    let state=await tool('start_learning_session',{requestId:randomUUID(),targetId});
    for(let i=0;i<5;i++){
      if(i) state=await tool('present_practice_question',{...edit(state),targetId});
      state=await answer(state,state.attempt,i===0?'あめ':'てんき');
    }
    assert.equal(state.version,10);
  }else{
    const active=sessions[0];
    assert.equal(active.closed,false);
    assert.deepEqual(active,(await tool('get_learning_session')).sessions[0]);
    const verdicts=active.attempts.map(a=>a.verdict);
    assert.deepEqual(verdicts.slice(0,5),['MISMATCH','MATCH','MATCH','MATCH','MATCH']);
    if(next==='NEXT'){
      assert.equal(verdicts.length,5);
      const targetId=active.attempts[0].targetId;
      const question=await tool('present_practice_question',{...edit(active),targetId});
      assert.equal(question.attempt.verdict,'PENDING');
      assert.equal(question.sessionId,active.sessionId);
    }else{
      assert.equal(next,'ANSWER');
      assert.equal(verdicts.length,6);
      assert.equal(verdicts[5],'PENDING');
      const result=await answer(active,active.attempts[5],'てんき');
      assert.equal(result.attempt.verdict,'MATCH');
      await tool('submit_learning_session',edit(result));
      const closed=await resume();
      assert.equal(closed.next,'START');
      assert.equal(closed.sessions[0].sessionId,active.sessionId);
      assert.equal(closed.sessions[0].closed,true);
      assert.deepEqual((await tool('get_learning_session')).sessions,[]);
    }
  }
}finally{
  server.close();
}
