"use client";

import { useMemo, useState } from "react";

export type EmployeeOption = {
  id: string;
  name: string;
  podName?: string | null;
  role?: string | null;
};

export function EmployeePicker({
  employees,
  name = "employeeId",
}: {
  employees: EmployeeOption[];
  name?: string;
}) {
  const [selectedId, setSelectedId] = useState(employees[0]?.id ?? "");
  const [query, setQuery] = useState(employees[0]?.name ?? "");
  const [open, setOpen] = useState(false);

  const selected = employees.find((e) => e.id === selectedId);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || (selected && q === selected.name.toLowerCase())) {
      return employees.slice(0, 10);
    }
    return employees
      .filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          (e.podName ?? "").toLowerCase().includes(q) ||
          (e.role ?? "").toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [employees, query, selected]);

  if (employees.length === 0) {
    return (
      <div>
        <input type="hidden" name={name} value="" />
        <input
          type="text"
          disabled
          value="No active employees"
          className="w-full rounded-md border border-stone-200 bg-stone-100 px-2.5 py-2 text-sm text-stone-500"
        />
      </div>
    );
  }

  return (
    <div className="relative">
      <input type="hidden" name={name} value={selectedId} required />
      <input
        type="text"
        value={query}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onBlur={() => {
          setTimeout(() => {
            setOpen(false);
            if (selected) setQuery(selected.name);
          }, 150);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            if (selected) setQuery(selected.name);
          }
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder={selected ? selected.name : "Search employee..."}
        className="w-full rounded-md border border-stone-300 bg-white px-2.5 py-2 text-sm text-stone-800"
      />
      {open ? (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-md border border-stone-200 bg-white p-1 shadow-lg">
          {filtered.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-stone-500">
              No matching employees.
            </p>
          ) : (
            filtered.map((emp) => {
              const active = emp.id === selectedId;
              return (
                <button
                  key={emp.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSelectedId(emp.id);
                    setQuery(emp.name);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-xs ${
                    active
                      ? "bg-teal-800 font-medium text-white"
                      : "text-stone-800 hover:bg-stone-100"
                  }`}
                >
                  <span>{emp.name}</span>
                  <span className={active ? "text-teal-100" : "text-stone-500"}>
                    {[emp.podName, emp.role].filter(Boolean).join(" · ")}
                  </span>
                </button>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}