export const sources = [
  "Clinic • In person", "Clinic • Virtual", "D-Spiked", "AI Longevity Pro",
  "Bright Digital Solutions", "Corporate Wellness", "Executive Wellness",
];
export const fields = [
  "Leads", "Due", "Held", "Cancelled", "No-shows", "Conversions",
  "Gross USD", "Refunds USD", "Costs USD",
];
export const monthsFor = (year=2027)=>Array.from({length:12},(_,i)=>year+"-"+String(i+1).padStart(2,"0"));
export const months = monthsFor();
const header = ["Month", "Source", ...fields].join(",");
export const emptyBook = () => Array.from({length: months.length * sources.length}, () => fields.map(() => ""));

export function validEntry(value: string, index: number) {
  return value === "" || (value.length<=18 && ((index < 6 ? /^\d+$/ : /^\d+(\.\d{0,2})?$/).test(value)
    && Number(value) <= 1e12));
}

export function toCSV(book: string[][], year=2027) {
  const months=monthsFor(year);
  return [header, ...book.map((row, i) =>
    [months[Math.floor(i / sources.length)], sources[i % sources.length], ...row.map(v => v.replace(/\.$/, ""))].join(",")
  )].join("\n");
}

export function fromCSV(text: string,year=2027) {
  const months=monthsFor(year);
  const lines = text.replace(/^\uFEFF/, "").replace(/[\r\n]+$/, "").split(/\r?\n/);
  const book = emptyBook();
  if (lines.shift() !== header || lines.length !== book.length) throw Error("Expected a full dashboard export");
  return lines.map((line, i) => {
    const [month, name, ...row] = line.split(",");
    if (month !== months[Math.floor(i / sources.length)] || name !== sources[i % sources.length]
      || row.length !== fields.length || !row.every(validEntry)) throw Error("Invalid row " + (i + 2));
    return row;
  });
}

export function totals(row: string[]) {
  const [, due, held, cancelled, missed, , gross, refunds, costs] =
    row.map((x, i) => x === "" ? null : i < 6 ? Number(x) : Math.round(Number(x) * 100));
  const net = gross === null || refunds === null ? null : gross - refunds;
  return {
    attendance: due && held !== null ? held / due : null,
    gap: due === null || held === null || cancelled === null || missed === null
      ? null : due - held - cancelled - missed,
    net,
    afterCosts: net === null || costs === null ? null : net - costs,
  };
}

export function rollup(rows: string[][]) {
  const values = rows.map(row => totals(row).net).filter(n => n !== null);
  return { count: values.length, net: values.length ? values.reduce((a, b) => a + b, 0) : null };
}
