import { prisma } from "@/lib/db";
import { formatShortDay, weekdayLabel } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function StaffPage() {
  const employees = await prisma.employee.findMany({
    orderBy: [{ role: "asc" }, { name: "asc" }],
    include: {
      pod: true,
      primaryBrand: true,
      primaryProcess: true,
      brandSkills: { include: { brand: true } },
      processSkills: { include: { process: true } },
      leaves: { orderBy: { startDate: "asc" } },
    },
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <h1 className="text-2xl font-semibold text-stone-900">Staff & Pods</h1>
      <p className="mt-1 text-sm text-stone-600">
        {employees.filter((e) => e.role === "pod_lead").length} pod leads,{" "}
        {employees.filter((e) => e.role === "specialist").length} specialists, and{" "}
        {employees.filter((e) => e.role === "backup").length} backups.
      </p>
      <div className="mt-4 overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Pod</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Brands</th>
              <th className="px-4 py-3 font-medium">Processes</th>
              <th className="px-4 py-3 font-medium">Off</th>
              <th className="px-4 py-3 font-medium">Leave</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {employees.map((employee) => (
              <tr key={employee.id}>
                <td className="px-4 py-3 font-medium text-stone-900">{employee.name}</td>
                <td className="px-4 py-3 text-stone-700">{employee.pod?.name ?? "—"}</td>
                <td className="px-4 py-3 capitalize text-stone-700">
                  {employee.role.replace("_", " ")}
                </td>
                <td className="px-4 py-3 text-stone-700">
                  {employee.brandSkills.map((skill) => skill.brand.code).join(", ")}
                </td>
                <td className="px-4 py-3 text-stone-700">
                  {employee.processSkills.map((skill) => skill.process.code).join(", ")}
                </td>
                <td className="px-4 py-3 text-stone-700">
                  {[...employee.offDays]
                    .sort((a, b) => a - b)
                    .map((day) => weekdayLabel(day))
                    .join(", ")}
                </td>
                <td className="px-4 py-3 text-stone-700">
                  {employee.leaves.length === 0
                    ? "—"
                    : employee.leaves
                        .map(
                          (leave) =>
                            `${formatShortDay(leave.startDate)}–${formatShortDay(leave.endDate)} ${leave.reason}`,
                        )
                        .join("; ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}