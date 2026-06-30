import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = "127.0.0.1";
const apiTarget = new URL(process.env.LEASELINE_API_TARGET || "http://127.0.0.1:8000");

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function proxyApi(request, response, url) {
  const headers = { ...request.headers, host: apiTarget.host };
  delete headers["cf-connecting-ip"];
  delete headers["cf-ipcountry"];
  delete headers["cf-ray"];
  delete headers["cf-visitor"];

  const proxyRequest = httpRequest(
    {
      protocol: apiTarget.protocol,
      hostname: apiTarget.hostname,
      port: apiTarget.port,
      method: request.method,
      path: `${url.pathname}${url.search}`,
      headers,
    },
    (proxyResponse) => {
      response.writeHead(proxyResponse.statusCode || 502, proxyResponse.headers);
      proxyResponse.pipe(response);
    },
  );

  proxyRequest.on("error", (error) => {
    response.writeHead(502, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    response.end(JSON.stringify({ detail: `LeaseLine API proxy failed: ${error.message}` }));
  });

  request.pipe(proxyRequest);
}

createServer((request, response) => {
  const url = new URL(request.url || "/", `http://localhost:${port}`);
  const rawPath = url.pathname === "/" ? "/index.html" : url.pathname;

  if (rawPath.startsWith("/api/")) {
    proxyApi(request, response, url);
    return;
  }

  const path = normalize(join(root, decodeURIComponent(rawPath)));

  if (!path.startsWith(root) || !existsSync(path) || !statSync(path).isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "content-type": types[extname(path)] || "application/octet-stream",
    "cache-control": "no-store",
  });
  createReadStream(path).pipe(response);
}).listen(port, host, () => {
  console.log(`LeaseLine AI frontend: http://${host}:${port}`);
  console.log(`LeaseLine API proxy: ${apiTarget.origin}/api`);
});
