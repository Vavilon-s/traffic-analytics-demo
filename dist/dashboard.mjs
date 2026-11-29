import { channels, createDemoDataset, reportFor, reportCsv } from "./model.mjs";

const data = createDemoDataset();
const number = new Intl.NumberFormat("en-US");
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const sourceDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC",
});
const pages = 8;
const metricNames = { visits: "Visits", carts: "Cart adds", orders: "Orders", conversion: "Conversion" };
const statusStyles = { matched: "", missing: "warn", mismatch: "error", fresh: "", stale: "warn", unavailable: "error" };

const byId = (id) => document.getElementById(id);
const filters = document.querySelector(".filters");
const channelSelect = byId("channel");
const trendSelect = byId("trend-metric");
const orderSelect = byId("order-status");
const canvas = byId("trend");
const chart = canvas.getContext("2d");
let report;
let orderPage = 0;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function tag(label, state) {
  return element("span", label, ("status " + statusStyles[state]).trim());
}

function formatDate(value) {
  return shortDate.format(new Date(value));
}

function formatMetric(key, value) {
  return key === "conversion" ? percent.format(value) : number.format(value);
}

function tableRow(values) {
  const row = document.createElement("tr");
  for (const value of values) {
    const cell = document.createElement("td");
    if (value instanceof Node) cell.append(value);
    else cell.textContent = value;
    row.append(cell);
  }
  return row;
}

function renderMetrics() {
  const items = Object.entries(metricNames).map(([key, label]) => {
    const current = report.totals[key];
    const previous = report.previous[key];
    const difference = key === "conversion" ? (current - previous) * 100 : previous ? (current - previous) / previous * 100 : 0;
    const signed = (difference > 0 ? "+" : "") + difference.toFixed(1);
    const change = element("p", undefined, "metric-change");
    change.append(element("strong", signed + (key === "conversion" ? " pp" : "%"), difference < 0 ? "negative" : ""));
    change.append(" vs. previous period");

    const card = element("article", undefined, "metric");
    card.append(element("p", label, "metric-name"), element("p", formatMetric(key, current), "metric-value"), change);
    return card;
  });
  byId("metrics").replaceChildren(...items);
}

function renderFunnel() {
  const { visits, carts, orders } = report.totals;
  const items = [["Visits", visits], ["Cart adds", carts], ["Orders", orders]].map(([label, value]) => {
    const share = visits ? value / visits : 0;
    const item = element("div");
    const header = element("div", undefined, "funnel-label");
    header.append(element("span", label), element("small", number.format(value) + " · " + percent.format(share)));
    const track = element("div", undefined, "bar-track");
    track.setAttribute("aria-hidden", "true");
    const bar = element("div", undefined, "bar-fill");
    bar.style.width = Math.max(0, Math.min(share * 100, 100)) + "%";
    track.append(bar);
    item.append(header, track);
    return item;
  });
  byId("funnel").replaceChildren(...items);
}

function drawTrend() {
  if (!report || !chart) return;
  const key = trendSelect.value;
  const bounds = canvas.getBoundingClientRect();
  const width = Math.round(bounds.width);
  const height = Math.round(bounds.height);
  if (width < 80 || height < 80) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  chart.setTransform(dpr, 0, 0, dpr, 0, 0);
  const left = 46;
  const top = 13;
  const bottom = height - 30;
  const right = width - 10;
  const values = report.daily.map((row) => row[key]);
  const peak = Math.max(1, ...values);
  const unit = 10 ** Math.floor(Math.log10(peak));
  const step = Math.max(1, Math.ceil(peak / 4 / (unit / 2)) * (unit / 2));
  const ceiling = step * 4;
  const x = (index) => left + index * (right - left) / Math.max(1, values.length - 1);
  const y = (value) => bottom - value * (bottom - top) / ceiling;

  chart.font = '12px "Segoe UI", sans-serif';
  chart.textBaseline = "middle";
  chart.textAlign = "right";
  for (let tick = 0; tick <= 4; tick++) {
    const py = y(tick * step);
    chart.strokeStyle = "#e0e8e2";
    chart.beginPath();
    chart.moveTo(left, py);
    chart.lineTo(right, py);
    chart.stroke();
    chart.fillStyle = "#50635a";
    chart.fillText(number.format(Math.round(tick * step)), left - 8, py);
  }
  if (!values.length) return;

  chart.beginPath();
  chart.moveTo(left, bottom);
  values.forEach((value, index) => chart.lineTo(x(index), y(value)));
  chart.lineTo(right, bottom);
  chart.closePath();
  const tint = chart.createLinearGradient(0, top, 0, bottom);
  tint.addColorStop(0, "#2b8a6550");
  tint.addColorStop(1, "#2b8a6506");
  chart.fillStyle = tint;
  chart.fill();

  chart.beginPath();
  chart.moveTo(x(0), y(values[0]));
  values.slice(1).forEach((value, offset) => chart.lineTo(x(offset + 1), y(value)));
  chart.strokeStyle = "#1e7455";
  chart.lineWidth = 2.3;
  chart.lineJoin = "round";
  chart.stroke();

  if (values.length <= 14) {
    chart.fillStyle = "#1e7455";
    values.forEach((value, index) => {
      chart.beginPath();
      chart.arc(x(index), y(value), 2.55, 0, 2 * Math.PI);
      chart.fill();
    });
  }

  const ticks = width < 340 ? 3 : 5;
  chart.fillStyle = "#50635a";
  for (let i = 0; i < ticks; i++) {
    const index = Math.round(i * (values.length - 1) / (ticks - 1));
    chart.textAlign = i === 0 ? "left" : i === ticks - 1 ? "right" : "center";
    chart.fillText(formatDate(report.daily[index].date), x(index), bottom + 16);
  }
  const summary = metricNames[key] + " from " + formatDate(report.from) + " to " + formatDate(report.to)
    + ". Daily minimum " + number.format(Math.min(...values)) + ", maximum " + number.format(Math.max(...values)) + ".";
  canvas.setAttribute("aria-label", summary);
  byId("chart-summary").textContent = summary;
}

function renderChannels() {
  byId("channel-table").replaceChildren(...report.channels.map((item) => tableRow([
    item.label, number.format(item.visits), number.format(item.carts),
    number.format(item.orders), percent.format(item.conversion),
  ])));
}

function renderOrders() {
  const selected = orderSelect.value;
  const orders = selected ? report.orders.filter((row) => row.status === selected) : report.orders;
  const totalPages = Math.max(1, Math.ceil(orders.length / pages));
  orderPage = Math.min(orderPage, totalPages - 1);
  const rows = orders.slice(orderPage * pages, (orderPage + 1) * pages).map((row) => {
    const channel = channels.find((item) => item.id === row.channel);
    const tr = tableRow([
      row.id, channel.label, formatDate(row.date), money.format(row.cents / 100),
      row.ledgerCents === null ? "—" : money.format(row.ledgerCents / 100), tag(row.statusLabel, row.status),
    ]);
    tr.children[1].className = "text";
    return tr;
  });
  if (!rows.length) {
    const empty = tableRow(["No orders match this status."]);
    empty.firstChild.colSpan = 6;
    rows.push(empty);
  }
  byId("orders-table").replaceChildren(...rows);
  byId("previous-page").disabled = orderPage === 0;
  byId("next-page").disabled = orderPage >= totalPages - 1;
  byId("page-number").textContent = "Page " + (orderPage + 1) + " of " + totalPages;

  const matched = report.orders.filter((row) => row.status === "matched").length;
  byId("order-summary").textContent = number.format(matched) + " of " + number.format(report.orders.length)
    + " orders match the ledger in the selected period.";
}

function renderSources() {
  byId("source-list").replaceChildren(...report.sources.map((source) => {
    const item = element("article", undefined, "source");
    const heading = element("p");
    heading.append(element("span", source.name), tag(source.status === "fresh" ? "Fresh" : source.status === "stale" ? "Delayed" : "Unavailable", source.status));
    const timestamp = element("time", sourceDate.format(new Date(source.updatedAt)) + " UTC");
    timestamp.dateTime = source.updatedAt;
    item.append(heading, timestamp);
    return item;
  }));
}

function renderReport() {
  const values = new FormData(filters);
  report = reportFor(data, Number(values.get("period")), String(values.get("channel") ?? ""));
  orderPage = 0;
  byId("period-summary").textContent = formatDate(report.from) + " – " + formatDate(report.to)
    + ", " + report.to.slice(0, 4) + " · Compared with the preceding period";
  renderMetrics();
  renderFunnel();
  renderChannels();
  renderOrders();
  renderSources();
  drawTrend();
}

for (const channel of channels) {
  const option = element("option", channel.label);
  option.value = channel.id;
  channelSelect.append(option);
}

filters.addEventListener("change", renderReport);
filters.addEventListener("submit", (event) => event.preventDefault());
trendSelect.addEventListener("change", drawTrend);
orderSelect.addEventListener("change", () => { orderPage = 0; renderOrders(); });
byId("previous-page").addEventListener("click", () => { orderPage--; renderOrders(); });
byId("next-page").addEventListener("click", () => { orderPage++; renderOrders(); });
byId("export-report").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([reportCsv(report)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "traffic-report-" + report.from + "-" + report.to + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
new ResizeObserver(drawTrend).observe(canvas);

const navigation = [...document.querySelectorAll(".navigation a")];
function markCurrent() {
  const current = window.location.hash || "#overview";
  for (const link of navigation) {
    if (link.getAttribute("href") === current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", markCurrent);
markCurrent();
renderReport();
