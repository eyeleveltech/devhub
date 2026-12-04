import test from "node:test";
import assert from "node:assert/strict";
import { WorkspaceStore } from "../src/lib/store";
import { AccountStore,assertProjectAction,assertReadProject } from "../src/lib/accounts";
import { allTasks } from "../src/lib/model";
import example from "../src/lib/plan-example.json";

test("GitHub identity grants, sessions and review boundaries are server-owned and revocable",()=>{
  const store=new WorkspaceStore(":memory:");try{
    const lead=store.saveMember({name:"Lead",role:"Lead",hoursPerWeek:0}),dev=store.saveMember({name:"Developer",role:"Full-stack",hoursPerWeek:0});const p=store.importPlan(example,"plan.json");
    const auth=new AccountStore(store);auth.provision({githubId:1,login:"lead-fixture",memberId:lead.id,role:"lead",projectIds:[]});
    const account=auth.provision({githubId:2,login:"dev-fixture",memberId:dev.id,role:"developer",projectIds:[p.id]});
    assert.throws(()=>auth.createSession(999),/access/i);const {token}=auth.createSession(2);assert.equal(auth.session(token)?.id,account.id);assertReadProject(account,p);
    assert.throws(()=>assertReadProject({...account,projectIds:[]},p),/not found/i);
    const t=allTasks(p.plan)[0];const action={action:"task" as const,version:p.version,taskId:t.id,status:"in_progress" as const,evidenceUrl:"",notes:"Work",blocker:""};
    assert.throws(()=>assertProjectAction(account,p,action),/assigned/i);t.ownerId=dev.id;assertProjectAction(account,p,action);assert.throws(()=>assertProjectAction(account,p,{...action,status:"done"}),/Lead/i);
    assert.throws(()=>assertProjectAction(account,p,{action:"approve",version:p.version,acknowledgeRisk:false}),/assigned/i);
    const flow=auth.startOAuth();assert.throws(()=>auth.consumeOAuth(flow.state,"wrong-browser"),/browser/i);assert.ok(auth.consumeOAuth(flow.state,flow.browser));assert.throws(()=>auth.consumeOAuth(flow.state,flow.browser),/browser/i);
    const {id,...updated}=account;auth.provision({...updated,disabled:true});assert.equal(auth.session(token),null);
  }finally{store.close();}
});
