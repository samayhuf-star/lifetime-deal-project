/** Shows the result of the last admin action (?ok=... or ?error=... in the address). */
export default function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return (
    <p className={`mb-4 rounded p-3 text-sm ${error ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}>
      {error ?? ok}
    </p>
  );
}

/** Shared Tailwind classes for admin forms. */
export const ui = {
  input: "w-full rounded border border-gray-300 px-3 py-2 text-sm",
  primary: "rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700",
  secondary: "rounded border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50",
  danger: "rounded bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700",
  box: "rounded border border-gray-200 p-4",
};
