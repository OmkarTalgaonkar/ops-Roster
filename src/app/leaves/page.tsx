import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { utcDate } from "@/lib/dates";
import { generateRoster } from "@/lib/roster";
import { EmployeePicker } from "@/components/employee-picker";

export const dynamic = "force-dynamic";

function parseDay(input: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!match) return null;
  return utcDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

async function regenerateAffectedMonths(
  startDate: Date,
  endDate: Date,
  skipPublished = false,
) {
  let year = startDate.getUTCFullYear();
  let month = startDate.getUTCMonth() + 1;
  const endYear = endDate.getUTCFullYear();
  const endMonth = endDate.getUTCMonth() + 1;

  while (year < endYear || (year === endYear && month <= endMonth)) {
    const existing = await prisma.rosterMonth.findUnique({
      where: { year_month: { year, month } },
    });
    if (existing && (!skipPublished || existing.status !== "published")) {
      await generateRoster(year, month);
    }
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}

async function createLeave(formData: FormData) {
  "use server";
  const employeeId = String(formData.get("employeeId") ?? "").trim();
  const startRaw = String(formData.get("startDate") ?? "");
  const endRaw = String(formData.get("endDate") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || "Leave";
  const appliedAfterRoster = formData.get("appliedAfterRoster") === "on";

  if (!employeeId) {
    redirect("/leaves?error=Choose+an+employee.");
  }

  const startDate = parseDay(startRaw);
  const endDate = parseDay(endRaw);
  if (!startDate || !endDate) {
    redirect("/leaves?error=Enter+valid+start+and+end+dates.");
  }
  if (endDate < startDate) {
    redirect("/leaves?error=End+date+must+be+on+or+after+start+date.");
  }

  await prisma.leave.create({
    data: {
      employeeId,
      startDate,
      endDate,
      reason,
      appliedAfterRoster,
    },
  });

  if (!appliedAfterRoster) {
    await regenerateAffectedMonths(startDate, endDate);
  }

  revalidatePath("/leaves");
  revalidatePath("/");
  redirect("/leaves?saved=1");
}

async function deleteLeave(formData: FormData) {
  "use server";
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const leave = await prisma.leave.delete({ where: { id } });
  await regenerateAffectedMonths(
    leave.startDate,
    leave.endDate,
    leave.appliedAfterRoster,
  );
  revalidatePath("/leaves");
  revalidatePath("/");
}

function fmt(date: Date) {
  return date.toISOString().slice(0, 10);
}

export default async function LeavesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const [employees, leaves] = await Promise.all([
    prisma.employee.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, pod: { select: { name: true } } },
    }),
    prisma.leave.findMany({
      orderBy: { startDate: "asc" },
      include: { employee: { select: { name: true } } },
    }),
  ]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">Leaves</h1>
        <p className="mt-1 text-sm text-stone-600">
          Pre-roster leaves automatically regenerate generated months; post-roster leaves flag conflicts for manual backup assignment.
        </p>
      </div>

      {params.error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {params.error}
        </p>
      ) : null}

      {params.saved ? (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Leave saved.
        </p>
      ) : null}

      <section className="rounded-xl border border-stone-200 bg-white p-4">
        <h2 className="text-sm font-semibold text-stone-900">Add leave</h2>
        <form
          action={createLeave}
          className="mt-3 grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <EmployeePicker
            employees={employees.map((emp) => ({
              id: emp.id,
              name: emp.name,
              podName: emp.pod?.name ?? null,
            }))}
          />
          <input
            type="date"
            name="startDate"
            defaultValue="2026-12-10"
            required
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800"
          />
          <input
            type="date"
            name="endDate"
            defaultValue="2026-12-12"
            required
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800"
          />
          <input
            type="text"
            name="reason"
            placeholder="Reason (e.g. PTO, Sick)"
            className="rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800"
          />
          <button
            type="submit"
            disabled={employees.length === 0}
            className="rounded-md bg-teal-800 px-3 py-2 text-sm font-medium text-white hover:bg-teal-900 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Save leave
          </button>
          <label className="flex items-center gap-2 text-xs text-stone-700 sm:col-span-2 lg:col-span-5">
            <input
              type="checkbox"
              name="appliedAfterRoster"
              className="rounded border-stone-300"
            />
            Applied after roster generation (keep existing assignments and flag as conflict)
          </label>
        </form>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white">
        <div className="border-b border-stone-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-stone-900">
            Scheduled leaves ({leaves.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 font-medium">Dates</th>
                <th className="px-4 py-2 font-medium">Reason</th>
                <th className="px-4 py-2 font-medium">Timing</th>
                <th className="px-4 py-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {leaves.map((leave) => (
                <tr key={leave.id}>
                  <td className="px-4 py-3 font-medium text-stone-900">
                    {leave.employee.name}
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {fmt(leave.startDate)} → {fmt(leave.endDate)}
                  </td>
                  <td className="px-4 py-3 text-stone-700">{leave.reason}</td>
                  <td className="px-4 py-3">
                    {leave.appliedAfterRoster ? (
                      <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">
                        Post-roster
                      </span>
                    ) : (
                      <span className="rounded-full bg-stone-100 px-2 py-1 text-xs font-medium text-stone-700">
                        Pre-roster
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <form action={deleteLeave}>
                      <input type="hidden" name="id" value={leave.id} />
                      <button
                        type="submit"
                        className="text-xs font-medium text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}