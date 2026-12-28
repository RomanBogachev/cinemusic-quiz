// One listener for Next, development HMR and the team protocol.
const { createServer } = require("node:http");
const dev = process.argv.includes("--dev");
process.env.NODE_ENV = dev ? "development" : "production";
const argv = process.argv.slice(2);
const option = (name) => argv.includes(name) && argv[argv.indexOf(name) + 1];
const port = Number(option("-p") || option("--port") || process.env.PORT || 3000);
const hostname = option("-H") || option("--hostname") || "0.0.0.0";
const app = require("next")({ dev, hostname, port });
app.prepare().then(() => {
  const handle = app.getRequestHandler();
  const { PrismaClient } = require("@prisma/client");
  const db = new PrismaClient();
  const games = require("./team-socket.cjs").attach(db);
  const server = createServer((req, res) => handle(req, res));
  server.on("upgrade", (req, socket, head) => {
    if (req.url === "/team-ws") games.upgrade(req, socket, head);
    // Next installs its own upgrade listener for development HMR.
    else if (!dev || !req.url.startsWith("/_next/webpack-hmr")) socket.destroy();
  });
  server.listen(port, hostname, () => console.log("CinemaMusic ready on", port));
  const stop = () => {
    const drained = games.close();
    server.close(async () => {
      await drained;
      await db.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
});
