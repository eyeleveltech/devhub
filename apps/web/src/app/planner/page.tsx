import { PlannerForm } from "@/components/planner-form";
import { getStore } from "@/lib/store";
import { integrationStatus } from "@/lib/integrations";
export default function Page() {
  return <><div className="page-header"><div><p className="eyebrow">From plan to delivery</p><h1>What are we building?</h1><p>Upload the plan made in your other Codex chat, or enter project details manually. Review the draft before your team commits.</p></div></div><PlannerForm members={getStore().members()} aiEnabled={integrationStatus().ai} /></>;
}
