import { Brand, CalendarMode, PrismaClient, Process } from "@prisma/client";
import { utcDate } from "../src/lib/dates";
import { generateRoster } from "../src/lib/roster";

const prisma = new PrismaClient();

const pods = [
  { name: "Pod Alpha", leadName: "Asha Menon" },
  { name: "Pod Beta", leadName: "Rohan Iyer" },
  { name: "Pod Gamma", leadName: "Meera Kapoor" },
  { name: "Pod Delta", leadName: "Vikram Shah" },
];

const processes = [
  { name: "Customer Support", code: "CS", weekdayMin: 6, weekendMin: 3 },
  { name: "Abandoned Cart Conversions", code: "ACC", weekdayMin: 5, weekendMin: 2 },
  { name: "Non-Delivery Report", code: "NDR", weekdayMin: 5, weekendMin: 2 },
  { name: "Retention", code: "RET", weekdayMin: 4, weekendMin: 2 },
];

const brands: {
  name: string;
  code: string;
  calendarMode: CalendarMode;
  podIndex: number;
  multi?: boolean;
}[] = [
  { name: "Northline", code: "NTH", calendarMode: "ALL_365", podIndex: 0 },
  { name: "Harbor & Co", code: "HBR", calendarMode: "ALL_365", podIndex: 0 },
  { name: "Kinfield", code: "KNF", calendarMode: "EXCEPT_HOLIDAYS", podIndex: 0 },
  { name: "Lumen Skin", code: "LMN", calendarMode: "SUNDAYS_AND_HOLIDAYS_OFF", podIndex: 0 },
  { name: "Oak & Ember", code: "OAK", calendarMode: "ALL_365", podIndex: 1 },
  { name: "Pebble Home", code: "PBL", calendarMode: "EXCEPT_HOLIDAYS", podIndex: 1 },
  { name: "Quill Coffee", code: "QLL", calendarMode: "SUNDAYS_AND_HOLIDAYS_OFF", podIndex: 1 },
  { name: "Rivermark", code: "RVM", calendarMode: "ALL_365", podIndex: 1 },
  { name: "Sable Studio", code: "SBL", calendarMode: "EXCEPT_HOLIDAYS", podIndex: 2 },
  { name: "Umbra Wear", code: "UMB", calendarMode: "SUNDAYS_AND_HOLIDAYS_OFF", podIndex: 2 },
  { name: "Veldt Goods", code: "VLD", calendarMode: "ALL_365", podIndex: 2 },
  { name: "Willow Thread", code: "WLW", calendarMode: "EXCEPT_HOLIDAYS", podIndex: 2 },
  { name: "Yellowbird", code: "YLB", calendarMode: "SUNDAYS_AND_HOLIDAYS_OFF", podIndex: 3 },
  { name: "Aster Pantry", code: "AST", calendarMode: "ALL_365", podIndex: 3 },
  { name: "Bramble Kids", code: "BRB", calendarMode: "EXCEPT_HOLIDAYS", podIndex: 3 },
  { name: "Copperline", code: "CPR", calendarMode: "SUNDAYS_AND_HOLIDAYS_OFF", podIndex: 3 },
  { name: "Tideform", code: "TDF", calendarMode: "ALL_365", podIndex: 0, multi: true },
  { name: "Drift Supply", code: "DRF", calendarMode: "EXCEPT_HOLIDAYS", podIndex: 1, multi: true },
  { name: "Elm & Rye", code: "ELM", calendarMode: "ALL_365", podIndex: 2, multi: true },
  { name: "Fable Pets", code: "FBL", calendarMode: "SUNDAYS_AND_HOLIDAYS_OFF", podIndex: 3, multi: true },
];

const names = [
  "Asha Menon",
  "Rohan Iyer",
  "Meera Kapoor",
  "Vikram Shah",
  "Ananya Rao",
  "Kabir Das",
  "Leela Nair",
  "Arjun Bose",
  "Sara Qureshi",
  "Nikhil Jain",
  "Priya Sethi",
  "Dev Patel",
  "Ishita Ghosh",
  "Omar Farooq",
  "Tara Krishnan",
  "Rahul Menon",
  "Sana Iqbal",
  "Harsh Vardhan",
  "Diya Chawla",
  "Kunal Reddy",
  "Fatima Noor",
  "Aditya Rao",
  "Neha Bansal",
  "Imran Sheikh",
  "Kavya Natarajan",
  "Rohit Malhotra",
  "Anjali Deshmukh",
  "Sameer Khan",
  "Pooja Iyer",
  "Vivek Nambiar",
  "Zara Hussain",
  "Manav Joshi",
];

const holidays = [
  { date: utcDate(2026, 12, 25), name: "Christmas Day" },
  { date: utcDate(2026, 12, 31), name: "Year-End Holiday" },
];

async function main() {
  if (process.argv.includes("--if-empty")) {
    const existing = await prisma.employee.count();
    if (existing > 0) return;
  }

  await prisma.assignment.deleteMany();
  await prisma.leave.deleteMany();
  await prisma.holiday.deleteMany();
  await prisma.rosterMonth.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.brand.deleteMany();
  await prisma.process.deleteMany();
  await prisma.pod.deleteMany();

  const createdPods = [];
  for (const pod of pods) {
    createdPods.push(await prisma.pod.create({ data: pod }));
  }

  for (const holiday of holidays) {
    await prisma.holiday.create({ data: holiday });
  }

  const createdProcesses: Process[] = [];
  for (const proc of processes) {
    createdProcesses.push(await prisma.process.create({ data: proc }));
  }

  const createdBrands: Brand[] = [];
  for (const b of brands) {
    const weekendRequired = b.calendarMode === "ALL_365";
    createdBrands.push(
      await prisma.brand.create({
        data: {
          name: b.name,
          code: b.code,
          calendarMode: b.calendarMode,
          weekdayRequired: true,
          weekendRequired,
          podId: createdPods[b.podIndex].id,
        },
      }),
    );
  }

  const multiBrands = createdBrands.slice(16, 20);

  for (let index = 0; index < names.length; index += 1) {
    const pod = createdPods[index % createdPods.length];
    const isLead = index < 4;

    let brandIndexes: number[] = [];
    let processIndexes: number[] = [];

    if (index < 16) {
      brandIndexes = [index];
      processIndexes = [index % createdProcesses.length];
    } else if (index < 28) {
      const mIndex = index - 16;
      const brandPos = 16 + Math.floor(mIndex / 3);
      const slotInBrand = mIndex % 3;
      brandIndexes = [brandPos];
      if (brandPos === 16 && slotInBrand < 2) {
        processIndexes = [0];
      } else {
        processIndexes = [
          slotInBrand % createdProcesses.length,
          (slotInBrand + 1) % createdProcesses.length,
        ];
      }
    } else {
      const floatIdx = index - 28;
      brandIndexes = [
        floatIdx,
        floatIdx + 4,
        16 + (floatIdx % multiBrands.length),
      ];
      processIndexes = [0, 1, 2, 3];
    }

    const preferredOffDay = (index % 6) + 1;
    const offDays = [preferredOffDay];

    await prisma.employee.create({
      data: {
        name: names[index],
        role: isLead ? "pod_lead" : index >= 28 ? "backup" : "specialist",
        podId: pod.id,
        preferredOffDay,
        offDays,
        primaryBrandId: createdBrands[brandIndexes[0]].id,
        primaryProcessId: createdProcesses[processIndexes[0]].id,
        brandSkills: {
          create: brandIndexes.map((bIdx) => ({
            brandId: createdBrands[bIdx].id,
          })),
        },
        processSkills: {
          create: processIndexes.map((pIdx) => ({
            processId: createdProcesses[pIdx].id,
          })),
        },
      },
    });
  }

  const tideform = createdBrands.find((b) => b.code === "TDF");
  if (!tideform) throw new Error("Missing Tideform brand");
  const tideformStaff = await prisma.employee.findMany({
    where: { brandSkills: { some: { brandId: tideform.id } } },
  });
  for (const emp of tideformStaff) {
    await prisma.leave.create({
      data: {
        employeeId: emp.id,
        startDate: utcDate(2026, 12, 8),
        endDate: utcDate(2026, 12, 12),
        reason: "Annual leave",
      },
    });
  }

  const ananya = await prisma.employee.findFirst({ where: { name: "Ananya Rao" } });
  if (ananya) {
    await prisma.leave.create({
      data: {
        employeeId: ananya.id,
        startDate: utcDate(2026, 12, 22),
        endDate: utcDate(2026, 12, 24),
        reason: "Year-end leave",
      },
    });
  }

  await generateRoster(2026, 12);

  const asha = await prisma.employee.findFirst({ where: { name: "Asha Menon" } });
  if (asha) {
    await prisma.leave.create({
      data: {
        employeeId: asha.id,
        startDate: utcDate(2026, 12, 16),
        endDate: utcDate(2026, 12, 18),
        reason: "Medical appointment",
        appliedAfterRoster: true,
      },
    });
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });