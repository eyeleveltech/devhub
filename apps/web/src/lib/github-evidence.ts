import { z } from "zod";
import { type CodeEvidence } from "./model";
import { repositoryUrl } from "./workflow";

export async function syncCodeEvidence(current:CodeEvidence,fetcher:typeof fetch=fetch):Promise<CodeEvidence>{
  const repo=new URL(repositoryUrl(current.repositoryUrl)).pathname;
  const headers:Record<string,string>={Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"Dev-Hub"};if(process.env.GITHUB_TOKEN)headers.Authorization=`Bearer ${process.env.GITHUB_TOKEN}`;
  const get=(url:string)=>fetcher(url,{headers,cache:"no-store",signal:AbortSignal.timeout(12000)});
  try{
    const response=await get(`https://api.github.com/repos${repo}/${current.kind==="pull"?"pulls":"issues"}/${current.number}`);
    if(!response.ok)return {...current,error:response.status===404?"GitHub work is unavailable. Check repository read access.":"GitHub refresh failed or was rate limited. Previous evidence is retained."};
    const issue=z.object({title:z.string().max(1000),state:z.string(),head:z.object({sha:z.string().regex(/^[a-f0-9]{40,64}$/)}).optional(),merged:z.boolean().optional(),draft:z.boolean().optional()}).parse(await response.json());
    if(current.kind==="issue")return {...current,title:issue.title,state:issue.state,checkSummary:"Not applicable",syncedAt:new Date().toISOString(),error:undefined};
    if(!issue.head)return {...current,error:"GitHub returned incomplete pull request evidence. Previous data is retained."};
    const [runsResponse,statusResponse]=await Promise.all([get(`https://api.github.com/repos${repo}/commits/${issue.head.sha}/check-runs?per_page=100`),get(`https://api.github.com/repos${repo}/commits/${issue.head.sha}/status`)]);
    const partial={...current,title:issue.title,state:issue.merged?"merged":issue.state,draft:issue.draft??false,headSha:issue.head.sha};
    if(!runsResponse.ok||!statusResponse.ok)return {...partial,checkSummary:"Unavailable",error:"Pull request retrieved, but check access failed. No passing result is claimed."};
    const runs=z.object({total_count:z.number(),check_runs:z.array(z.object({status:z.string(),conclusion:z.string().nullable()}))}).parse(await runsResponse.json());
    const status=z.object({state:z.string(),total_count:z.number()}).parse(await statusResponse.json());
    const failed=runs.check_runs.some(r=>["failure","cancelled","timed_out","action_required","startup_failure"].includes(r.conclusion??""))||["failure","error"].includes(status.state);
    const pending=runs.check_runs.some(r=>r.status!=="completed")||status.total_count>0&&status.state==="pending";
    const summary=failed?"Failing":pending?"Pending":runs.total_count>runs.check_runs.length?"Partial results":runs.total_count===0&&status.total_count===0?"No checks reported":"Passing";
    return {...partial,checkSummary:summary,syncedAt:new Date().toISOString(),error:undefined};
  }catch{return {...current,error:"GitHub could not be reached or returned invalid evidence. Previous data is retained."};}
}
