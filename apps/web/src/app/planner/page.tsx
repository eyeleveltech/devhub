import { pageViewer } from "@/lib/access";
import { PlannerForm } from "@/components/planner-form";
import { getStore } from "@/lib/store";
import { integrationStatus } from "@/lib/integrations";
export default async function Page() {
  if ((await pageViewer()).role !== "lead") return <div className="message">A Lead creates and approves project plans. Open My Work for your assignments.</div>;
  return <><div className="page-header"><div><p className="eyebrow">From plan to delivery</p><h1>What are we building?</h1><p>Upload the plan made in your AI chat (ChatGPT, Claude or similar), or enter project details manually. Review the draft before your team commits.</p></div></div><PlannerForm members={getStore().members()} aiEnabled={integrationStatus().ai} /></>;
}
