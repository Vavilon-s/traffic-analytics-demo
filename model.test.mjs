import assert from "node:assert/strict";
import test from "node:test";
import {
  channels, createDemoDataset, reconcile, reportDateRanges, reportFor, reportCsv, summarize,
} from "./dist/model.mjs";

const fixture = createDemoDataset();

test("inclusive report windows span a month boundary without gaps", () => {
  assert.deepEqual(reportDateRanges(new Date("2026-11-02T09:00:00Z"), 5, 3), [
    { from: "2026-10-29", to: "2026-10-31" },
    { from: "2026-11-01", to: "2026-11-02" },
  ]);
});

test("report totals agree across days, channels and individual orders", () => {
  for (const days of [7, 14, 30]) {
    const all = reportFor(fixture, days, "");
    assert.equal(all.daily.length, days);
    assert.deepEqual(all.totals, summarize(all.daily));
    assert.deepEqual(all.totals, summarize(all.channels));
    assert.equal(all.totals.orders, all.orders.length);
    assert.ok(all.totals.visits >= all.totals.carts);
    assert.ok(all.totals.carts >= all.totals.orders);
    for (const channel of channels) {
      const selected = reportFor(fixture, days, channel.id);
      assert.deepEqual(selected.totals, summarize(all.channels.filter((row) => row.id === channel.id)));
      assert.ok(selected.orders.every((order) => order.channel === channel.id));
      assert.equal(selected.totals.orders, selected.orders.length);
    }
  }
});

test("conversion is weighted by visits and zero counts remain finite", () => {
  assert.equal(summarize([]).conversion, 0);
  assert.equal(summarize([{ visits: 90, carts: 10, orders: 3 }, { visits: 10, carts: 8, orders: 7 }]).conversion, 0.1);
});

test("reconciliation handles matches, amount discrepancies and absent ledger entries", () => {
  const orders = ["C", "B", "A"].map((id) => ({ id, cents: 1200, date: "2026-10-31" }));
  const result = reconcile(orders, [{ id: "C", cents: 1200 }, { id: "B", cents: 0 }]);
  assert.deepEqual(result.map((row) => [row.id, row.status, row.ledgerCents]), [
    ["C", "matched", 1200], ["B", "mismatch", 0], ["A", "missing", null],
  ]);
});

test("the snapshot illustrates source delays and the export honors selected filters", () => {
  const report = reportFor(fixture, 7, "referral");
  assert.deepEqual(report.sources.map((source) => source.status), ["fresh", "fresh", "stale"]);
  const lines = reportCsv(report).trim().split("\n");
  assert.equal(lines.length, 2);
  assert.match(lines[1], /^2026-10-25,2026-10-31,referral,/);
});
