const iso = (d) => d.toISOString().slice(0, 10);
export function validDate(value) {
  return (
    typeof value === "string" &&
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    iso(new Date(value)) === value
  );
}
export function daysInView(value) {
  const date = new Date(value);
  const y = date.getUTCFullYear(),
    m = date.getUTCMonth();
  const first = Date.UTC(y, m, 1);
  const offset = new Date(first).getUTCDay();
  const count =
    Math.ceil((offset + new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) / 7) * 7;
  return Array.from(
    { length: count },
    (_, i) =>
      new Date(first + (i - offset) * 86400000).toISOString().split("T")[0],
  );
}
export function monthStep(value, delta) {
  const d = new Date(value);
  const y = d.getUTCFullYear(),
    m = d.getUTCMonth() + delta;
  return iso(
    new Date(
      Date.UTC(
        y,
        m,
        Math.min(d.getUTCDate(), new Date(Date.UTC(y, m + 1, 0)).getUTCDate()),
      ),
    ),
  );
}
