import { AssignmentSource, CalendarMode, Prisma } from "@prisma/client";
import {
  coversDate,
  daysInMonth,
  formatShortDay,
  isoDate,
  utcDate,
  weekdayLabel,
} from "./dates";
import { prisma } from "./db";

const employeeArgs = Prisma.validator<Prisma.EmployeeDefaultArgs>()({
  include: { brandSkills: true, processSkills: true, pod: true },
});

type Staff = Prisma.EmployeeGetPayload<typeof employeeArgs>;

type LeaveRow = {
  employeeId: string;
  startDate: Date;
  endDate: Date;
  reason: string;
  appliedAfterRoster: boolean;
};

type ProcessRow = {
  id: string;
  name: string;
  code: string;
  weekdayMin: number;
  weekendMin: number;
};

type BrandRow = {
  id: string;
  name: string;
  code: string;
  calendarMode: CalendarMode;
  weekdayRequired: boolean;
  weekendRequired: boolean;
  podId: string | null;
  pod?: { name: string } | null;
};

export type PlacementOption = {
  value: string;
  label: string;
};

export type DayRow = {
  brandId: string;
  brandName: string;
  brandCode: string;
  podName: string | null;
  calendarMode: CalendarMode;
  status: "covered" | "gap" | "conflict";
  employeeName: string | null;
  employeeRole: string | null;
  processName: string | null;
  processCode: string | null;
  source: AssignmentSource | null;
  leaveReason: string | null;
  options: PlacementOption[];
};

export type RosterIssue = {
  iso: string;
  label: string;
  tone: "gap" | "conflict" | "process";
  text: string;
  explanation: string;
};

export type PlanComparisonSummary = {
  currentAssignments: number;
  currentGaps: number;
  currentConflicts: number;
  altAssignments: number;
  altGaps: number;
  altConflicts: number;
  slotDifferences: number;
};

function isBrandOperatingOnDate(
  brand: BrandRow,
  date: Date,
  holidaySet: Set<string>,
): boolean {
  const iso = isoDate(date);
  const isHoliday = holidaySet.has(iso);
  const isSunday = date.getUTCDay() === 0;
  const isSaturday = date.getUTCDay() === 6;

  if (brand.calendarMode === "ALL_365") {
    return isSaturday || isSunday ? brand.weekendRequired : brand.weekdayRequired;
  }
  if (brand.calendarMode === "EXCEPT_HOLIDAYS") {
    if (isHoliday) return false;
    return isSaturday || isSunday ? brand.weekendRequired : brand.weekdayRequired;
  }
  if (isSunday || isHoliday) return false;
  return isSaturday ? brand.weekendRequired : brand.weekdayRequired;
}

/**
 * Fairly distributes weekly off-days (Mon=1..Sat=6) across staff while
 * honoring each employee's preferredOffDay on even weeks and rotating fairly on odd weeks.
 */
function getBalancedOffDay(
  employee: Staff,
  date: Date,
  staffIndex: number,
  altPlan = false,
): number {
  const weekIndex = Math.floor((date.getUTCDate() - 1) / 7) + (altPlan ? 1 : 0);
  if (
    weekIndex % 2 === 0 &&
    employee.preferredOffDay >= 1 &&
    employee.preferredOffDay <= 6
  ) {
    return employee.preferredOffDay;
  }
  const shift = altPlan ? 2 : 0;
  return (
    ((employee.preferredOffDay + weekIndex + (staffIndex % 3) + shift) % 6) + 1
  );
}

function simulateAssignments(
  year: number,
  month: number,
  employees: Staff[],
  brands: BrandRow[],
  processes: ProcessRow[],
  leaves: LeaveRow[],
  holidaySet: Set<string>,
  altPlan = false,
): Prisma.AssignmentCreateManyInput[] {
  const employeeRank = new Map(employees.map((emp, idx) => [emp.id, idx]));
  const shiftCounts = new Map(employees.map((emp) => [emp.id, 0]));
  const rows: Prisma.AssignmentCreateManyInput[] = [];

  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    const date = utcDate(year, month, day);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    const demand = brands.filter((brand) =>
      isBrandOperatingOnDate(brand, date, holidaySet),
    );

    const available = employees.filter((employee) => {
      const idx = employeeRank.get(employee.id) ?? 0;
      const rotOff = getBalancedOffDay(employee, date, idx, altPlan);
      if (
        employee.offDays.includes(date.getUTCDay()) ||
        date.getUTCDay() === rotOff
      ) {
        return false;
      }
      return !leaves.some(
        (leave) =>
          !leave.appliedAfterRoster &&
          leave.employeeId === employee.id &&
          coversDate(leave.startDate, leave.endDate, date),
      );
    });

    const counts = new Map(processes.map((process) => [process.id, 0]));
    const remaining = new Set(available.map((employee) => employee.id));

    const ordered = [...demand].sort((a, b) => {
      const aCount = available.filter((employee) =>
        canCoverBrand(employee, a.id),
      ).length;
      const bCount = available.filter((employee) =>
        canCoverBrand(employee, b.id),
      ).length;
      return aCount - bCount || a.name.localeCompare(b.name);
    });

    for (const brand of ordered) {
      const candidates = available
        .filter(
          (employee) =>
            remaining.has(employee.id) && canCoverBrand(employee, brand.id),
        )
        .sort(
          (a, b) =>
            scoreCandidate(a, brand.id, shiftCounts.get(a.id) ?? 0) -
            scoreCandidate(b, brand.id, shiftCounts.get(b.id) ?? 0),
        );
      const chosen = candidates[0];
      if (!chosen) continue;
      const process = chooseProcess(chosen, processes, counts, weekend);
      if (!process) continue;
      rows.push({
        date,
        employeeId: chosen.id,
        brandId: brand.id,
        processId: process.id,
        source: "generated",
      });
      remaining.delete(chosen.id);
      counts.set(process.id, (counts.get(process.id) ?? 0) + 1);
      shiftCounts.set(chosen.id, (shiftCounts.get(chosen.id) ?? 0) + 1);
    }
  }

  return rows;
}

export async function generateRoster(year: number, month: number, altPlan = false) {
  const [employees, brands, processes, leaves, holidays] = await Promise.all([
    prisma.employee.findMany({
      ...employeeArgs,
      where: { active: true },
      orderBy: { name: "asc" },
    }),
    prisma.brand.findMany({ include: { pod: true } }),
    prisma.process.findMany(),
    prisma.leave.findMany(),
    prisma.holiday.findMany(),
  ]);

  const holidaySet = new Set(holidays.map((h) => isoDate(h.date)));
  const start = utcDate(year, month, 1);
  const end = utcDate(year, month, daysInMonth(year, month));
  const rows = simulateAssignments(
    year,
    month,
    employees,
    brands,
    processes,
    leaves,
    holidaySet,
    altPlan,
  );

  await prisma.$transaction(async (tx) => {
    await tx.assignment.deleteMany({
      where: { date: { gte: start, lte: end } },
    });
    if (rows.length > 0) {
      await tx.assignment.createMany({ data: rows });
    }
    await tx.rosterMonth.upsert({
      where: { year_month: { year, month } },
      create: { year, month },
      update: { generatedAt: new Date() },
    });
  });
}

export async function getRoster(year: number, month: number, selectedIso: string) {
  const start = utcDate(year, month, 1);
  const end = utcDate(year, month, daysInMonth(year, month));
  const [employees, brands, processes, leaves, holidays, assignments, rosterMonth] =
    await Promise.all([
      prisma.employee.findMany({
        ...employeeArgs,
        orderBy: { name: "asc" },
      }),
      prisma.brand.findMany({ include: { pod: true }, orderBy: { name: "asc" } }),
      prisma.process.findMany({ orderBy: { name: "asc" } }),
      prisma.leave.findMany({
        where: { startDate: { lte: end }, endDate: { gte: start } },
      }),
      prisma.holiday.findMany({
        where: { date: { gte: start, lte: end } },
      }),
      prisma.assignment.findMany({
        where: { date: { gte: start, lte: end } },
        include: {
          employee: true,
          brand: true,
          process: true,
        },
      }),
      prisma.rosterMonth.findUnique({ where: { year_month: { year, month } } }),
    ]);

  const employeeRank = new Map(employees.map((emp, idx) => [emp.id, idx]));
  const holidaySet = new Set(holidays.map((h) => isoDate(h.date)));
  const issues: RosterIssue[] = [];
  let gapCount = 0;
  let conflictCount = 0;
  const calendar: {
    iso: string;
    day: number;
    weekday: string;
    weekend: boolean;
    gaps: number;
    conflicts: number;
    selected: boolean;
  }[] = [];

  let selected = parseSelected(selectedIso, year, month);
  const days = [];

  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    const date = utcDate(year, month, day);
    const iso = isoDate(date);
    const built = buildDay(
      date,
      brands,
      processes,
      employees,
      employeeRank,
      leaves,
      holidaySet,
      assignments,
    );
    gapCount += built.gaps;
    conflictCount += built.conflicts;
    for (const issue of built.issues) issues.push(issue);
    calendar.push({
      iso,
      day,
      weekday: weekdayLabel(date.getUTCDay()),
      weekend: date.getUTCDay() === 0 || date.getUTCDay() === 6,
      gaps: built.gaps,
      conflicts: built.conflicts,
      selected: iso === selected,
    });
    days.push({ iso, ...built });
  }

  if (!calendar.some((cell) => cell.selected)) {
    selected = calendar[0]?.iso ?? selected;
    if (calendar[0]) calendar[0].selected = true;
  }

  const selectedDay = days.find((day) => day.iso === selected) ?? days[0];

  const activeEmployees = employees.filter((e) => e.active);
  const altRows = simulateAssignments(
    year,
    month,
    activeEmployees,
    brands,
    processes,
    leaves,
    holidaySet,
    true,
  );
  const currentMap = new Map(
    assignments.map((a) => [`${isoDate(a.date)}|${a.brandId}`, a.employeeId]),
  );
  const altMap = new Map(
    altRows.map((a) => [`${isoDate(new Date(a.date))}|${a.brandId}`, a.employeeId]),
  );
  const allKeys = new Set([...currentMap.keys(), ...altMap.keys()]);
  let slotDifferences = 0;
  for (const key of allKeys) {
    if (currentMap.get(key) !== altMap.get(key)) {
      slotDifferences += 1;
    }
  }

  let altGaps = 0;
  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    const date = utcDate(year, month, day);
    const requiredBrands = brands.filter((b) =>
      isBrandOperatingOnDate(b, date, holidaySet),
    );
    const dayAltCount = altRows.filter(
      (r) => new Date(r.date).getTime() === date.getTime(),
    ).length;
    altGaps += Math.max(0, requiredBrands.length - dayAltCount);
  }

  const altConflicts = altRows.filter((r) =>
    leaves.some(
      (l) =>
        l.employeeId === r.employeeId &&
        coversDate(l.startDate, l.endDate, new Date(r.date)),
    ),
  ).length;

  const comparison: PlanComparisonSummary = {
    currentAssignments: assignments.length,
    currentGaps: gapCount,
    currentConflicts: conflictCount,
    altAssignments: altRows.length,
    altGaps,
    altConflicts,
    slotDifferences,
  };

  return {
    generatedAt: rosterMonth?.generatedAt ?? null,
    gapCount,
    conflictCount,
    assignmentCount: assignments.length,
    issues,
    calendar,
    comparison,
    day: selectedDay
      ? {
          iso: selectedDay.iso,
          label: formatShortDay(
            utcDate(year, month, Number(selectedDay.iso.slice(8))),
          ),
          fullLabel: new Intl.DateTimeFormat("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: "UTC",
          }).format(parseSelectedDate(selectedDay.iso)),
          processStats: selectedDay.processStats,
          rows: selectedDay.rows,
        }
      : null,
  };
}

export async function assignBackup(input: {
  date: Date;
  brandId: string;
  employeeId: string;
  processId: string;
}) {
  const employees = await prisma.employee.findMany({
    ...employeeArgs,
    orderBy: { name: "asc" },
  });
  const employeeIndex = employees.findIndex((item) => item.id === input.employeeId);
  const employee = employeeIndex >= 0 ? employees[employeeIndex] : undefined;
  const brand = await prisma.brand.findUnique({ where: { id: input.brandId } });
  const process = await prisma.process.findUnique({
    where: { id: input.processId },
  });
  if (!employee || !brand || !process || !employee.active) {
    throw new Error("That backup is no longer available.");
  }
  const rotOff = getBalancedOffDay(employee, input.date, employeeIndex);
  if (
    employee.offDays.includes(input.date.getUTCDay()) ||
    input.date.getUTCDay() === rotOff
  ) {
    throw new Error(`${employee.name} is off that day.`);
  }
  if (
    !canCoverBrand(employee, brand.id) ||
    !canCoverProcess(employee, process.id)
  ) {
    throw new Error(
      `${employee.name} is not trained for that brand and process.`,
    );
  }

  const leave = await prisma.leave.findFirst({
    where: {
      employeeId: employee.id,
      startDate: { lte: input.date },
      endDate: { gte: input.date },
    },
  });
  if (leave) {
    throw new Error(`${employee.name} is on leave (${leave.reason}).`);
  }

  const elsewhere = await prisma.assignment.findUnique({
    where: {
      date_employeeId: { date: input.date, employeeId: employee.id },
    },
  });
  if (elsewhere && elsewhere.brandId !== brand.id) {
    throw new Error(`${employee.name} is already scheduled that day.`);
  }

  await prisma.$transaction(async (tx) => {
    await tx.assignment.deleteMany({
      where: { date: input.date, brandId: brand.id },
    });
    await tx.assignment.create({
      data: {
        date: input.date,
        brandId: brand.id,
        employeeId: employee.id,
        processId: process.id,
        source: "manual",
      },
    });
  });
}

function explainGap(
  brand: BrandRow,
  date: Date,
  employees: Staff[],
  employeeRank: Map<string, number>,
  leaves: LeaveRow[],
): string {
  const trained = employees.filter(
    (emp) => emp.active && canCoverBrand(emp, brand.id),
  );
  if (trained.length === 0) {
    return `No active staff are mapped to ${brand.name} (${brand.calendarMode}).`;
  }
  const onLeaveNames: string[] = [];
  const offDayNames: string[] = [];

  for (const emp of trained) {
    const hasLeave = leaves.some(
      (l) =>
        l.employeeId === emp.id &&
        coversDate(l.startDate, l.endDate, date),
    );
    if (hasLeave) {
      onLeaveNames.push(emp.name);
      continue;
    }
    const idx = employeeRank.get(emp.id) ?? 0;
    const rotOff = getBalancedOffDay(emp, date, idx);
    if (
      emp.offDays.includes(date.getUTCDay()) ||
      date.getUTCDay() === rotOff
    ) {
      offDayNames.push(emp.name);
    }
  }

  const reasons: string[] = [];
  if (onLeaveNames.length > 0) {
    reasons.push(`on leave: ${onLeaveNames.join(", ")}`);
  }
  if (offDayNames.length > 0) {
    reasons.push(`on scheduled weekly off: ${offDayNames.join(", ")}`);
  }
  if (reasons.length > 0) {
    return `Trained staff for ${brand.name} are unavailable (${reasons.join("; ")}) or already covering another brand.`;
  }
  return `All brand-trained staff for ${brand.name} were already assigned to higher-priority brands that day.`;
}

function buildDay(
  date: Date,
  brands: BrandRow[],
  processes: ProcessRow[],
  employees: Staff[],
  employeeRank: Map<string, number>,
  leaves: LeaveRow[],
  holidaySet: Set<string>,
  assignments: Prisma.AssignmentGetPayload<{
    include: { employee: true; brand: true; process: true };
  }>[],
) {
  const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
  const iso = isoDate(date);
  const dayAssignments = assignments.filter(
    (assignment) => assignment.date.getTime() === date.getTime(),
  );
  const required = brands.filter((brand) =>
    isBrandOperatingOnDate(brand, date, holidaySet),
  );
  const counts = new Map(
    processes.map((process) => [
      process.id,
      dayAssignments.filter((assignment) => assignment.processId === process.id)
        .length,
    ]),
  );
  const busy = new Set(
    dayAssignments.map((assignment) => assignment.employeeId),
  );
  const rows: DayRow[] = required.map((brand) => {
    const assignment = dayAssignments.find((item) => item.brandId === brand.id);
    const leave = assignment
      ? leaves.find(
          (item) =>
            item.employeeId === assignment.employeeId &&
            coversDate(item.startDate, item.endDate, date),
        )
      : undefined;
    const status = !assignment ? "gap" : leave ? "conflict" : "covered";
    const options = placementOptions(
      employees,
      employeeRank,
      leaves,
      date,
      brand.id,
      processes,
      counts,
      busy,
      assignment?.employeeId,
    );
    return {
      brandId: brand.id,
      brandName: brand.name,
      brandCode: brand.code,
      podName: brand.pod?.name ?? null,
      calendarMode: brand.calendarMode,
      status,
      employeeName: assignment?.employee.name ?? null,
      employeeRole: assignment?.employee.role ?? null,
      processName: assignment?.process.name ?? null,
      processCode: assignment?.process.code ?? null,
      source: assignment?.source ?? null,
      leaveReason: leave?.reason ?? null,
      options,
    };
  });

  const processStats = processes.map((process) => {
    const min = weekend ? process.weekendMin : process.weekdayMin;
    const count = counts.get(process.id) ?? 0;
    return {
      id: process.id,
      name: process.name,
      code: process.code,
      count,
      min,
      short: Math.max(0, min - count),
    };
  });

  const issues: RosterIssue[] = [];
  for (const row of rows) {
    if (row.status === "gap") {
      const brandObj = required.find((b) => b.id === row.brandId)!;
      issues.push({
        iso,
        label: formatShortDay(date),
        tone: "gap",
        text: `${row.brandName} has no coverage`,
        explanation: explainGap(brandObj, date, employees, employeeRank, leaves),
      });
    }
    if (row.status === "conflict" && row.employeeName) {
      issues.push({
        iso,
        label: formatShortDay(date),
        tone: "conflict",
        text: `${row.employeeName} is on leave but still scheduled for ${row.brandName}`,
        explanation: `Leave (${row.leaveReason ?? "Leave"}) overlaps ${iso}; reassign a free trained backup to resolve the conflict.`,
      });
    }
  }
  for (const stat of processStats) {
    if (stat.short > 0) {
      issues.push({
        iso,
        label: formatShortDay(date),
        tone: "process",
        text: `${stat.name} is short ${stat.short} (${stat.count}/${stat.min})`,
        explanation: `Only ${stat.count} of ${stat.min} required ${stat.code} slots were filled after off-days and leaves.`,
      });
    }
  }

  return {
    gaps: rows.filter((row) => row.status === "gap").length,
    conflicts: rows.filter((row) => row.status === "conflict").length,
    issues,
    processStats,
    rows,
  };
}

function backupScore(employee: Staff, brandId: string): number {
  const roleWeight =
    employee.role === "backup" ? 0 : employee.role === "specialist" ? 15 : 30;
  const primaryWeight = employee.primaryBrandId === brandId ? 0 : 10;
  return roleWeight + primaryWeight + employee.brandSkills.length;
}

function placementOptions(
  employees: Staff[],
  employeeRank: Map<string, number>,
  leaves: LeaveRow[],
  date: Date,
  brandId: string,
  processes: ProcessRow[],
  counts: Map<string, number>,
  busy: Set<string>,
  currentEmployeeId?: string,
) {
  const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
  const options: PlacementOption[] = [];
  const eligible = employees
    .filter((employee) => {
      if (!employee.active) return false;
      if (employee.id !== currentEmployeeId && busy.has(employee.id)) return false;
      const idx = employeeRank.get(employee.id) ?? 0;
      const rotOff = getBalancedOffDay(employee, date, idx);
      if (
        employee.offDays.includes(date.getUTCDay()) ||
        date.getUTCDay() === rotOff
      ) {
        return false;
      }
      if (
        leaves.some(
          (leave) =>
            leave.employeeId === employee.id &&
            coversDate(leave.startDate, leave.endDate, date),
        )
      ) {
        return false;
      }
      return canCoverBrand(employee, brandId);
    })
    .sort(
      (a, b) =>
        backupScore(a, brandId) - backupScore(b, brandId) ||
        a.name.localeCompare(b.name),
    );

  eligible.forEach((employee, empIdx) => {
    const skills = [...processes]
      .filter((process) => canCoverProcess(employee, process.id))
      .sort((a, b) => {
        const aShort =
          (weekend ? a.weekendMin : a.weekdayMin) - (counts.get(a.id) ?? 0);
        const bShort =
          (weekend ? b.weekendMin : b.weekdayMin) - (counts.get(b.id) ?? 0);
        return bShort - aShort || a.name.localeCompare(b.name);
      });
    skills.forEach((process, procIdx) => {
      const role = employee.role === "pod_lead" ? "pod lead" : employee.role;
      const tag =
        empIdx === 0 && procIdx === 0
          ? " · ★ recommended"
          : procIdx === 0
            ? " · best process"
            : "";
      options.push({
        value: `${employee.id}|${process.id}`,
        label: `${employee.name} (${role}) · ${process.name}${tag}`,
      });
    });
  });
  return options;
}

function canCoverBrand(employee: Staff, brandId: string) {
  return employee.brandSkills.some((skill) => skill.brandId === brandId);
}

function canCoverProcess(employee: Staff, processId: string) {
  return employee.processSkills.some((skill) => skill.processId === processId);
}

function scoreCandidate(employee: Staff, brandId: string, currentShifts: number) {
  const primary = employee.primaryBrandId === brandId ? 0 : 100;
  const roleWeight =
    employee.role === "specialist" ? 0 : employee.role === "pod_lead" ? 5 : 10;
  const fairnessWeight = currentShifts * 2;
  return primary + roleWeight + fairnessWeight + employee.brandSkills.length;
}

function chooseProcess(
  employee: Staff,
  processes: ProcessRow[],
  counts: Map<string, number>,
  weekend: boolean,
) {
  const skills = processes.filter((process) =>
    canCoverProcess(employee, process.id),
  );
  skills.sort((a, b) => {
    const aMin = weekend ? a.weekendMin : a.weekdayMin;
    const bMin = weekend ? b.weekendMin : b.weekdayMin;
    const aGap = (counts.get(a.id) ?? 0) - aMin;
    const bGap = (counts.get(b.id) ?? 0) - bMin;
    if (aGap !== bGap) return aGap - bGap;
    if (employee.primaryProcessId === a.id) return -1;
    if (employee.primaryProcessId === b.id) return 1;
    return a.name.localeCompare(b.name);
  });
  return skills[0];
}

function parseSelected(selectedIso: string, year: number, month: number) {
  const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(selectedIso);
  if (!parsed) return isoDate(utcDate(year, month, 1));
  if (Number(parsed[1]) !== year || Number(parsed[2]) !== month) {
    return isoDate(utcDate(year, month, 1));
  }
  return selectedIso;
}

function parseSelectedDate(iso: string) {
  return utcDate(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)),
    Number(iso.slice(8, 10)),
  );
}