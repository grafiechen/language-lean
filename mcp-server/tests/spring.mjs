import {createLocalJWKSet} from 'jose';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {createService} from '../dist/server.js';
import {rpc} from './request.mjs';

let input='';
for await(const chunk of process.stdin)input+=chunk;
const [port,serviceKey,token,second,reader]=JSON.parse(input);
const gateway='http://127.0.0.1:'+port;
const keys=createLocalJWKSet(await (await fetch(gateway+'/oauth2/jwks')).json());
const server=createService({issuer:'https://api.example.com',resource:'https://mcp.example.com/mcp',
  keys,gateway,serviceKey,origins:[]});
server.listen(0,'127.0.0.1');
await once(server,'listening');
try {
  const response=await rpc(server,token,'tools/call',{name:'list_dictionaries',arguments:{}});
  if(response.body?.result?.structuredContent?.books?.[0]?.name!=='受限词单')
    throw new Error('Spring MCP failed HTTP '+response.status);
  const stats=await rpc(server,second,'tools/call',{name:'get_learning_stats',arguments:{from:'2026-01-01',to:'2026-01-02'}});
  if(stats.body?.result?.structuredContent?.events!==0)throw new Error('Spring stats failed');
  async function search(args){
    const reply=await rpc(server,token,'tools/call',{name:'search_knowledge',arguments:args});
    if(JSON.stringify(reply).includes('secret-note'))throw new Error('Private note exposed');
    return reply.body.result.structuredContent;
  }
  for(const query of ['天気','てんき','天气']){
    const page=await search({query,limit:1});
    if(!page.hasMore||page.matches[0].id!=='a')throw new Error('First page mismatch');
    const next=await search({query,revision:page.revision,offset:1});
    if(next.matches.length!==1||next.matches[0].id!=='c')throw new Error('Archive or paging mismatch');
  }
  if((await search({query:'天気',kind:'sentence'})).matches.length!==1)throw new Error('Kind mismatch');
  if(await search({query:'天気',offset:1}))throw new Error('Missing revision accepted');
  async function tool(auth,name,args={},fail=false){
    const reply=await rpc(server,auth,'tools/call',{name,arguments:args});
    const result=reply.body?.result;
    assert.ok(result,`${name} HTTP ${reply.status}`);
    assert.equal(Boolean(result.isError),fail,name);
    return result.structuredContent;
  }
  const choices=await tool(token,'get_practice_candidates');
  const due=await tool(second,'get_due_reviews');
  assert.equal(due.total,1);
  assert.equal(due.cards[0].mode,'puzzle');
  const id=due.cards[0].id;
  assert.equal((await tool(second,'get_due_reviews',{asOf:due.asOf,revision:due.revision,offset:1})).cards.length,0);
  const reviews=await tool(second,'get_review_history',{id,mode:'puzzle'});
  assert.equal(reviews.events.length,1);
  assert.equal(reviews.events[0].rating,1);
  assert.ok(!JSON.stringify(reviews).includes('secret-response'));
  const detail=await tool(second,'get_knowledge_detail',{id});
  assert.equal(detail.word,'着きました。');
  assert.ok(!JSON.stringify(detail).includes('secret-note'));
  assert.deepEqual(choices.targets,[{targetId:'a',prompt:'天気'}]);
  assert.equal(choices.hasMore,false);
  assert.deepEqual((await tool(token,'get_practice_candidates',{offset:1,revision:choices.revision})).targets,[]);
  await tool(token,'get_practice_candidates',{offset:1},true);
  await tool(token,'get_practice_candidates',{offset:1,revision:randomUUID()},true);
  const start={targetId:'a',requestId:randomUUID()};
  const readCatalog=(await rpc(server,reader,'tools/list')).body.result.tools;
  assert.ok(readCatalog.every(t=>t.annotations.readOnlyHint));
  assert.ok(!readCatalog.some(t=>t.name==='record_practice_result'));
  const [initial,retry]=await Promise.all([tool(token,'start_learning_session',start),
    tool(token,'start_learning_session',start)]);
  assert.deepEqual(initial,retry);
  const sessionId=initial.sessionId;
  assert.deepEqual(await tool(token,'start_learning_session',start),initial);
  assert.equal((await tool(second,'get_submission_status',{requestId:start.requestId})).status,'NOT_RECORDED');
  const answer={requestId:randomUUID(),sessionId,version:1,attemptId:initial.attempt.attemptId,answer:'あめ'};
  const first=await tool(token,'record_practice_result',answer);
  assert.equal(first.attempt.verdict,'MISMATCH');
  assert.deepEqual(await tool(token,'get_submission_status',{requestId:answer.requestId}),first);
  await tool(token,'record_practice_result',{...answer,answer:'てんき'},true);
  await tool(second,'record_practice_result',{...answer,requestId:randomUUID()},true);
  const next=await tool(token,'present_practice_question',{requestId:randomUUID(),sessionId,version:2,targetId:'a'});
  const resumed=(await tool(second,'get_learning_session')).sessions[0];
  const context=await tool(reader,'get_learning_context',{scenario:'SESSION_RESUME'});
  assert.equal(context.next,'ANSWER');
  assert.deepEqual(context.sessions[0],resumed);
  assert.equal(resumed.attempts[1].attemptId,next.attempt.attemptId);
  assert.equal(resumed.attempts[1].verdict,'PENDING');
  const match=await tool(second,'record_practice_result',{requestId:randomUUID(),sessionId,version:3,
    attemptId:next.attempt.attemptId,answer:'テンキ'});
  assert.equal(match.attempt.verdict,'MATCH');
  assert.deepEqual((await tool(second,'get_weak_points')).targets,[{targetId:'a',prompt:'天気',samples:2,mismatches:1}]);
  await tool(second,'present_practice_question',{requestId:randomUUID(),sessionId,version:4,targetId:'a'});
  const closed=await tool(second,'submit_learning_session',{requestId:randomUUID(),sessionId,version:5});
  assert.equal(closed.attempt.verdict,'SKIPPED');
  assert.equal((await tool(token,'get_learning_session')).sessions.length,0);
  assert.equal((await tool(reader,'get_learning_context',{scenario:'SESSION_RESUME'})).next,'START');
  assert.equal((await tool(token,'get_practice_history',{sessionId})).sessions[0].closed,true);
  const batch={requestId:randomUUID(),items:[
    {kind:'word',word:'電話',reading:'でんわ',meaning:'电话'},
    {kind:'sentence',word:'電話します。',reading:'でんわします。',meaning:'我打电话。'}
  ]};
  const [sent,again]=await Promise.all([tool(token,'import_learning',batch),tool(token,'import_learning',batch)]);
  assert.deepEqual(sent,again);
  assert.equal(sent.status,'SUBMITTED');
  assert.equal(sent.itemIds.length,2);
  await tool(token,'import_learning',{...batch,items:batch.items.slice(0,1)},true);
  const pending=await tool(reader,'get_inbox_status',{batchId:sent.batchId});
  assert.deepEqual(pending.items,sent.itemIds.map(itemId=>({itemId,state:'PENDING'})));
  assert.ok(!readCatalog.some(t=>t.name==='import_learning'));
  assert.equal((await search({query:'電話'})).matches.length,0);
  const run=(name,args={},fail=false)=>tool(second,name,args,fail);
  assert.equal((await run('get_learning_profile')).timezone,'Asia/Tokyo');
  const date='2025-03-12';
  const planArgs={requestId:randomUUID(),title:'周三',date,tasks:['复习假名','听播客','整理生词','跟读','复盘']};
  const saved=await run('save_learning_plan',planArgs);
  assert.deepEqual(await run('save_learning_plan',planArgs),saved);
  const receiptFor=requestId=>run('get_learning_receipt',{requestId});
  assert.deepEqual(await receiptFor(planArgs.requestId),{...saved,operation:'savePlan'});
  assert.deepEqual(await tool(reader,'get_learning_receipt',{requestId:planArgs.requestId}),
    {requestId:planArgs.requestId,status:'NOT_RECORDED'});
  await run('save_learning_plan',{...planArgs,title:'改名'},true);
  const plan=(await run('get_learning_plan',{planId:saved.id})).items[0];
  const change={planId:plan.id,taskId:plan.tasks[0].id,version:plan.version,state:'COMPLETED',reason:'用户确认已复习'};
  const taskReceipt=await run('update_learning_task',{...change,requestId:randomUUID()});
  assert.deepEqual(await receiptFor(taskReceipt.requestId),{...taskReceipt,operation:'task'});
  await run('update_learning_task',{...change,requestId:randomUUID()},true);
  const progress=await run('get_learning_progress',{planId:plan.id});
  assert.equal(progress.completed,1);
  assert.equal(progress.total,5);
  const readPlan=async auth=>(await tool(auth,'get_learning_plan',{planId:plan.id})).items[0];
  const clients=[token,second];
  const snapshots=await Promise.all(clients.map(readPlan));
  assert.deepEqual(snapshots[0],snapshots[1]);
  const updates=snapshots.map((snapshot,index)=>({
    requestId:randomUUID(),planId:plan.id,taskId:snapshot.tasks[1].id,version:snapshot.version,
    state:index?'IN_PROGRESS':'PAUSED',reason:index?'开始听力':'暂时休息'
  }));
  const race=await Promise.all(clients.map((auth,index)=>rpc(server,auth,'tools/call',{
    name:'update_learning_task',arguments:updates[index]
  })));
  const results=race.map(reply=>reply.body.result);
  assert.equal(results.filter(r=>r.isError).length,1);
  const loser=results.findIndex(r=>r.isError), winner=1-loser;
  assert.match(results[loser].content[0].text,/冲突/);
  const latest=await readPlan(clients[loser]);
  assert.equal(latest.version,progress.version+1);
  assert.equal(latest.tasks[1].state,updates[winner].state);
  assert.equal(latest.tasks[1].reason,updates[winner].reason);
  assert.equal((await tool(clients[loser],'get_learning_receipt',{requestId:updates[loser].requestId})).status,'NOT_RECORDED');
  await tool(clients[loser],'update_learning_task',{...change,taskId:latest.tasks[1].id,
    requestId:randomUUID(),version:latest.version,reason:'已听完本集'});
  const finalPlan=await readPlan(clients[winner]);
  assert.equal(finalPlan.version,latest.version+1);
  assert.deepEqual(finalPlan.tasks.map(t=>t.state),['COMPLETED','COMPLETED','PENDING','PENDING','PENDING']);
  const book=await run('create_learning_resource',{requestId:randomUUID(),title:'EP7',type:'podcast',stages:['泛听','精听']});
  assert.deepEqual(await receiptFor(book.requestId),{...book,operation:'createResource'});
  const episode=(await run('list_learning_resources')).items[0];
  assert.equal(episode.id,book.id);
  const beginStudy={requestId:randomUUID(),scenario:'LISTENING',planId:plan.id,resourceId:book.id};
  const study=await run('start_study_session',beginStudy);
  assert.equal(study.state,'ACTIVE');
  assert.deepEqual(await run('start_study_session',beginStudy),study);
  await run('start_study_session',{...beginStudy,requestId:randomUUID()},true);
  const queryStudy={sessionId:study.id};
  const visible=(await tool(token,'get_study_session',queryStudy)).items[0];
  assert.equal(visible.planId,plan.id);
  assert.ok(!Object.hasOwn(visible,'resourceId'));
  const restricted=(await tool(reader,'get_study_session',queryStudy)).items[0];
  assert.ok(!Object.hasOwn(restricted,'planId')&&!Object.hasOwn(restricted,'resourceId'));
  const pause={...queryStudy,version:1,action:'PAUSE',requestId:randomUUID()};
  const paused=await tool(token,'change_study_session',pause);
  assert.equal(paused.state,'PAUSED');
  await run('record_learning_activity',{...queryStudy,sessionVersion:2,requestId:randomUUID(),
    eventId:randomUUID(),type:'podcast',resourceId:book.id,date,minutes:1},true);
  await run('change_study_session',{...pause,action:'COMPLETE',requestId:randomUUID()},true);
  const resume={...queryStudy,version:2,action:'RESUME',requestId:randomUUID()};
  assert.equal((await run('change_study_session',resume)).state,'ACTIVE');
  assert.deepEqual(await tool(token,'change_study_session',pause),paused);
  assert.equal((await tool(token,'get_study_session')).items[0].version,3);
  const listened={...queryStudy,sessionVersion:3,requestId:randomUUID(),eventId:randomUUID(),date,type:'podcast',minutes:12,resourceId:book.id,
    version:book.version,completedStages:[episode.stages[0].id]};
  await run('record_learning_activity',{...listened,sessionVersion:2},true);
  assert.equal((await run('get_resource_progress',{resourceId:book.id})).version,book.version);
  const activity=await run('record_learning_activity',listened);
  assert.deepEqual(await receiptFor(listened.requestId),{...activity,operation:'activity'});
  assert.deepEqual(await run('record_learning_activity',listened),activity);
  assert.equal(activity.sessionVersion,4);
  const view=(await run('get_study_session',queryStudy)).items[0];
  assert.equal(view.version,4);
  assert.equal(view.pendingStages[0].title,'精听');
  assert.equal(view.pendingTasks.length,3);
  const shared=(await tool(token,'get_study_session',queryStudy)).items[0];
  assert.equal(shared.recentActivities[0].minutes,12);
  assert.ok(!Object.hasOwn(shared,'pendingStages'));
  const hidden=(await tool(reader,'get_study_session',queryStudy)).items[0];
  assert.ok(!Object.hasOwn(hidden,'recentActivities')&&!Object.hasOwn(hidden,'pendingTasks'));
  const finishStudy={...queryStudy,version:4,action:'COMPLETE',requestId:randomUUID()};
  assert.equal((await run('change_study_session',finishStudy)).state,'COMPLETED');
  assert.equal((await receiptFor(finishStudy.requestId)).operation,'studyChange');
  await tool(token,'change_study_session',{...resume,version:5,requestId:randomUUID()},true);
  assert.equal((await tool(token,'get_study_session')).items.length,0);
  assert.equal((await run('get_study_session',{state:'COMPLETED'})).items[0].resourceId,book.id);
  const againStudy=await run('start_study_session',{...beginStudy,requestId:randomUUID()});
  assert.equal((await run('change_study_session',{sessionId:againStudy.id,version:1,action:'ABANDON',requestId:randomUUID()})).state,'ABANDONED');
  const duplicate={requestId:randomUUID(),eventId:listened.eventId,date,type:'podcast',minutes:12};
  await run('record_learning_activity',duplicate,true);
  await tool(token,'record_learning_activity',duplicate,true);
  assert.equal((await tool(token,'get_learning_receipt',{requestId:listened.requestId})).status,'NOT_RECORDED');
  assert.equal((await receiptFor(duplicate.requestId)).status,'NOT_RECORDED');
  await run('record_learning_activity',{...listened,requestId:randomUUID(),eventId:randomUUID()},true);
  const stages=(await run('get_resource_progress',{resourceId:book.id})).stages;
  assert.deepEqual(stages.map(s=>s.state),['COMPLETED','PENDING']);
  const activities=await run('get_learning_history',{from:date,to:date});
  assert.equal(activities.items.length,1);
  assert.equal(activities.items[0].resourceId,book.id);
  const limitedHistory=await tool(token,'get_learning_history',{from:date,to:date});
  assert.equal(limitedHistory.items[0].minutes,12);
  assert.ok(!Object.hasOwn(limitedHistory.items[0],'resourceId'));
  assert.ok(!Object.hasOwn(limitedHistory.items[0],'completedStages'));
  assert.equal(activities.items[0].minutes,12);
  const daily=await tool(token,'get_learning_context',{scenario:'DAILY_PLAN',date:'2025-03-13'});
  assert.equal(daily.entries[0].id,plan.id);
  assert.equal(daily.entries[0].openCount,3);
  assert.deepEqual(daily.entries[0].pending.map(t=>t.title),['整理生词','跟读']);
  assert.equal(daily.hasMore,false);
  assert.deepEqual((await tool(token,'get_learning_context',{scenario:'DAILY_PLAN',date:'2025-03-11'})).entries,[]);
  const listening=await run('get_learning_context',{scenario:'LISTENING'});
  assert.equal(listening.entries[0].id,book.id);
  assert.equal(listening.entries[0].pending[0].title,'精听');
  assert.equal(listening.entries[0].openCount,1);
  for(const extra of [{},{minutes:0}]) await run('record_learning_activity',{
    requestId:randomUUID(),eventId:randomUUID(),type:'podcast',date,...extra});
  const report=await tool(token,'get_learning_context',{scenario:'LEARNING_REPORT',date});
  assert.deepEqual(report.groups,[{type:'podcast',events:3,knownMinutes:12,unknownDuration:1}]);
  assert.equal(report.source,'PLUGIN_ACTIVITIES');
  await tool(token,'get_learning_context',{scenario:'LEARNING_REPORT'},true);
  const limited=readCatalog.find(t=>t.name==='get_learning_context');
  assert.match(limited.description,/只能查看练习进度/);
  assert.doesNotMatch(limited.description,/DAILY_PLAN|LISTENING|LEARNING_REPORT/);
  assert.ok(!JSON.stringify(limited.inputSchema).includes('DAILY_PLAN'));
  const advise={requestId:randomUUID(),attemptId:first.attempt.attemptId,advice:'再练一次长短音。'};
  const assessment=await run('record_ai_assessment',advise);
  assert.deepEqual(await receiptFor(advise.requestId),{...assessment,operation:'assess'});
  await run('record_ai_assessment',{...advise,attemptId:closed.attempt.attemptId,requestId:randomUUID()},true);
  const feedback=await run('get_ai_assessments');
  assert.equal(feedback.items.length,1);
  assert.equal(feedback.items[0].verdict,'MISMATCH');
  const studyBatch=await tool(token,'start_study_session',{requestId:randomUUID(),scenario:'DAILY_PLAN',planId:plan.id});
  const submission={requestId:randomUUID(),sessionId:studyBatch.id,version:1,groups:[
    {groupId:'task',kind:'task',eventId:randomUUID(),data:{...change,version:finalPlan.version,
      taskId:finalPlan.tasks[2].id}},
    {groupId:'listen',kind:'activity',eventId:randomUUID(),data:{type:'podcast',date,minutes:7}},
    {groupId:'denied',kind:'activity',eventId:randomUUID(),data:{type:'podcast',date,resourceId:book.id}},
    {groupId:'invalid',kind:'activity',eventId:randomUUID(),data:{type:'podcast',date:'2099-01-01',minutes:5}},
    {groupId:'answer',kind:'reference',eventId:randomUUID(),data:{attemptId:first.attempt.attemptId}},
    {groupId:'skipped',kind:'reference',eventId:randomUUID(),data:{attemptId:closed.attempt.attemptId}},
    {groupId:'noAdvice',kind:'assessment',eventId:randomUUID(),data:{attemptId:match.attempt.attemptId,advice:'再试一次。'}}
  ]};
  const partial=await tool(token,'submit_study_batch',submission);
  assert.equal(partial.status,'PARTIAL');
  assert.equal(partial.sessionVersion,4);
  assert.deepEqual(partial.groups.map(g=>g.status),['SAVED','SAVED','FAILED','FAILED','SAVED','FAILED','FAILED']);
  assert.equal(partial.groups[4].id,first.attempt.attemptId);
  assert.equal(partial.groups[5].code,'NOT_FOUND');
  assert.equal(partial.groups[6].code,'MISSING_SCOPE');
  const linked=(await tool(reader,'get_study_session',{sessionId:studyBatch.id})).items[0];
  assert.deepEqual(linked.recentAttempts,[{attemptId:first.attempt.attemptId,practiceSessionId:sessionId,verdict:'MISMATCH'}]);
  assert.equal(linked.hasMoreAttempts,false);
  assert.equal(partial.groups[2].code,'MISSING_SCOPE');
  assert.equal(partial.groups[3].code,'INVALID_ARGUMENT');
  assert.deepEqual(await tool(token,'submit_study_batch',submission),partial);
  const lookup={requestId:submission.requestId};
  assert.deepEqual(await tool(token,'get_study_batch',lookup),partial);
  assert.equal((await run('get_study_batch',lookup)).status,'NOT_RECORDED');
  await tool(token,'submit_study_batch',{...submission,groups:submission.groups.slice(0,1)},true);
  assert.equal((await readPlan(token)).version,finalPlan.version+1);
} finally {server.close();}
