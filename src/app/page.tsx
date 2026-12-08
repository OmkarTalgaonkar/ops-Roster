import Link from "next/link";
import { CalendarMode } from "@prisma/client";
import { GenerateButton } from "@/components/generate-button";
import {
  formatMonth,
  monthKey,
  parseMonthParam,
  shiftMonth,
  todayIso,
} from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getRoster, type DayRow } from "@/lib/roster";
import { advanceApproval, reassign } from "./actions";

export const dynamic = "force-dynamic";

type ViewMode = "company" | "pod" | "brand" | "process" | "employee";

const VALID_VIEWS: ViewMode[] = [
  "company",
  "pod",
  "brand",
  "process",
  "employee",
];

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function modeLabel(mode: CalendarMode) {
  if (mode === "ALL_365") return "365-day";
  if (mode === "EXCEPT_HOLIDAYS") return "No holidays";
  return "Sun & holidays off";
}

function formatOffDays(days: number[]) {
  if (!days || days.length === 0) return "Rotating / None fixed";
  return days.map((d) => dayNames[d] ?? String(d)).join(", ");
}

function formatUtcTimestamp(date: Date) {
  return `${date.toLocaleString("en-GB", { timeZone: "UTC" })} UTC`;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    day?: string;
    pod?: string;
    view?: string;
    process?: string;
  }>;
}) {
  const params = await searchParams;
  const { year, month } = parseMonthParam(params.month);
  const key = monthKey(year, month);
  const previous = shiftMonth(year, month, -1);
  const next = shiftMonth(year, month, 1);

  const fallbackToday = todayIso();
  const targetDay =
    params.day ??
    (fallbackToday.startsWith(`${key}-`) ? fallbackToday : `${key}-01`);

  const rawView = String(params.view ?? "company");
  const activeView: ViewMode = VALID_VIEWS.includes(rawView as ViewMode)
    ? (rawView as ViewMode)
    : "company";
  const selectedProcess = params.process ?? "";

  const monthStart = new Date(Date.UTC(year, month - 1, 1));
  const monthEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  const [
    roster,
    staffCount,
    podCount,
    brandCount,
    processList,
    rosterMonth,
    changeLogs,
    podsData,
    brandsData,
    processesData,
    employeesData,
  ] = await Promise.all([
    getRoster(year, month, targetDay),
    prisma.employee.count({ where: { active: true } }),
    prisma.pod.count(),
    prisma.brand.count(),
    prisma.process.findMany({
      select: { id: true, code: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.rosterMonth.findUnique({ where: { year_month: { year, month } } }),
    prisma.rosterChangeLog.findMany({
      where: { year, month },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.pod.findMany({
      orderBy: { name: "asc" },
      include: {
        employees: { where: { active: true }, orderBy: { name: "asc" } },
        brands: { orderBy: { name: "asc" } },
      },
    }),
    prisma.brand.findMany({
      orderBy: { name: "asc" },
      include: {
        pod: true,
        skills: { include: { employee: true } },
      },
    }),
    prisma.process.findMany({
      orderBy: { name: "asc" },
      include: {
        skills: { include: { employee: true } },
      },
    }),
    prisma.employee.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      include: {
        pod: true,
        primaryBrand: true,
        primaryProcess: true,
        leaves: {
          where: {
            startDate: { lte: monthEnd },
            endDate: { gte: monthStart },
          },
          orderBy: { startDate: "asc" },
        },
        assignments: {
          where: {
            date: { gte: monthStart, lte: monthEnd },
          },
          include: { brand: true, process: true },
          orderBy: { date: "asc" },
        },
      },
    }),
  ]);

  const status = rosterMonth?.status ?? "draft";
  const pad = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const dayView = roster.day;
  const selectedPod = params.pod ?? "all";
  const pods = dayView
    ? (Array.from(
        new Set(dayView.rows.map((r) => r.podName).filter(Boolean)),
      ) as string[])
    : [];
  const visibleRows = dayView
    ? selectedPod === "all"
      ? dayView.rows
      : dayView.rows.filter((r) => r.podName === selectedPod)
    : [];

  const filteredPods =
    selectedPod === "all"
      ? podsData
      : podsData.filter((p) => p.name === selectedPod);

  const filteredProcesses = selectedProcess
    ? processesData.filter(
        (p) => p.id === selectedProcess || p.code === selectedProcess,
      )
    : processesData;

  function buildViewHref(view: ViewMode, extra?: Record<string, string>) {
    const sp = new URLSearchParams();
    sp.set("month", key);
    if (params.day) sp.set("day", params.day);
    if (selectedPod !== "all") sp.set("pod", selectedPod);
    sp.set("view", view);
    if (extra) {
      for (const [k, v] of Object.entries(extra)) {
        if (v) sp.set(k, v);
        else sp.delete(k);
      }
    }
    return `/?${sp.toString()}`;
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">
            {formatMonth(year, month)}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">
            {staffCount} active staff across {podCount} pods, {brandCount}{" "}
            brands, and {processList.length} processes (
            {processList.map((p) => p.code).join(", ")}) with calendar modes,
            holidays, and rotational off-days.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/?month=${monthKey(previous.year, previous.month)}&view=${activeView}`}
            className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Previous
          </Link>
          <Link
            href={`/?month=${monthKey(next.year, next.month)}&view=${activeView}`}
            className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Next
          </Link>
          <a
            href={`/api/exports?month=${key}`}
            className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            Export CSV
          </a>
          <GenerateButton month={key} />
        </div>
      </div>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-medium uppercase tracking-wide text-stone-500">
            Approval Status
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              status === "published"
                ? "bg-emerald-50 text-emerald-900"
                : status === "pod_approved"
                  ? "bg-teal-50 text-teal-900"
                  : "bg-stone-100 text-stone-700"
            }`}
          >
            {status === "published"
              ? "Published"
              : status === "pod_approved"
                ? "Pod Lead Approved"
                : "Draft"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status === "draft" ? (
            <form action={advanceApproval}>
              <input type="hidden" name="month" value={key} />
              <input type="hidden" name="nextStatus" value="pod_approved" />
              <button
                type="submit"
                className="rounded-md border border-teal-800 px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50"
              >
                Approve as Pod Lead
              </button>
            </form>
          ) : null}
          {status === "pod_approved" ? (
            <form action={advanceApproval}>
              <input type="hidden" name="month" value={key} />
              <input type="hidden" name="nextStatus" value="published" />
              <button
                type="submit"
                className="rounded-md bg-teal-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-900"
              >
                Publish as Ops Manager
              </button>
            </form>
          ) : null}
          {status !== "draft" ? (
            <form action={advanceApproval}>
              <input type="hidden" name="month" value={key} />
              <input type="hidden" name="nextStatus" value="draft" />
              <button
                type="submit"
                className="rounded-md border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Reopen Draft
              </button>
            </form>
          ) : null}
        </div>
      </section>

      {changeLogs.length > 0 ? (
        <section className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Published Roster Change Notifications
          </p>
          <ul className="mt-1.5 space-y-1 text-xs text-amber-950">
            {changeLogs.map((log) => (
              <li key={log.id}>
                {log.summary} ({formatUtcTimestamp(log.createdAt)})
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-3">
        <Stat label="Coverage gaps" value={roster.gapCount} tone="gap" />
        <Stat
          label="Leave conflicts"
          value={roster.conflictCount}
          tone="conflict"
        />
        <Stat label="Assignments" value={roster.assignmentCount} tone="ok" />
      </section>

      <section className="rounded-xl border border-stone-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">
            Alternative Plan Comparison
          </h2>
          <span className="text-xs text-stone-500">
            {roster.comparison.slotDifferences} slot differences vs. shifted
            rotation plan
          </span>
        </div>
        <div className="mt-2.5 grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-lg bg-stone-50 p-3">
            <p className="font-semibold text-stone-900">Current Roster</p>
            <p className="mt-1 text-stone-700">
              {roster.comparison.currentAssignments} assignments ·{" "}
              {roster.comparison.currentGaps} gaps ·{" "}
              {roster.comparison.currentConflicts} conflicts
            </p>
          </div>
          <div className="rounded-lg bg-teal-50/70 p-3">
            <p className="font-semibold text-teal-950">
              Alternative Rotation Plan
            </p>
            <p className="mt-1 text-teal-900">
              {roster.comparison.altAssignments} assignments ·{" "}
              {roster.comparison.altGaps} gaps ·{" "}
              {roster.comparison.altConflicts} conflicts
            </p>
          </div>
        </div>
      </section>

      {roster.issues.length > 0 ? (
        <section className="rounded-xl border border-stone-200 bg-white">
          <div className="border-b border-stone-200 px-4 py-3">
            <h2 className="text-sm font-semibold text-stone-900">
              Needs attention
            </h2>
          </div>
          <ul className="max-h-72 divide-y divide-stone-100 overflow-auto">
            {roster.issues.map((issue, index) => (
              <li key={`${issue.iso}-${issue.tone}-${index}`}>
                <Link
                  href={`/?month=${key}&day=${issue.iso}&pod=${encodeURIComponent(selectedPod)}&view=company`}
                  className="block px-4 py-2.5 text-sm hover:bg-stone-50"
                >
                  <div className="flex items-baseline gap-3">
                    <span
                      className={`w-16 shrink-0 font-medium ${
                        issue.tone === "conflict"
                          ? "text-amber-800"
                          : issue.tone === "process"
                            ? "text-stone-500"
                            : "text-red-800"
                      }`}
                    >
                      {issue.label}
                    </span>
                    <span className="font-medium text-stone-800">
                      {issue.text}
                    </span>
                  </div>
                  <p className="mt-1 pl-19 text-xs text-stone-500">
                    {issue.explanation}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          No coverage gaps or leave conflicts this month.
        </p>
      )}

      <nav
        aria-label="Roster stakeholder views"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white p-2"
      >
        {(
          [
            ["company", "Company View"],
            ["pod", "Pod View"],
            ["brand", "Brand View"],
            ["process", "Process View"],
            ["employee", "Employee View"],
          ] as const
        ).map(([mode, label]) => {
          const isActive = activeView === mode;
          return (
            <Link
              key={mode}
              href={buildViewHref(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                isActive
                  ? "bg-stone-900 text-white"
                  : "text-stone-700 hover:bg-stone-100"
              }`}
            >
              {label}
            </Link>
          );
        })}
      </nav>

      {activeView === "company" ? (
        <div className="grid items-start gap-6 xl:grid-cols-[340px_1fr]">
          <section className="rounded-xl border border-stone-200 bg-white p-3">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium uppercase tracking-wide text-stone-500">
              {weekdays.map((day) => (
                <div key={day} className="py-1">
                  {day}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: pad }).map((_, index) => (
                <div key={`pad-${index}`} />
              ))}
              {roster.calendar.map((cell) => (
                <Link
                  key={cell.iso}
                  href={`/?month=${key}&day=${cell.iso}&pod=${encodeURIComponent(selectedPod)}&view=company`}
                  className={`flex min-h-16 flex-col rounded-md border px-1.5 py-1 text-left ${
                    cell.selected
                      ? "border-teal-800 bg-teal-50"
                      : cell.weekend
                        ? "border-stone-200 bg-stone-50 hover:border-stone-300"
                        : "border-stone-200 bg-white hover:border-stone-300"
                  }`}
                >
                  <span className="text-sm font-medium text-stone-900">
                    {cell.day}
                  </span>
                  {cell.gaps > 0 ? (
                    <span className="text-[11px] font-medium text-red-700">
                      {cell.gaps} gap{cell.gaps === 1 ? "" : "s"}
                    </span>
                  ) : null}
                  {cell.conflicts > 0 ? (
                    <span className="text-[11px] font-medium text-amber-800">
                      {cell.conflicts} leave
                    </span>
                  ) : null}
                </Link>
              ))}
            </div>
          </section>

          {dayView ? (
            <section className="rounded-xl border border-stone-200 bg-white">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-stone-200 px-4 py-3">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">
                    {dayView.fullLabel}
                  </h2>
                  <p className="text-sm text-stone-500">
                    {roster.generatedAt
                      ? `Roster generated ${formatUtcTimestamp(roster.generatedAt)}`
                      : "This month has not been generated yet."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 border-b border-stone-200 px-4 py-3">
                {dayView.processStats.map((stat) => (
                  <span
                    key={stat.id}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      stat.short > 0
                        ? "bg-red-50 text-red-800"
                        : "bg-stone-100 text-stone-700"
                    }`}
                  >
                    {stat.code} {stat.count}/{stat.min}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5 border-b border-stone-200 px-4 py-2.5">
                {["all", ...pods].map((pod) => (
                  <Link
                    key={pod}
                    href={`/?month=${key}&day=${dayView.iso}&pod=${encodeURIComponent(pod)}&view=company`}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      selectedPod === pod
                        ? "bg-teal-800 text-white"
                        : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                    }`}
                  >
                    {pod === "all" ? "All Pods" : pod}
                  </Link>
                ))}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead className="text-xs uppercase tracking-wide text-stone-500">
                    <tr>
                      <th className="px-4 py-2 font-medium">Brand</th>
                      <th className="px-4 py-2 font-medium">Status</th>
                      <th className="px-4 py-2 font-medium">Assigned</th>
                      <th className="px-4 py-2 font-medium">Backup</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {visibleRows.map((row) => (
                      <tr key={row.brandId}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-stone-900">
                            {row.brandName}
                          </div>
                          <div className="text-xs text-stone-500">
                            {row.brandCode}
                            {row.podName ? ` · ${row.podName}` : ""} ·{" "}
                            {modeLabel(row.calendarMode)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Status row={row} />
                        </td>
                        <td className="px-4 py-3 text-stone-800">
                          {row.employeeName ? (
                            <div>
                              <div>{row.employeeName}</div>
                              <div className="text-xs text-stone-500">
                                {row.processName}
                                {row.source === "manual" ? " · manual" : ""}
                                {row.employeeRole === "pod_lead"
                                  ? " · pod lead"
                                  : row.employeeRole === "backup"
                                    ? " · backup"
                                    : ""}
                              </div>
                            </div>
                          ) : (
                            <span className="text-stone-400">Uncovered</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.status === "covered" ? (
                            <span className="text-xs text-stone-400">
                              Covered
                            </span>
                          ) : (
                            <AssignForm date={dayView.iso} row={row} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {activeView === "pod" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {["all", ...podsData.map((p) => p.name)].map((podName) => (
              <Link
                key={podName}
                href={`/?month=${key}&pod=${encodeURIComponent(podName)}&view=pod`}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  selectedPod === podName
                    ? "bg-teal-800 text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                }`}
              >
                {podName === "all" ? "All Pods" : podName}
              </Link>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {filteredPods.map((pod) => {
              const podDayRows =
                dayView?.rows.filter((r) => r.podName === pod.name) ?? [];
              const podGaps = podDayRows.filter(
                (r) => r.status === "gap" || r.status === "conflict",
              ).length;
              return (
                <div
                  key={pod.id}
                  className="rounded-xl border border-stone-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-stone-900">
                        {pod.name}
                      </h2>
                      <p className="text-xs text-stone-500">
                        Pod Lead: {pod.leadName} · {pod.employees.length} staff ·{" "}
                        {pod.brands.length} brands
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        podGaps > 0
                          ? "bg-red-50 text-red-800"
                          : "bg-emerald-50 text-emerald-900"
                      }`}
                    >
                      {podGaps > 0 ? `${podGaps} issues today` : "All covered"}
                    </span>
                  </div>
                  <div className="mt-3 text-xs text-stone-700">
                    <span className="font-medium text-stone-900">Brands: </span>
                    {pod.brands.map((b) => b.name).join(", ") || "None"}
                  </div>
                  <div className="mt-1.5 text-xs text-stone-700">
                    <span className="font-medium text-stone-900">Team: </span>
                    {pod.employees.map((e) => e.name).join(", ") || "None"}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {activeView === "brand" ? (
        <section className="rounded-xl border border-stone-200 bg-white">
          <div className="border-b border-stone-200 px-4 py-3">
            <h2 className="text-base font-semibold text-stone-900">
              Brand Operating Rules & Daily Coverage ({dayView?.iso ?? key})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Brand</th>
                  <th className="px-4 py-2.5 font-medium">Calendar Rule</th>
                  <th className="px-4 py-2.5 font-medium">Assigned Staff</th>
                  <th className="px-4 py-2.5 font-medium">Today Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {brandsData.map((brand) => {
                  const row = dayView?.rows.find(
                    (r) => r.brandId === brand.id,
                  );
                  const staffNames = Array.from(
                    new Set(brand.skills.map((s) => s.employee.name)),
                  );
                  return (
                    <tr key={brand.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-stone-900">
                          {brand.name}
                        </div>
                        <div className="text-xs text-stone-500">
                          {brand.code}
                          {brand.pod ? ` · ${brand.pod.name}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-700">
                        <div>{modeLabel(brand.calendarMode)}</div>
                        <div className="text-stone-500">
                          Weekday: {brand.weekdayRequired ? "Req" : "Opt"} ·
                          Weekend: {brand.weekendRequired ? "Req" : "Opt"}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-700">
                        {staffNames.length > 0
                          ? staffNames.join(", ")
                          : "Unassigned"}
                      </td>
                      <td className="px-4 py-3">
                        {row ? (
                          <Status row={row} />
                        ) : (
                          <span className="text-xs text-stone-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {activeView === "process" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href={buildViewHref("process", { process: "" })}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                selectedProcess === ""
                  ? "bg-teal-800 text-white"
                  : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              All Processes
            </Link>
            {processesData.map((proc) => (
              <Link
                key={proc.id}
                href={buildViewHref("process", { process: proc.code })}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  selectedProcess === proc.code || selectedProcess === proc.id
                    ? "bg-teal-800 text-white"
                    : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                }`}
              >
                {proc.code}
              </Link>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {filteredProcesses.map((proc) => {
              const stat = dayView?.processStats.find((s) => s.id === proc.id);
              const skilledNames = Array.from(
                new Set(proc.skills.map((s) => s.employee.name)),
              );
              return (
                <div
                  key={proc.id}
                  className="rounded-xl border border-stone-200 bg-white p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-stone-900">
                        {proc.name} ({proc.code})
                      </h2>
                      <p className="text-xs text-stone-500">
                        Min staff — Weekday: {proc.weekdayMin} · Weekend:{" "}
                        {proc.weekendMin}
                      </p>
                    </div>
                    {stat ? (
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          stat.short > 0
                            ? "bg-red-50 text-red-800"
                            : "bg-stone-100 text-stone-700"
                        }`}
                      >
                        Today: {stat.count}/{stat.min}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 text-xs text-stone-700">
                    <span className="font-medium text-stone-900">
                      Skilled staff ({skilledNames.length}):{" "}
                    </span>
                    {skilledNames.join(", ") || "None"}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {activeView === "employee" ? (
        <section className="rounded-xl border border-stone-200 bg-white">
          <div className="border-b border-stone-200 px-4 py-3">
            <h2 className="text-base font-semibold text-stone-900">
              Employee Schedules, Weekly Offs & Leaves ({formatMonth(year, month)})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Employee</th>
                  <th className="px-4 py-2.5 font-medium">Pod & Role</th>
                  <th className="px-4 py-2.5 font-medium">Weekly Offs</th>
                  <th className="px-4 py-2.5 font-medium">Scheduled Days</th>
                  <th className="px-4 py-2.5 font-medium">Leaves in Month</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {employeesData.map((emp) => (
                  <tr key={emp.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-stone-900">
                        {emp.name}
                      </div>
                      <div className="text-xs text-stone-500">
                        {emp.primaryBrand ? emp.primaryBrand.name : "Multi-brand"}
                        {emp.primaryProcess ? ` · ${emp.primaryProcess.code}` : ""}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">
                      <div>{emp.pod?.name ?? "Unassigned Pod"}</div>
                      <div className="text-stone-500">{emp.role}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">
                      <div>{formatOffDays(emp.offDays)}</div>
                      <div className="text-stone-500">
                        Pref: {dayNames[emp.preferredOffDay] ?? emp.preferredOffDay}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-stone-900">
                      {emp.assignments.length} shifts
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-700">
                      {emp.leaves.length > 0
                        ? emp.leaves
                            .map(
                              (l) =>
                                `${l.startDate.toISOString().slice(0, 10)} → ${l.endDate.toISOString().slice(0, 10)} (${l.reason})`,
                            )
                            .join("; ")
                        : "None"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "gap" | "conflict" | "ok";
}) {
  const color =
    tone === "gap"
      ? "text-red-800"
      : tone === "conflict"
        ? "text-amber-800"
        : "text-stone-900";
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-4 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
        {label}
      </p>
      <p className={`mt-1 text-2xl font-semibold ${color}`}>{value}</p>
    </div>
  );
}

function Status({ row }: { row: DayRow }) {
  if (row.status === "gap") {
    return (
      <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-800">
        Gap
      </span>
    );
  }
  if (row.status === "conflict") {
    return (
      <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
        On leave · {row.leaveReason}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-900">
      Covered
    </span>
  );
}

function AssignForm({ date, row }: { date: string; row: DayRow }) {
  if (row.options.length === 0) {
    return (
      <span className="text-xs text-stone-500">No trained backup is free.</span>
    );
  }
  return (
    <form action={reassign} className="flex min-w-56 flex-col gap-2">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="brandId" value={row.brandId} />
      <select
        name="placement"
        defaultValue={row.options[0]?.value}
        className="rounded-md border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-800"
      >
        {row.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="w-fit rounded-md border border-teal-800 px-2 py-1 text-xs font-medium text-teal-900 hover:bg-teal-50"
      >
        {row.status === "gap" ? "Assign backup" : "Reassign"}
      </button>
    </form>
  );
}