import test from "node:test";
import assert from "node:assert/strict";
import { allTasks, projectInput, type Member } from "../src/lib/model";
import { generateLocalPlan } from "../src/lib/planning";
import { capacityView, loadState, weekStart } from "../src/lib/capacity";
import { averageWorkingDays, type WorkCalendar } from "../src/lib/calendar";
import { WorkspaceStore } from "../src/lib/store";

const office: WorkCalendar = { officeStart: "10:00", officeEnd: "18:30", breakMinutes: 90, focusPercent: 80, workingDays: [1, 2, 3, 4, 5, 6], saturdaysOff: [2, 4], holidays: [{ date: "2030-01-14", name: "Pongal" }] };
const input = projectInput.parse({ title: "Company website", brief: "Build a company website with a contact form, a content editor and responsive service pages.", kind: "website", features: ["Contact form", "Content editor"], startDate: "2030-01-07", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" });

test("weeks start on Monday and load states follow the share of time booked", () => {
  assert.equal(weekStart("2030-01-09"), "2030-01-07");
  assert.equal(weekStart("2030-01-07"), "2030-01-07");
  assert.equal(weekStart("2030-01-13"), "2030-01-07"); // Sunday belongs to the week before
  assert.equal(loadState(0, 0), "away");
  assert.equal(loadState(0, 2), "over");
  assert.equal(loadState(30, 31), "over");
  assert.equal(loadState(30, 27), "full");
  assert.equal(loadState(30, 20), "busy");
  assert.equal(loadState(30, 4), "room");
  assert.equal(loadState(30, 0), "free");
});

test("available hours follow the office calendar, holidays and leave, counted from today", () => {
  const ravi: Member = { id: "a", name: "Ravi", role: "Full-stack", hoursPerWeek: 31 };
  const daily = 31 / averageWorkingDays(office);
  const leave = [{ id: "l", memberId: "a", startDate: "2030-01-22", endDate: "2030-01-23", halfDay: false, note: "", createdAt: "" }];
  // Wednesday 9 Jan 2030: Wed to Sat are left in the first week (the 12th is the 2nd Saturday, so off).
  const view = capacityView([ravi], [], { calendar: office, leave }, "2030-01-09", 4);
  assert.equal(view.weeks.length, 4);
  assert.deepEqual(view.weeks.map((w) => w.start), ["2030-01-07", "2030-01-14", "2030-01-21", "2030-01-28"]);
  assert.equal(view.weeks[0].from, "2030-01-09");
  const [first, second, third] = view.rows[0].weeks;
  assert.ok(Math.abs(first.available - daily * 3) < 0.01, "Wed, Thu, Fri; the 2nd Saturday is off");
  assert.ok(Math.abs(second.available - daily * 5) < 0.01, "Tue to Sat: Pongal is Monday, and the 3rd Saturday is worked");
  assert.deepEqual(view.weeks[1].holidays, [{ date: "2030-01-14", name: "Pongal" }]);
  assert.equal(third.leaveDays, 2);
  assert.ok(Math.abs(third.available - daily * 3) < 0.01, "two days of leave and the 4th Saturday off");
  assert.equal(first.state, "free");
  assert.equal(view.rows[0].freeFrom, "2030-01-09");
  assert.equal(capacityView([ravi], [], { calendar: office, leave }, "2030-01-09", 5).weeks.length, 4, "only 2, 4 or 8 weeks");
});

test("approved work is booked, drafts are tentative, and overbooking after leave is reported", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.saveCalendar(office);
    const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0, officeHours: true });
    const asha = store.saveMember({ name: "Asha", role: "Lead", hoursPerWeek: 0, officeHours: true });
    let active = store.createProject(input, generateLocalPlan(input));
    active.plan.assumptions.forEach((_, index) => { active = store.act(active.id, { action: "resolveAssumption", version: active.version, index, resolved: true }); });
    active = store.act(active.id, { action: "approve", version: active.version, acknowledgeRisk: true });
    store.createProject({ ...input, title: "Second site" }, generateLocalPlan(input));

    const before = capacityView(store.members(), store.projects(), store.availability(), "2030-01-07", 8);
    const row = before.rows.find((r) => r.member.id === ravi.id)!;
    const approved = allTasks(active.plan).flatMap((t) => t.allocations).filter((a) => a.memberId === ravi.id && a.date <= before.to).reduce((s, a) => s + a.hours, 0);
    assert.ok(row.booked > 0);
    assert.ok(Math.abs(row.booked - approved) < 0.05);
    assert.ok(before.tentative > 0, "the draft shows as tentative work");
    assert.deepEqual(row.projects.map((p) => p.status), [...row.projects.map((p) => p.status)].sort(), "approved projects are listed first");
    assert.ok(row.weeks.every((w) => w.booked <= w.available + 0.05), "the scheduler never books more than the time available");
    assert.equal(before.overbooked, 0);

    // Leave on a booked day leaves approved work in place, so that week is now overbooked.
    const booked = allTasks(active.plan).flatMap((t) => t.allocations).find((a) => a.memberId === ravi.id)!;
    store.addLeave({ memberId: ravi.id, startDate: booked.date, endDate: booked.date });
    const after = capacityView(store.members(), store.projects(), store.availability(), "2030-01-07", 8);
    const clashed = after.rows.find((r) => r.member.id === ravi.id)!.weeks.find((w) => w.state === "over");
    assert.ok(clashed, "the week with booked work on a leave day is flagged even if the week has room overall");
    assert.ok(Math.abs(clashed.clash - booked.hours) < 0.05);
    assert.equal(loadState(30, 10, 2), "over");
    assert.equal(after.overbooked, 1);
    assert.ok(after.rows.find((r) => r.member.id === asha.id));

    // Looking from after the due dates: unfinished approved work is overdue, not in the weeks.
    const late = capacityView(store.members(), store.projects(), store.availability(), "2031-06-02", 2);
    assert.equal(late.booked, 0);
    assert.ok(late.rows.some((r) => r.overdue.length > 0));
  } finally { store.close(); }
});
