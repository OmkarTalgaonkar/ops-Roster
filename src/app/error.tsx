"use client";

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto my-12 max-w-lg rounded-xl border border-red-200 bg-white p-6">
      <h2 className="text-base font-semibold text-red-900">
        Action could not be completed
      </h2>
      <p className="mt-2 text-sm text-stone-700">
        {error.message || "An unexpected scheduling error occurred."}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="mt-4 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
      >
        Try again
      </button>
    </div>
  );
}