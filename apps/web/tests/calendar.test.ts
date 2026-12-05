import test from "node:test";
import assert from "node:assert/strict";
import { allTasks, projectInput, type Member } from "../src/lib/model";
import { generateLocalPlan } from "../src/lib/planning";
import { schedulePlan } from "../src/lib/scheduler";
import { averageWorkingDays, calendarInput, capacityModel, DEFAULT_CALENDAR, describeWorkingDays, fullTimeWeeklyHours, isOfficeDay, leaveInput, officeDayHours, projectDayHours, type Availability, type WorkCalendar } from "../src/lib/calendar";
import { WorkspaceStore } from "../src/lib/store";
import { previewWorkspaceRestore, restoreBusinessRecords } from "../src/lib/workspace-backup";

// 10:00–18:30 with 1 h 30 of breaks, Monday to Saturday, 2nd and 4th Saturday off.
const office: WorkCalendar = { officeStart: "10:00", officeEnd: "18:30", breakMinutes: 90, focusPercent: 80, workingDays: [1, 2, 3, 4, 5, 6], saturdaysOff: [2, 4], holidays: [{ date: "2030-01-14", name: "Pongal" }] };
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const input = projectInput.parse({ title: "Company website", brief: "Build a company website with a contact form, a content editor and responsive service pages.", kind: "website", features: ["Contact form", "Content editor"], startDate: "2030-01-01", targetDate: "", holidays: [], repositoryUrl: "", provider: "local" });

test("office hours, breaks and the project share give daily and weekly capacity", () => {
  assert.equal(officeDayHours(office), 7);
  assert.equal(projectDayHours(office), 5.6);
  // 5 weekdays plus the 28 working Saturdays a year spread over 52.18 weeks.
  assert.ok(Math.abs(averageWorkingDays(office) - (5 + (1 - 24 / (365.2425 / 7)))) < 1e-9);
  assert.equal(fullTimeWeeklyHours(office), 31);
  assert.equal(averageWorkingDays(DEFAULT_CALENDAR), 5);
  assert.equal(describeWorkingDays(office), "Monday to Saturday; 2nd and 4th Saturday off");
  assert.equal(describeWorkingDays(DEFAULT_CALENDAR), "Monday to Friday");
});

test("the 2nd and 4th Saturdays, Sundays and company holidays are not office days", () => {
  // December 2026: Saturdays fall on the 5th, 12th, 19th and 26th.
  assert.equal(isOfficeDay(office, "2026-12-05"), true);
  assert.equal(isOfficeDay(office, "2026-12-12"), false);
  assert.equal(isOfficeDay(office, "2026-12-19"), true);
  assert.equal(isOfficeDay(office, "2026-12-26"), false);
  assert.equal(isOfficeDay(office, "2026-12-27"), false); // Sunday
  assert.equal(isOfficeDay(office, "2026-12-28"), true);
  assert.equal(isOfficeDay(office, "2030-01-14"), false); // company holiday
  assert.equal(isOfficeDay({ ...office, workingDays: [1, 2, 3, 4, 5] }, "2026-12-05"), false, "a Saturday rule applies only when Saturday is a working day");
});

test("invalid calendars and leave are refused", () => {
  assert.equal(calendarInput.safeParse({ ...office, officeEnd: "09:00" }).success, false);
  assert.equal(calendarInput.safeParse({ ...office, breakMinutes: 600 }).success, false);
  assert.equal(calendarInput.safeParse({ ...office, workingDays: [6], saturdaysOff: [1, 2, 3, 4, 5] }).success, false);
  assert.equal(calendarInput.safeParse({ ...office, officeStart: "00:00", officeEnd: "23:30", breakMinutes: 0, focusPercent: 100, workingDays: [0, 1, 2, 3, 4, 5, 6], saturdaysOff: [] }).success, false);
  assert.equal(calendarInput.safeParse({ ...office, holidays: [office.holidays[0], office.holidays[0]] }).success, false);
  assert.equal(leaveInput.safeParse({ memberId: A, startDate: "2030-01-10", endDate: "2030-01-09" }).success, false);
  assert.equal(leaveInput.safeParse({ memberId: A, startDate: "2030-01-09", endDate: "2030-01-10", halfDay: true }).success, false);
  assert.equal(leaveInput.safeParse({ memberId: A, startDate: "2030-01-09", endDate: "2030-01-09", halfDay: true }).success, true);
});

test("leave removes a person's hours; a half day removes half", () => {
  const member: Member = { id: A, name: "Ravi", role: "Full-stack", hoursPerWeek: 31 };
  const availability: Availability = { calendar: office, leave: [
    { id: "l1", memberId: A, startDate: "2030-01-08", endDate: "2030-01-09", halfDay: false, note: "", createdAt: "2030-01-01T00:00:00Z" },
    { id: "l2", memberId: A, startDate: "2030-01-10", endDate: "2030-01-10", halfDay: true, note: "", createdAt: "2030-01-01T00:00:00Z" },
  ] };
  const model = capacityModel(availability, ["2030-01-11"]);
  const daily = 31 / averageWorkingDays(office);
  assert.equal(model.hours(member, "2030-01-07"), daily);
  assert.equal(model.hours(member, "2030-01-08"), 0);
  assert.equal(model.hours(member, "2030-01-10"), daily / 2);
  assert.equal(model.hours(member, "2030-01-11"), 0, "project holidays still apply");
  assert.equal(model.hours({ ...member, id: B }, "2030-01-08"), daily, "leave belongs to one person");
});

test("the planner books work on office days only and around leave", () => {
  const members: Member[] = [{ id: A, name: "Lead", role: "Lead", hoursPerWeek: 31 }, { id: B, name: "Dev", role: "Full-stack", hoursPerWeek: 31 }];
  const leave = [{ id: "l1", memberId: B, startDate: "2030-01-15", endDate: "2030-01-18", halfDay: false, note: "", createdAt: "2030-01-01T00:00:00Z" }];
  const plan = schedulePlan(generateLocalPlan(input), members, "2030-01-01", [], [], [], { calendar: office, leave });
  const allocations = allTasks(plan).flatMap((t) => t.allocations);
  assert.ok(plan.forecastDate);
  assert.ok(allocations.length > 0);
  for (const a of allocations) assert.ok(isOfficeDay(office, a.date), `${a.date} is not an office day`);
  assert.ok(allocations.some((a) => new Date(`${a.date}T00:00:00Z`).getUTCDay() === 6), "working Saturdays are used");
  assert.ok(!allocations.some((a) => a.memberId === B && a.date >= "2030-01-15" && a.date <= "2030-01-18"), "nothing is booked during leave");
  // Without a calendar the original Monday-to-Friday rule applies unchanged.
  const legacy = allTasks(schedulePlan(generateLocalPlan(input), members, "2030-01-01")).flatMap((t) => t.allocations);
  assert.ok(legacy.every((a) => ![0, 6].includes(new Date(`${a.date}T00:00:00Z`).getUTCDay())));
});

test("saving the calendar updates full-office-time members and recalculates drafts", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0, officeHours: true });
    const part = store.saveMember({ name: "Asha", role: "Lead", hoursPerWeek: 12 });
    assert.equal(ravi.hoursPerWeek, fullTimeWeeklyHours(DEFAULT_CALENDAR), "the server sets office-time hours, not the client");
    const project = store.createProject(input, generateLocalPlan(input));
    store.saveCalendar(office);
    assert.equal(store.members().find((m) => m.id === ravi.id)!.hoursPerWeek, 31);
    assert.equal(store.members().find((m) => m.id === part.id)!.hoursPerWeek, 12, "custom hours stay as entered");
    const refreshed = store.project(project.id);
    assert.ok(refreshed.version > project.version);
    for (const a of allTasks(refreshed.plan).flatMap((t) => t.allocations)) assert.ok(isOfficeDay(office, a.date));
    assert.throws(() => store.saveCalendar({ ...office, officeEnd: "08:00" }));
    assert.deepEqual(store.calendar(), office);
  } finally { store.close(); }
});

test("leave moves draft work, reports approved work booked on those days, and cannot overlap", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.saveCalendar(office);
    const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0, officeHours: true });
    store.saveMember({ name: "Asha", role: "Lead", hoursPerWeek: 0, officeHours: true });
    let active = store.createProject(input, generateLocalPlan(input));
    active.plan.assumptions.forEach((_, index) => { active = store.act(active.id, { action: "resolveAssumption", version: active.version, index, resolved: true }); });
    active = store.act(active.id, { action: "approve", version: active.version, acknowledgeRisk: true });
    const booked = allTasks(active.plan).flatMap((t) => t.allocations).find((a) => a.memberId === ravi.id)!;
    assert.ok(booked, "Ravi has approved work");
    const draft = store.createProject({ ...input, title: "Second site" }, generateLocalPlan(input));

    const { conflicts } = store.addLeave({ memberId: ravi.id, startDate: booked.date, endDate: booked.date });
    assert.equal(conflicts.length >= 1, true);
    assert.equal(conflicts[0].projectTitle, input.title);
    assert.deepEqual(store.project(active.id).plan, active.plan, "approved plans are not moved");
    assert.ok(!allTasks(store.project(draft.id).plan).some((t) => t.allocations.some((a) => a.memberId === ravi.id && a.date === booked.date)), "drafts avoid the leave day");
    assert.throws(() => store.addLeave({ memberId: ravi.id, startDate: booked.date, endDate: booked.date }), /already has leave/);
    assert.throws(() => store.addLeave({ memberId: B, startDate: "2030-02-01", endDate: "2030-02-01" }), /existing team member/);

    const entry = store.leave()[0];
    store.removeLeave(entry.id);
    assert.equal(store.leave().length, 0);
    assert.throws(() => store.removeLeave(entry.id), /no longer exists/);
  } finally { store.close(); }
});

test("backups carry the calendar and leave; removing a member removes their leave", () => {
  const store = new WorkspaceStore(":memory:");
  try {
    store.saveCalendar(office);
    const ravi = store.saveMember({ name: "Ravi", role: "Full-stack", hoursPerWeek: 0, officeHours: true });
    store.addLeave({ memberId: ravi.id, startDate: "2030-03-04", endDate: "2030-03-06", note: "Wedding" });
    const saved = store.exportData();
    assert.deepEqual(saved.calendar, office); assert.equal(saved.leave.length, 1);

    store.saveCalendar(DEFAULT_CALENDAR); store.removeLeave(store.leave()[0].id);
    const preview = previewWorkspaceRestore(store, saved);
    restoreBusinessRecords(store, saved, preview.fingerprint);
    assert.deepEqual(store.calendar(), office);
    assert.equal(store.leave()[0].note, "Wedding");

    // An older backup without calendar or leave keeps the current calendar.
    const { calendar: _c, leave: _l, ...older } = store.exportData();
    restoreBusinessRecords(store, older, previewWorkspaceRestore(store, older).fingerprint);
    assert.deepEqual(store.calendar(), office); assert.equal(store.leave().length, 1);

    store.removeMember(ravi.id);
    assert.equal(store.leave().length, 0);
  } finally { store.close(); }
});
