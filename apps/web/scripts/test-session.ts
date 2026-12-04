// Test harness only: never exposes a remote endpoint or operates on a normal workspace.
import { getStore } from "../src/lib/store";
import { AccountStore } from "../src/lib/accounts";
if(process.env.DEV_HUB_TEST_MODE!=="1")throw new Error("Refusing to create a test session in a non-test workspace");
const store=getStore();const auth=new AccountStore(store);
let member=store.members().find(m=>m.name==="CI test lead");member??=store.saveMember({name:"CI test lead",role:"Lead",hoursPerWeek:40});
auth.provision({githubId:999001,login:"ci-fixture",memberId:member.id,role:"lead",projectIds:[]});
process.stdout.write("devhub_session="+auth.createSession(999001).token);
