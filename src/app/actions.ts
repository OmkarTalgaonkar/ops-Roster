"use server";

import { revalidatePath } from "next/cache";
import { parseMonthParam, utcDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { assignBackup, generateRoster } from "@/lib/roster";

export async function regenerate(monthValue: string) {
  const { year, month } = parseMonthParam(monthValue);
  await generateRoster(year, month);
  await prisma.rosterMonth.updateMany({
    where: { year, month },
    data: { status: "draft", podApprovedAt: null, publishedAt: null },
  });
  revalidatePath("/");
}
export async function generateMonth(monthValue: string | FormData) {
  const raw =
    typeof monthValue === "string"
      ? monthValue
      : String(monthValue.get("month") ?? "");
  return regenerate(raw);
}

export async function advanceApproval(formData: FormData) {
  const monthValue = String(formData.get("month") ?? "");
  const nextStatus = String(formData.get("nextStatus") ?? "draft");
  const { year, month } = parseMonthParam(monthValue);

  await prisma.rosterMonth.upsert({
    where: { year_month: { year, month } },
    create: {
      year,
      month,
      status: nextStatus,
      podApprovedAt: nextStatus === "pod_approved" ? new Date() : null,
      publishedAt: nextStatus === "published" ? new Date() : null,
    },
    update: {
      status: nextStatus,
      ...(nextStatus === "pod_approved" ? { podApprovedAt: new Date() } : {}),
      ...(nextStatus === "published" ? { publishedAt: new Date() } : {}),
      ...(nextStatus === "draft"
        ? { podApprovedAt: null, publishedAt: null }
        : {}),
    },
  });

  revalidatePath("/");
}

export async function reassign(formData: FormData) {
  const iso = String(formData.get("date") ?? "");
  const brandId = String(formData.get("brandId") ?? "");
  const placement = String(formData.get("placement") ?? "");
  const [employeeId, processId] = placement.split("|");
  if (!iso || !brandId || !employeeId || !processId) {
    throw new Error("Choose a backup person and process.");
  }
  const date = utcDate(
    Number(iso.slice(0, 4)),
    Number(iso.slice(5, 7)),
    Number(iso.slice(8, 10)),
  );
  await assignBackup({ date, brandId, employeeId, processId });

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const rosterMonth = await prisma.rosterMonth.findUnique({
    where: { year_month: { year, month } },
  });

  if (rosterMonth?.status === "published") {
    const [brand, employee, process] = await Promise.all([
      prisma.brand.findUnique({ where: { id: brandId } }),
      prisma.employee.findUnique({ where: { id: employeeId } }),
      prisma.process.findUnique({ where: { id: processId } }),
    ]);
    await prisma.rosterChangeLog.create({
      data: {
        year,
        month,
        date,
        brandName: brand?.name ?? "Brand",
        summary: `Reassigned ${brand?.name ?? "brand"} on ${iso} to ${employee?.name ?? "staff"} (${process?.code ?? ""})`,
      },
    });
  }

  revalidatePath("/");
}