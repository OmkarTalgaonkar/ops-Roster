"use server";

import { revalidatePath } from "next/cache";
import { EmployeeRole } from "@prisma/client";
import { prisma } from "@/lib/db";

function parseStringList(formData: FormData, key: string): string[] {
  return formData
    .getAll(key)
    .map((v) => String(v).trim())
    .filter(Boolean);
}

function parseOffDays(formData: FormData): number[] {
  const days = formData
    .getAll("offDays")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return Array.from(new Set(days)).sort((a, b) => a - b);
}

export async function createEmployee(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const rawRole = String(formData.get("role") ?? "backup");
  const role: EmployeeRole = Object.values(EmployeeRole).includes(
    rawRole as EmployeeRole,
  )
    ? (rawRole as EmployeeRole)
    : EmployeeRole.backup;

  const podIdRaw = String(formData.get("podId") ?? "").trim();
  const podId = podIdRaw || null;
  const offDays = parseOffDays(formData);
  const preferredOffDayRaw = Number(formData.get("preferredOffDay"));
  const preferredOffDay =
    Number.isInteger(preferredOffDayRaw) &&
    preferredOffDayRaw >= 0 &&
    preferredOffDayRaw <= 6
      ? preferredOffDayRaw
      : (offDays[0] ?? 0);

  const brandIds = parseStringList(formData, "brandIds");
  const processIds = parseStringList(formData, "processIds");

  await prisma.employee.create({
    data: {
      name,
      role,
      podId,
      primaryBrandId: brandIds[0] ?? null,
      primaryProcessId: processIds[0] ?? null,
      offDays,
      preferredOffDay,
      active: true,
      brandSkills: {
        create: brandIds.map((brandId) => ({ brandId })),
      },
      processSkills: {
        create: processIds.map((processId) => ({ processId })),
      },
    },
  });

  revalidatePath("/staff");
  revalidatePath("/");
}

export async function updateEmployee(formData: FormData) {
  const employeeId = String(formData.get("employeeId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!employeeId || !name) return;

  const rawRole = String(formData.get("role") ?? "specialist");
  const role: EmployeeRole = Object.values(EmployeeRole).includes(
    rawRole as EmployeeRole,
  )
    ? (rawRole as EmployeeRole)
    : EmployeeRole.specialist;

  const podIdRaw = String(formData.get("podId") ?? "").trim();
  const podId = podIdRaw || null;
  const offDays = parseOffDays(formData);
  const preferredOffDayRaw = Number(formData.get("preferredOffDay"));
  const preferredOffDay =
    Number.isInteger(preferredOffDayRaw) &&
    preferredOffDayRaw >= 0 &&
    preferredOffDayRaw <= 6
      ? preferredOffDayRaw
      : (offDays[0] ?? 0);

  const brandIds = parseStringList(formData, "brandIds");
  const processIds = parseStringList(formData, "processIds");

  await prisma.$transaction(async (tx) => {
    await tx.employee.update({
      where: { id: employeeId },
      data: {
        name,
        role,
        podId,
        primaryBrandId: brandIds[0] ?? null,
        primaryProcessId: processIds[0] ?? null,
        offDays,
        preferredOffDay,
      },
    });

    await tx.employeeBrand.deleteMany({ where: { employeeId } });
    if (brandIds.length > 0) {
      await tx.employeeBrand.createMany({
        data: brandIds.map((brandId) => ({ employeeId, brandId })),
      });
    }

    await tx.employeeProcess.deleteMany({ where: { employeeId } });
    if (processIds.length > 0) {
      await tx.employeeProcess.createMany({
        data: processIds.map((processId) => ({ employeeId, processId })),
      });
    }
  });

  revalidatePath("/staff");
  revalidatePath("/");
}