/** All UI and export timestamps are rendered in Indian Standard Time (Asia/Kolkata).
 * Database values stay in UTC; never convert before storing.
 */
export function formatIST(
  date: Date | string | null | undefined,
  options?: Intl.DateTimeFormatOptions
): string {
  if (!date) return "—";
  const value = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(value.getTime())) return "—";
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "numeric",
    ...options,
  }).format(value);
  return `${formatted} IST`;
}
