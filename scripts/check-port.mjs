import { createServer } from "node:net";

const port = Number(process.env.PORT || 3000);
const probe = createServer();
probe.once("error", (error) => {
  if (error.code !== "EADDRINUSE") throw error;
  console.error(
    `Port ${port} is already in use. If PrepMate is running, use the existing tab or press Control+C in its original Terminal before restarting. The database was left untouched.`
  );
  process.exitCode = 1;
});
probe.listen(port, process.env.HOST || "127.0.0.1", () => probe.close());
