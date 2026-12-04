import test from "node:test";
import assert from "node:assert/strict";
import { deliveryOverview } from "../src/lib/delivery-overview";
import { WorkspaceStore } from "../src/lib/store";
import { allTasks } from "../src/lib/model";
import example from "../src/lib/plan-example.json";
test("overview exposes actual blockers and dependency-ready work without inventing flexible dates",()=>{const store=new WorkspaceStore(":memory:");try{const owner=store.saveMember({name:"Owner",role:"Lead",hoursPerWeek:0}),helper=store.saveMember({name:"Helper",role:"Full-stack",hoursPerWeek:0});let p=store.importPlan(example,"plan.json");p=store.act(p.id,{action:"setTracking",version:p.version,trackingMode:"flexible",primaryOwnerId:owner.id,helperIds:[helper.id]});p.status="active";let v=deliveryOverview([p],store.members());assert.equal(v.next.length,1);assert.equal(v.overdue.length,0);assert.equal(v.workload.find(w=>w.member.id===helper.id)?.assisting,allTasks(p.plan).length);allTasks(p.plan)[0].blocker="Need test environment";v=deliveryOverview([p],store.members());assert.equal(v.blocked.length,1);assert.equal(v.next.length,0);assert.equal(v.milestones[0].ready,false);assert.equal(p.plan.forecastDate,null);}finally{store.close();}});
