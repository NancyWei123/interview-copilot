import { networkInterfaces } from "node:os";
import type { AddressInfo } from "node:net";
import { buildApp, type BuildAppOptions } from "./app.js";

export interface RunningServer {
  port: number;
  addresses: string[];
  desktopToken: string;
  desktopTokenExpiresAt: number;
  getPairingInfo(): { code: string; expiresAt: number };
  close(): Promise<void>;
}

function lanAddresses(port: number): string[] {
  const addresses: string[] = [];
  try {
    for (const entries of Object.values(networkInterfaces())) {
      for (const entry of entries || []) {
        if (entry.family === "IPv4" && !entry.internal) {
          addresses.push(`http://${entry.address}:${port}`);
        }
      }
    }
  } catch {
    // Some hardened containers deny network-interface enumeration. The gateway
    // still runs and the Windows client can show its loopback address.
  }
  return addresses;
}

export async function startServer(
  options: BuildAppOptions,
): Promise<RunningServer> {
  const context = await buildApp(options);
  await context.app.listen({
    host: options.config.host,
    port: options.config.port,
  });
  const address = context.app.server.address() as AddressInfo;
  const port = address.port;
  return {
    port,
    addresses: lanAddresses(port),
    desktopToken: context.desktopToken.token,
    desktopTokenExpiresAt: context.desktopToken.expiresAt,
    getPairingInfo: () => context.pairing.currentCode(),
    close: () => context.app.close(),
  };
}
