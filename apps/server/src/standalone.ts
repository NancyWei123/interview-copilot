import { loadConfig } from "./config.js";
import { startServer } from "./start.js";

const config = loadConfig();
const server = await startServer({
  config,
  logger: process.env.LOGGER !== "false",
});
const pairing = server.getPairingInfo();

console.log(`EchoPilot gateway listening on port ${server.port}`);
console.log(
  `LAN addresses: ${server.addresses.join(", ") || "No LAN IPv4 address found"}`,
);
console.log(
  `Pairing code: ${pairing.code} (expires ${new Date(pairing.expiresAt).toLocaleTimeString()})`,
);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await server.close();
    process.exit(0);
  });
}
