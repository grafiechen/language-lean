import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {createLocalJWKSet,generateKeyPair,exportJWK,SignJWT} from 'jose';
import {createService} from '../dist/server.js';
import {rpc} from './request.mjs';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';

test('OAuth and MCP over HTTP',async t=>{
  const issuer='https://api.example.com',resource='https://mcp.example.com/mcp';
  const serviceKey=randomUUID(),revision=randomUUID();
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const keys=createLocalJWKSet({keys:[await exportJWK(publicKey)]});
  const both=['knowledge:read','statistics:read'];
  const users=new Map();
  async function issue(name,scope,aud=resource){
    const connection_id=randomUUID();
    const token=await new SignJWT({connection_id,client_id:'test',scope})
      .setSubject(randomUUID()).setIssuer(issuer).setAudience(aud).setIssuedAt()
      .setExpirationTime('5m').setProtectedHeader({alg:'RS256'}).sign(privateKey);
    users.set(connection_id,{name,digest:createHash('sha256').update(token).digest('hex'),scopes:both});
    return token;
  }
  const a=await issue('天気',both), b=await issue('旅行',both.slice(0,1));
  let calls=0;
  const api=createServer((req,res)=>{
    const user=users.get(req.headers['x-ai-connection']);
    if(!user||user.digest!==req.headers['x-ai-access-digest']||req.headers.authorization!=='Bearer '+serviceKey)
      return res.writeHead(401).end();
    if(req.url.endsWith('/access'))return res.end(JSON.stringify({scopes:user.scopes}));
    calls++;
    if(req.url.includes('/knowledge')){
      if(req.url.includes('query=')||Buffer.from(req.headers['x-ai-query'],'base64url').toString()!=='日本語')
        return res.writeHead(400).end();
      res.end(JSON.stringify({revision,hasMore:false,matches:[{id:'1',kind:'word',word:'日本語',reading:'にほんご',meaning:user.name,notes:'private'}]}));
      return;
    }
    if(req.url.includes('/collections'))return res.end(JSON.stringify({
      revision,hasMore:false,books:[{key:'k',name:user.name,total:10,studied:0}],privateField:serviceKey
    }));
    res.end(JSON.stringify({revision,timezone:'Asia/Tokyo',from:'2026-01-01',to:'2026-01-01',
      days:1,events:10,items:10,responseMs:3000,ratings:[0,0,10,0],byMode:{puzzle:10},externalPodcastMinutes:5}));
  });
  api.listen(0,'127.0.0.1');
  await once(api,'listening');
  t.after(()=>api.close());
  const server=createService({issuer,resource,keys,serviceKey,gateway:'http://127.0.0.1:'+api.address().port,origins:[]});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const list=token=>rpc(server,token,'tools/list');
  const call=async(token,name='list_dictionaries',args={})=>
    (await rpc(server,token,'tools/call',{name,arguments:args})).body;
  assert.equal((await list()).status,401);
  assert.equal((await list(await issue('x',both,issuer))).status,401);
  assert.equal((await rpc(server,a,'tools/list',{},{origin:'https://unknown.example.com'})).status,403);
  const init=await rpc(server,a,'initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'test',version:'1'}});
  assert.ok(init.body.result.capabilities.tools);
  assert.equal((await list(a)).body.result.tools.length,4);
  assert.deepEqual((await list(b)).body.result.tools.map(x=>x.name).sort(),['get_knowledge_detail','list_dictionaries','search_knowledge']);
  for(const [token,name] of [[a,'天気'],[b,'旅行']]){
    const data=await call(token);
    assert.equal(data.result.structuredContent.books[0].name,name);
    assert.ok(!JSON.stringify(data).includes(serviceKey));
    const hit=await call(token,'search_knowledge',{query:'日本語'});
    assert.equal(hit.result.structuredContent.matches[0].meaning,name);
    assert.ok(!JSON.stringify(hit).includes('private'));
  }
  const dates={from:'2026-01-01',to:'2026-01-01'};
  assert.equal((await call(a,'get_learning_stats',dates)).result.structuredContent.byMode.puzzle,10);
  await call(b,'get_learning_stats',dates);
  await call(a,'list_dictionaries',{userId:'other'});
  assert.equal(calls,5);
  // Emulate the public Host forwarded by the HTTPS proxy on the local test socket.
  server.prependListener('request',req=>{
    if(req.headers.host==='127.0.0.1:'+server.address().port)req.headers.host='mcp.example.com';
  });
  const client=new Client({name:'plugin-contract-test',version:'1.0.0'});
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/mcp'),
      {requestInit:{headers:{authorization:'Bearer '+a}}}));
    const catalog=await client.listTools();
    assert.equal(catalog.tools.length,4);
    for(const tool of catalog.tools){
      assert.equal(tool.annotations.readOnlyHint,true);
      assert.equal(tool.annotations.destructiveHint,false);
      assert.equal(tool._meta.securitySchemes[0].type,'oauth2');
    }
    const found=await client.callTool({name:'search_knowledge',arguments:{query:'日本語'}});
    assert.equal(found.structuredContent.matches[0].meaning,'天気');
  } finally {await client.close();}
  const granted=['profile:read','knowledge:read','learning:read','statistics:read','reviews:read',
    'inbox:read','inbox:write','practice:read','practice:write','sessions:read','sessions:write',
    'plans:read','plans:write','resources:read','resources:write','activities:read','activities:write',
    'assessment:read','assessment:write'];
  const full=await issue('all',granted);
  const current=[...users.values()].at(-1);
  current.scopes=granted;
  const catalog=(await list(full)).body.result.tools;
  assert.equal(new Set(catalog.map(t=>t.name)).size,34);
  const fullClient=new Client({name:'plugin-full-contract',version:'1.0.0'});
  try {
    await fullClient.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/mcp'),
      {requestInit:{headers:{authorization:'Bearer '+full}}}));
    const discovered=await fullClient.listTools();
    assert.deepEqual(discovered.tools.map(t=>t.name).sort(),catalog.map(t=>t.name).sort());
    for(const tool of discovered.tools){
      assert.equal(tool.inputSchema.type,'object');
      assert.equal(tool.outputSchema.type,'object');
      assert.equal(tool.inputSchema.additionalProperties,false);
      assert.ok(!Object.hasOwn(tool.inputSchema.properties,'userId'));
    }
  } finally {await fullClient.close();}
  const writes=catalog.filter(t=>!t.annotations.readOnlyHint);
  assert.ok(writes.length>=10);
  for(const tool of writes){
    assert.ok(tool.inputSchema.required.includes('requestId'),tool.name);
    assert.ok(tool._meta.securitySchemes[0].scopes.some(s=>s.endsWith(':write')),tool.name);
  }
  current.scopes=granted.filter(s=>s.endsWith(':read'));
  const onlyRead=(await list(full)).body.result.tools;
  assert.ok(onlyRead.every(t=>t.annotations.readOnlyHint));
  assert.ok(!onlyRead.some(t=>t.name==='record_learning_activity'));
  users.values().next().value.scopes=['statistics:read'];
  assert.equal((await list(a)).body.result.tools.length,1);
  await call(a,'search_knowledge',{query:'日本語'});
  assert.equal(calls,6);
  users.clear();
  assert.equal((await list(a)).status,401);
});
