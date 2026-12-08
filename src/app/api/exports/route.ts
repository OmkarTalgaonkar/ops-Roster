import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { daysInMonth, isoDate, parseMonthParam, utcDate } from "@/lib/dates";

function csvCell(value: string | number | null | undefined) {
  const str = String(value ?? "");
  return `"${str.replaceAll('"', '""')}"`;
}

export async function GET(request: NextRequest) {
  const monthParam = request.nextUrl.searchParams.get("month") ?? undefined;
  const { year, month } = parseMonthParam(monthParam);
  const start = utcDate(year, month, 1);
  const end = utcDate(year, month, daysInMonth(year, month));

  const assignments = await prisma.assignment.findMany({
    where: { date: { gte: start, lte: end } },
    include: {
      brand: { include: { pod: true } },
      employee: true,
      process: true,
    },
    orderBy: [{ date: "asc" }, { brand: { name: "asc" } }],
  });

  const headers = [
    "Date",
    "Brand",
    "Brand Code",
    "Pod",
    "Process",
    "Process Code",
    "Employee",
    "Role",
    "Source",
  ];

  const lines = [
    headers.map(csvCell).join(","),
    ...assignments.map((row) =>
      [
        isoDate(row.date),
        row.brand.name,
        row.brand.code,
        row.brand.pod?.name ?? "",
        row.process.name,
        row.process.code,
        row.employee.name,
        row.employee.role,
        row.source,
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  const filename = `ops-roster-${year}-${String(month).padStart(2, "0")}.csv`;

  return new NextResponse(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}