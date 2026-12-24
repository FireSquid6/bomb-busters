// Test-only loopback server. Never use this predictable draw source for play.
import { seededRandom } from "../game/setup";
import { startServer } from "../server/server";

const server = startServer({ port: 3137, hostname: "127.0.0.1", random: seededRandom(42) });
console.log(`Seeded release verification only: ${server.url}`);
