const DAY = 86_400_000;
const SNAPSHOT = "2026-10-31T18:00:00Z";
const dateKey = (time) => new Date(time).toISOString().slice(0, 10);

export const channels = [
  { id: "search", label: "Organic search", weight: 1.24, intent: 0.105 },
  { id: "paid", label: "Paid campaigns", weight: 1.03, intent: 0.078 },
  { id: "direct", label: "Direct", weight: 0.72, intent: 0.126 },
  { id: "referral", label: "Partner referrals", weight: 0.43, intent: 0.151 },
];

const statuses = {
  matched: "Matched",
  missing: "Missing from ledger",
  mismatch: "Amount mismatch",
};

export function reportDateRanges(to, lookbackDays = 14, maxWindowDays = 7) {
  if (!(to instanceof Date) || !Number.isFinite(to.getTime())) throw new TypeError("Invalid end date.");
  if (!Number.isInteger(lookbackDays) || lookbackDays < 1 || !Number.isInteger(maxWindowDays) || maxWindowDays < 1) {
    throw new RangeError("Report windows must contain a positive number of days.");
  }
  const lastDay = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  const firstDay = lastDay - (lookbackDays - 1) * DAY;
  const ranges = [];
  for (let start = firstDay; start <= lastDay; start += maxWindowDays * DAY) {
    const end = Math.min(start + (maxWindowDays - 1) * DAY, lastDay);
    ranges.push({ from: dateKey(start), to: dateKey(end) });
  }
  return ranges;
}

export function createDemoDataset() {
  const reports = [];
  const purchases = [];
  const ledger = [];
  const periods = reportDateRanges(new Date(SNAPSHOT), 60);
  let orderNumber = 0;

  for (const period of periods) {
    for (let time = Date.parse(period.from); time <= Date.parse(period.to); time += DAY) {
      const day = Math.round((time - Date.parse(periods[0].from)) / DAY);
      const date = dateKey(time);
      channels.forEach((channel, index) => {
        const wave = Math.sin(day * 0.43 + index * 1.45) * 46 + Math.cos(day * 1.21 + index) * 18;
        const visits = Math.round((158 + day * 2.8 + wave - (day % 7 >= 5 ? 25 : 0)) * channel.weight);
        const carts = Math.round(visits * (channel.intent + Math.sin(day * 0.24) * 0.014));
        const orders = Math.round(carts * (0.37 + index * 0.06 + Math.cos(day * 0.31) * 0.055));
        reports.push({ date, channel: channel.id, visits, carts, orders });

        for (let n = 0; n < orders; n++) {
          orderNumber++;
          const id = "DEMO-" + String(1000 + orderNumber);
          const cents = 2400 + ((orderNumber * 1783) % 21600);
          purchases.push({ id, date, channel: channel.id, cents });
          if (orderNumber % 37 !== 0) {
            const adjustment = orderNumber % 29 === 0 ? 500 : 0;
            ledger.push({ id, cents: cents + adjustment });
          }
        }
      });
    }
  }

  return {
    snapshot: SNAPSHOT,
    reports,
    purchases,
    ledger,
    sources: [
      { name: "Traffic events", updatedAt: "2026-10-31T17:42:00Z", available: true },
      { name: "Order feed", updatedAt: "2026-10-31T17:25:00Z", available: true },
      { name: "Settlement ledger", updatedAt: "2026-10-29T12:00:00Z", available: true },
    ],
  };
}

export function summarize(rows) {
  const counts = { visits: 0, carts: 0, orders: 0 };
  for (const row of rows) {
    counts.visits += row.visits;
    counts.carts += row.carts;
    counts.orders += row.orders;
  }
  return { ...counts, conversion: counts.visits === 0 ? 0 : counts.orders / counts.visits };
}

export function reconcile(purchases, ledger) {
  const byId = new Map(ledger.map((entry) => [entry.id, entry.cents]));
  return purchases.map((order) => {
    const ledgerCents = byId.get(order.id) ?? null;
    const status = ledgerCents === null ? "missing" : ledgerCents === order.cents ? "matched" : "mismatch";
    return { ...order, ledgerCents, status, statusLabel: statuses[status] };
  }).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export function sourceStatus(source, snapshot) {
  if (!source.available || !Number.isFinite(Date.parse(source.updatedAt))) return "unavailable";
  return Date.parse(snapshot) - Date.parse(source.updatedAt) > 48 * 3_600_000 ? "stale" : "fresh";
}

export function reportFor(data, days, channel) {
  const buckets = reportDateRanges(new Date(data.snapshot), days, days);
  const previousLastDay = new Date(Date.parse(buckets[0].from) - DAY);
  const previous = reportDateRanges(previousLastDay, days, days)[0];
  const { from, to } = buckets[0];
  const inRange = (row, range) => row.date >= range.from && row.date <= range.to
    && (!channel || row.channel === channel);
  const current = data.reports.filter((row) => inRange(row, { from, to }));
  const daily = new Map();
  for (const row of current) {
    if (!daily.has(row.date)) daily.set(row.date, []);
    daily.get(row.date).push(row);
  }
  return {
    from,
    to,
    totals: summarize(current),
    previous: summarize(data.reports.filter((row) => inRange(row, previous))),
    daily: [...daily.entries()].map(([date, rows]) => ({ date, ...summarize(rows) })),
    channels: channels.filter((item) => !channel || item.id === channel)
      .map((item) => ({ ...item, ...summarize(current.filter((row) => row.channel === item.id)) })),
    orders: reconcile(data.purchases.filter((row) => inRange(row, { from, to })), data.ledger),
    sources: data.sources.map((source) => ({ ...source, status: sourceStatus(source, data.snapshot) })),
  };
}

export function reportCsv(report) {
  return [
    "period_start,period_end,channel,visits,cart_adds,orders,conversion_rate",
    ...report.channels.map((row) => [
      report.from, report.to, row.id, row.visits, row.carts, row.orders, row.conversion.toFixed(6),
    ].join(",")),
  ].join("\n") + "\n";
}
