import { revalidatePath } from "next/cache";
import { CalendarMode } from "@prisma/client";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

async function createPod(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim();
  const leadName = String(formData.get("leadName") ?? "").trim() || "TBD";
  if (!name) throw new Error("Pod name is required.");

  await prisma.pod.create({ data: { name, leadName } });
  revalidatePath("/settings");
  revalidatePath("/staff");
  revalidatePath("/");
}

async function createBrand(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "")
    .trim()
    .toUpperCase();
  const calendarMode = (String(formData.get("calendarMode") ?? "ALL_365") ||
    "ALL_365") as CalendarMode;
  const podId = String(formData.get("podId") ?? "").trim() || null;

  if (!name || !code) throw new Error("Brand name and code are required.");

  await prisma.brand.create({
    data: {
      name,
      code,
      calendarMode,
      weekdayRequired: true,
      weekendRequired: calendarMode === "ALL_365",
      podId,
    },
  });

  revalidatePath("/settings");
  revalidatePath("/staff");
  revalidatePath("/");
}

async function createProcess(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim();
  const code = String(formData.get("code") ?? "")
    .trim()
    .toUpperCase();
  const weekdayMin = Number(formData.get("weekdayMin") ?? 2);
  const weekendMin = Number(formData.get("weekendMin") ?? 1);

  if (!name || !code) throw new Error("Process name and code are required.");

  await prisma.process.create({
    data: {
      name,
      code,
      weekdayMin: Number.isFinite(weekdayMin) ? Math.max(0, weekdayMin) : 2,
      weekendMin: Number.isFinite(weekendMin) ? Math.max(0, weekendMin) : 1,
    },
  });

  revalidatePath("/settings");
  revalidatePath("/");
}

export default async function SettingsPage() {
  const [pods, brands, processes] = await Promise.all([
    prisma.pod.findMany({ orderBy: { name: "asc" } }),
    prisma.brand.findMany({
      include: { pod: true },
      orderBy: { name: "asc" },
    }),
    prisma.process.findMany({ orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">Setup</h1>
        <p className="mt-1 text-sm text-stone-600">
          Add new pods, brands, and operational processes dynamically.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-stone-900">
            New Pod ({pods.length})
          </h2>
          <form action={createPod} className="mt-3 flex flex-col gap-3">
            <input
              type="text"
              name="name"
              placeholder="Pod name (e.g. Pod Epsilon)"
              required
              className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
            />
            <input
              type="text"
              name="leadName"
              placeholder="Pod lead name"
              className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
            />
            <button
              type="submit"
              className="rounded-md bg-teal-800 px-3 py-2 text-sm font-medium text-white hover:bg-teal-900"
            >
              Add pod
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-stone-900">
            New Brand ({brands.length})
          </h2>
          <form action={createBrand} className="mt-3 flex flex-col gap-3">
            <input
              type="text"
              name="name"
              placeholder="Brand name"
              required
              className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
            />
            <input
              type="text"
              name="code"
              placeholder="Code (e.g. BRD)"
              maxLength={6}
              required
              className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
            />
            <select
              name="calendarMode"
              defaultValue="EXCEPT_HOLIDAYS"
              className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
            >
              <option value="ALL_365">365-day (ALL_365)</option>
              <option value="EXCEPT_HOLIDAYS">Except holidays</option>
              <option value="SUNDAYS_AND_HOLIDAYS_OFF">
                Sundays & holidays off
              </option>
            </select>
            <select
              name="podId"
              defaultValue={pods[0]?.id ?? ""}
              className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
            >
              <option value="">Unassigned pod</option>
              {pods.map((pod) => (
                <option key={pod.id} value={pod.id}>
                  {pod.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md bg-teal-800 px-3 py-2 text-sm font-medium text-white hover:bg-teal-900"
            >
              Add brand
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-stone-900">
            New Process ({processes.length})
          </h2>
          <form action={createProcess} className="mt-3 flex flex-col gap-3">
            <input
              type="text"
              name="name"
              placeholder="Process name"
              required
              className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
            />
            <input
              type="text"
              name="code"
              placeholder="Code (e.g. QA)"
              maxLength={6}
              required
              className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                name="weekdayMin"
                defaultValue={2}
                min={0}
                className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
              />
              <input
                type="number"
                name="weekendMin"
                defaultValue={1}
                min={0}
                className="rounded-md border border-stone-300 px-3 py-2 text-sm text-stone-800"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-teal-800 px-3 py-2 text-sm font-medium text-white hover:bg-teal-900"
            >
              Add process
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}