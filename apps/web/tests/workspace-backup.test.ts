import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { WorkspaceStore } from "../src/lib/store";
import { previewWorkspaceRestore,restoreBusinessRecords,snapshotWorkspace,validateWorkspaceBackup } from "../src/lib/workspace-backup";
import example from "../src/lib/plan-example.json";

test("workspace preview and atomic restore retain authored plans, assignment and history with stale-client protection",async()=>{
  const directory=mkdtempSync(path.join(tmpdir(),"devhub-recovery-"));const store=new WorkspaceStore(path.join(directory,"workspace.sqlite"));
  try{
    const member=store.saveMember({name:"Owner",role:"Lead",hoursPerWeek:0});let p=store.importPlan(example,"plan.json");
    p=store.act(p.id,{action:"setTracking",version:p.version,trackingMode:"flexible",primaryOwnerId:member.id,helperIds:[]});
    const saved=store.exportData();const firstPreview=previewWorkspaceRestore(store,saved);
    store.saveMember({name:"Later member",role:"Full-stack",hoursPerWeek:0});
    assert.throws(()=>restoreBusinessRecords(store,saved,firstPreview.fingerprint),/changed/i);
    assert.equal(store.members().length,2);
    const preview=previewWorkspaceRestore(store,saved);const snapshot=await snapshotWorkspace(store);assert.ok(existsSync(path.join(directory,"backups",snapshot)));
    restoreBusinessRecords(store,saved,preview.fingerprint);
    assert.equal(store.members().length,1);assert.equal(store.project(p.id).plan.milestones[0].id,p.plan.milestones[0].id);assert.equal(store.project(p.id).trackingMode,"flexible");assert.ok(store.project(p.id).version>p.version);
    assert.equal(store.activity(p.id).length,saved.activity.length);assert.deepEqual(store.project(p.id).importedPlan!.document,p.importedPlan!.document);
    const invalid=structuredClone(saved) as any;invalid.projects[0].plan.milestones[0].deliverables[0].tasks[0].ownerId="99999999-9999-4999-8999-999999999999";
    const before=store.exportData();assert.throws(()=>restoreBusinessRecords(store,invalid,previewWorkspaceRestore(store,saved).fingerprint),/owner/i);assert.deepEqual(store.exportData().projects,before.projects);
    const credentials={...saved,accounts:[{role:"lead"}]};assert.throws(()=>validateWorkspaceBackup(credentials));
  }finally{store.close();}
});
