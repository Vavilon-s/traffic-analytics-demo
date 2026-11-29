import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { channels, createDemoDataset, reportFor, reportCsv } from "./dist/model.mjs";

const data = createDemoDataset();
const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/dashboard.mjs", ["dashboard.mjs", "text/javascript; charset=utf-8"]],
  ["/model.mjs", ["model.mjs", "text/javascript; charset=utf-8"]],
]);

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  const send = (status, type, body) => {
    response.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
    response.end(request.method === "HEAD" ? undefined : body);
  };

  if (!["GET", "HEAD"].includes(request.method)) {
    response.setHeader("Allow", "GET, HEAD");
    return send(405, "text/plain", "Method not allowed");
  }
  if (url.pathname === "/api/report" || url.pathname === "/api/report.csv") {
    const days = Number(url.searchParams.get("days") ?? 14);
    const channel = url.searchParams.get("channel") ?? "";
    if (![7, 14, 30].includes(days) || (channel && !channels.some((item) => item.id === channel))) {
      return send(400, "application/json", JSON.stringify({ error: "Choose 7, 14, or 30 days and a supported channel." }));
    }
    const report = reportFor(data, days, channel);
    return url.pathname.endsWith(".csv")
      ? send(200, "text/csv; charset=utf-8", reportCsv(report))
      : send(200, "application/json; charset=utf-8", JSON.stringify(report));
  }
  const asset = files.get(url.pathname);
  if (!asset) return send(404, "text/plain", "Not found");
  try {
    const body = await readFile(new URL("./dist/" + asset[0], import.meta.url));
    return send(200, asset[1], body);
  } catch {
    return send(500, "text/plain", "Could not load the demo");
  }
});

const port = Number(process.env.PORT ?? 4173);
server.listen(port, "127.0.0.1", () => {
  console.log("Traffic Analytics demo: http://127.0.0.1:" + server.address().port);
});
