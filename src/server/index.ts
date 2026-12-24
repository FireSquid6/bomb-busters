import { startServer } from "./server";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT");
const server = startServer({ port, hostname: process.env.HOST ?? "127.0.0.1" });
console.log(`Bomb Busters listening on ${server.url}`);
