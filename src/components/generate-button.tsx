"use client";

import { generateMonth } from "@/app/actions";

export function GenerateButton({ month }: { month: string }) {
  return (
    <form
      action={generateMonth}
      onSubmit={(event) => {
        const ok = window.confirm(
          "Regenerate this month? Manual reassignments for these dates will be replaced.",
        );
        if (!ok) event.preventDefault();
      }}
    >
      <input type="hidden" name="month" value={month} />
      <button
        type="submit"
        className="rounded-md bg-teal-800 px-3 py-2 text-sm font-medium text-white hover:bg-teal-900"
      >
        Regenerate month
      </button>
    </form>
  );
}
