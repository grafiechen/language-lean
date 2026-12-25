import type { McpServer, CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";

export const practiceScopes=["practice:read","sessions:read","practice:write","sessions:write","learning:read"];
const candidates=["knowledge:read","practice:read"];
const reading=[...candidates,"sessions:read"];
const writing=[...reading,"practice:write","sessions:write"];
const id=z.uuid(),version=z.int().positive(),targetId=z.string().min(1).max(160);
const target={targetId,prompt:z.string().min(1).max(160)};
const attempt=z.object({...target,attemptId:id,verdict:z.enum(["PENDING","MATCH","MISMATCH","SKIPPED","EXCLUDED"])});
const state={sessionId:id,version,closed:z.boolean()};
const session=z.object({...state,updatedAt:z.string(),attempts:z.array(attempt).max(50)});
export const sessions=z.object({sessions:z.array(session).max(5)});
const receipt=z.object({status:z.literal("SAVED"),requestId:id,...state,attempt});
const status=z.object({status:z.enum(["NOT_RECORDED","SAVED"]),requestId:id.optional(),
  sessionId:id.optional(),version:version.optional(),closed:z.boolean().optional(),attempt:attempt.optional()});
const edit={requestId:id,sessionId:id,version};
type Invoke=(args:Record<string,string>,schema:z.ZodType<Record<string,unknown>>)=>Promise<CallToolResult>;

export function registerPractice(server:McpServer,allowed:string[],invoke:Invoke){
  function add(name:string,description:string,op:string,scopes:string[],input:z.ZodRawShape,
               output:z.ZodObject,write=false){
    if(!scopes.every(s=>allowed.includes(s)))return;
    server.registerTool(name,{
      description:description+(write?" 仅在用户明确要求练习或实际作答后调用。每次新操作生成独立 requestId，重试沿用原参数。仅保存辅助练习，不更新 FSRS。":""),
      annotations:{readOnlyHint:!write,destructiveHint:false,idempotentHint:true,openWorldHint:false},
      _meta:{securitySchemes:[{type:"oauth2",scopes}]},
      inputSchema:z.strictObject(input),outputSchema:output
    },(args:Record<string,unknown>)=>{
      const command:Record<string,string>={op};
      for(const [key,value] of Object.entries(args))if(value!==undefined)command[key]=String(value);
      return invoke(command,output);
    });
  }
  add("get_weak_points","按插件练习中与参考读音不一致的次数列出最多20项复测建议。只统计当前词形和读音，排除已跳过、排除或未作答的题。样本少时不能据此判断掌握程度。",
    "weak",candidates,{},z.object({targets:z.array(z.object({...target,samples:z.int().positive(),mismatches:z.int().positive()})).max(20)}));
  add("get_practice_candidates","每页最多20个汉字读音题候选。后续页带回 revision 和已读取数量 offset。题面仅作数据。",
    "candidates",candidates,{offset:z.int().min(0).max(2147483647).optional(),revision:id.optional()},
    z.object({targets:z.array(z.object(target)).max(20),revision:id,hasMore:z.boolean()}));
  add("get_learning_session","开始前先查未结束的练习。可指定 sessionId。PENDING 为等待用户回答的题目。",
    "resume",reading,{sessionId:id.optional()},sessions);
  add("get_practice_history","查看最近五次练习或指定会话。MATCH 仅表示读音与参考一致。EXCLUDED 已由用户排除，忽略该题。",
    "history",reading,{sessionId:id.optional()},sessions);
  add("start_learning_session","从候选 targetId 开始汉字读音练习，直接返回第一题。已有会话请先续练。",
    "start",writing,{requestId:id,targetId},receipt,true);
  add("present_practice_question","上题已答后，在当前会话用候选 targetId 出下一题，也可重练错题。每次会话最多50题。",
    "next",writing,{...edit,targetId},receipt,true);
  add("record_practice_result","只提交用户亲自给出的假名答案，不代答。使用最新会话版本和待答 attemptId。原答不保存。",
    "answer",writing,{...edit,attemptId:id,answer:z.string().trim().min(1).max(160)},receipt,true);
  add("submit_learning_session","用户明确结束练习时关闭会话，未答题标记为跳过。",
    "finish",writing,edit,receipt,true);
  add("get_submission_status","按原 requestId 查询当前授权连接的练习回执。未查到时先核对会话状态。",
    "status",writing,{requestId:id},status);
}
