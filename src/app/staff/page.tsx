import { EmployeeRole } from "@prisma/client";
import { prisma } from "@/lib/db";
import { formatShortDay, weekdayLabel } from "@/lib/dates";
import { createEmployee, updateEmployee } from "./action";

export const dynamic = "force-dynamic";

const WEEKDAY_OPTIONS = [0, 1, 2, 3, 4, 5, 6];

export default async function StaffPage() {
  const [employees, pods, brands, processes] = await Promise.all([
    prisma.employee.findMany({
      where: { active: true },
      orderBy: [{ role: "asc" }, { name: "asc" }],
      include: {
        pod: true,
        primaryBrand: true,
        primaryProcess: true,
        brandSkills: { include: { brand: true } },
        processSkills: { include: { process: true } },
        leaves: { orderBy: { startDate: "asc" } },
      },
    }),
    prisma.pod.findMany({ orderBy: { name: "asc" } }),
    prisma.brand.findMany({ orderBy: { name: "asc" } }),
    prisma.process.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">Staff & Pods</h1>
        <p className="mt-1 text-sm text-stone-600">
          {employees.filter((e) => e.role === "pod_lead").length} pod leads,{" "}
          {employees.filter((e) => e.role === "specialist").length} specialists,
          and {employees.filter((e) => e.role === "backup").length} backups.
        </p>
      </div>

      <details className="rounded-xl border border-stone-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-semibold text-stone-900">
          + Add Employee
        </summary>
        <form action={createEmployee} className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-stone-700">
              Name
              <input
                type="text"
                name="name"
                required
                placeholder="e.g. Riya Nair"
                className="mt-1 w-full rounded-md border border-stone-300 px-2.5 py-1.5 text-sm text-stone-900"
              />
            </label>
            <label className="text-xs font-medium text-stone-700">
              Role
              <select
                name="role"
                defaultValue={EmployeeRole.backup}
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
              >
                <option value="backup">Backup</option>
                <option value="specialist">Specialist</option>
                <option value="pod_lead">Pod Lead</option>
              </select>
            </label>
            <label className="text-xs font-medium text-stone-700">
              Pod
              <select
                name="podId"
                defaultValue=""
                className="mt-1 w-full rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-sm text-stone-900"
              >
                <option value="">Unassigned</option>
                {pods.map((pod) => (
                  <option key={pod.id} value={pod.id}>
                    {pod.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-xs font-medium text-stone-700">Weekly Offs</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((day) => (
                  <label
                    key={day}
                    className="inline-flex items-center gap-1 text-xs text-stone-700"
                  >
                    <input type="checkbox" name="offDays" value={day} />
                    {weekdayLabel(day)}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-stone-700">Brand Skills</p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {brands.map((brand) => (
                  <label
                    key={brand.id}
                    className="inline-flex items-center gap-1 text-xs text-stone-700"
                  >
                    <input type="checkbox" name="brandIds" value={brand.id} />
                    {brand.code}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-stone-700">
                Process Skills
              </p>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {processes.map((proc) => (
                  <label
                    key={proc.id}
                    className="inline-flex items-center gap-1 text-xs text-stone-700"
                  >
                    <input
                      type="checkbox"
                      name="processIds"
                      value={proc.id}
                    />
                    {proc.code}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="rounded-md bg-teal-800 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-900"
          >
            Save Employee
          </button>
        </form>
      </details>

      <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-stone-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Pod</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Brands</th>
              <th className="px-4 py-3 font-medium">Processes</th>
              <th className="px-4 py-3 font-medium">Off</th>
              <th className="px-4 py-3 font-medium">Leave</th>
              <th className="px-4 py-3 font-medium">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {employees.map((employee) => {
              const empBrandIds = new Set(
                employee.brandSkills.map((s) => s.brandId),
              );
              const empProcessIds = new Set(
                employee.processSkills.map((s) => s.processId),
              );
              const empOffDays = new Set(employee.offDays);

              return (
                <tr key={employee.id}>
                  <td className="px-4 py-3 font-medium text-stone-900">
                    {employee.name}
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {employee.pod?.name ?? "—"}
                  </td>
                  <td className="px-4 py-3 capitalize text-stone-700">
                    {employee.role.replace("_", " ")}
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {employee.brandSkills
                      .map((skill) => skill.brand.code)
                      .join(", ")}
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {employee.processSkills
                      .map((skill) => skill.process.code)
                      .join(", ")}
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
                  <td className="px-4 py-3">
                    <details>
                      <summary className="cursor-pointer rounded-md border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50">
                        Edit
                      </summary>
                      <form
                        action={updateEmployee}
                        className="mt-2 min-w-72 space-y-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3"
                      >
                        <input
                          type="hidden"
                          name="employeeId"
                          value={employee.id}
                        />
                        <label className="block text-xs font-medium text-stone-700">
                          Name
                          <input
                            type="text"
                            name="name"
                            defaultValue={employee.name}
                            required
                            className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block text-xs font-medium text-stone-700">
                            Role
                            <select
                              name="role"
                              defaultValue={employee.role}
                              className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
                            >
                              <option value="backup">Backup</option>
                              <option value="specialist">Specialist</option>
                              <option value="pod_lead">Pod Lead</option>
                            </select>
                          </label>
                          <label className="block text-xs font-medium text-stone-700">
                            Pod
                            <select
                              name="podId"
                              defaultValue={employee.podId ?? ""}
                              className="mt-1 w-full rounded border border-stone-300 bg-white px-2 py-1 text-xs text-stone-900"
                            >
                              <option value="">Unassigned</option>
                              {pods.map((pod) => (
                                <option key={pod.id} value={pod.id}>
                                  {pod.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-stone-700">
                            Weekly Offs
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {WEEKDAY_OPTIONS.map((day) => (
                              <label
                                key={day}
                                className="inline-flex items-center gap-1 text-xs text-stone-700"
                              >
                                <input
                                  type="checkbox"
                                  name="offDays"
                                  value={day}
                                  defaultChecked={empOffDays.has(day)}
                                />
                                {weekdayLabel(day)}
                              </label>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-stone-700">
                            Brands
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {brands.map((brand) => (
                              <label
                                key={brand.id}
                                className="inline-flex items-center gap-1 text-xs text-stone-700"
                              >
                                <input
                                  type="checkbox"
                                  name="brandIds"
                                  value={brand.id}
                                  defaultChecked={empBrandIds.has(brand.id)}
                                />
                                {brand.code}
                              </label>
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-stone-700">
                            Processes
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {processes.map((proc) => (
                              <label
                                key={proc.id}
                                className="inline-flex items-center gap-1 text-xs text-stone-700"
                              >
                                <input
                                  type="checkbox"
                                  name="processIds"
                                  value={proc.id}
                                  defaultChecked={empProcessIds.has(proc.id)}
                                />
                                {proc.code}
                              </label>
                            ))}
                          </div>
                        </div>
                        <button
                          type="submit"
                          className="rounded-md bg-teal-800 px-3 py-1 text-xs font-medium text-white hover:bg-teal-900"
                        >
                          Save Changes
                        </button>
                      </form>
                    </details>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}