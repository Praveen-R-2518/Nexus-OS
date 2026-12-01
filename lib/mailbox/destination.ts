import "server-only";

import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) blocked.addSubnet(address, prefix, "ipv4");
for (const [address, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) blocked.addSubnet(address, prefix, "ipv6");

const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");

export async function resolveMailboxDestination(host: string, port: number, resolve = lookup) {
  const hostname = host.trim().toLowerCase().replace(/\.$/, "");
  // A certificate must be verified against the configured provider hostname.
  if (isIP(hostname) || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(hostname)
    || hostname.length > 253 || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("destination_denied");
  }
  const addresses = await resolve(hostname, { all: true });
  if (!addresses.length || addresses.some(({ address, family }) =>
    family === 4 ? blocked.check(address, "ipv4")
      : family !== 6 || !globalV6.check(address, "ipv6") || blocked.check(address, "ipv6"),
  )) throw new Error("destination_denied");
  return { address: addresses.find(({ family }) => family === 4)?.address ?? addresses[0].address, hostname };
}
