import {request} from 'node:http';

export function rpc(server,token,method,params={},headers={}) {
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path:'/mcp',method:'POST',
      headers:{host:'mcp.example.com',accept:'application/json, text/event-stream',
        'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{}),...headers}},
      res=>{
        let body='';
        res.setEncoding('utf8').on('data',chunk=>body+=chunk).on('end',()=>{
          const json=body.split('\n').find(line=>line.startsWith('data:'))?.slice(5)??body;
          try {resolve({status:res.statusCode,body:json?JSON.parse(json):null});}
          catch {reject(new Error('Invalid MCP response'));}
        });
      });
    req.setTimeout(10000,()=>req.destroy(new Error('Timeout')));
    req.on('error',reject).end(JSON.stringify({jsonrpc:'2.0',id:1,method,params}));
  });
}
