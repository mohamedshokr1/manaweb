import { createServer } from "node:http";
import { readFileSync } from "node:fs";

globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const { default: worker } = await import("../src/worker.js");

const port = Number(process.env.PORT || 8787);
createServer(async (req, res) => {
  const url = "http://localhost:" + port + req.url;
  const response = await worker.fetch(new Request(url, { headers: req.headers }));
  const body = Buffer.from(await response.arrayBuffer());
  const headers = {};
  response.headers.forEach((v, k) => (headers[k] = v));
  res.writeHead(response.status, headers);
  res.end(body);
}).listen(port, () => console.log("manaweb on http://localhost:" + port));
