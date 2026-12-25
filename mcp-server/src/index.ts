import {createRemoteJWKSet} from "jose";
import {createService} from "./server.js";

function origin(value:string) {
  const url=new URL(value);
  if(url.protocol!=="https:" || url.origin!==value) throw new Error("Expected HTTPS origin");
  return value;
}
function start() {
  const issuer=origin(process.env.MCP_ISSUER??"");
  const resource=process.env.MCP_RESOURCE??"";
  if(resource!==origin(new URL(resource).origin)+"/mcp") throw new Error();
  const gateway=process.env.MCP_GATEWAY??"http://127.0.0.1:8080";
  if(!["http://api:8080","http://127.0.0.1:8080"].includes(gateway))origin(gateway);
  const serviceKey=process.env.MCP_SERVICE_KEY??"";
  if(!/^[!-~]{32,}$/.test(serviceKey))throw new Error();
  const origins=(process.env.MCP_ORIGINS||"").split(",").filter(Boolean).map(origin);
  const keys=createRemoteJWKSet(new URL("/oauth2/jwks",issuer),{timeoutDuration:5000});
  const server=createService({issuer,resource,gateway,serviceKey,keys,origins});
  server.listen(8792,process.env.MCP_HOST||"127.0.0.1");
  for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>server.close());
}
try {start();} catch {
  console.error("Invalid MCP configuration");
  process.exitCode=1;
}
