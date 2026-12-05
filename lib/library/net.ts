/**
 * SSRF guards for links the owner shares. The collect job fetches these pages
 * from a GitHub Actions runner, so a link (or a redirect) must never reach
 * loopback, private networks, link-local addresses such as cloud metadata
 * (169.254.169.254), or local-only host names.
 */

const blockedHostSuffixes = [".localhost", ".local", ".internal", ".home.arpa", ".lan"];

/** True for host names that can never be a public web page. */
export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host === "localhost") return true;
  if (blockedHostSuffixes.some((suffix) => host.endsWith(suffix))) return true;
  // A dotless name ("intranet") only resolves inside a private network.
  if (!host.includes(".") && !host.includes(":")) return true;
  const ipVersion = ipKind(host);
  if (ipVersion) return !isPublicIp(host);
  return false;
}

/** Whether an IPv4 or IPv6 literal is a globally routable address. */
export function isPublicIp(address: string): boolean {
  const ip = address.toLowerCase().replace(/^\[|\]$/g, "");
  const kind = ipKind(ip);
  if (kind === 4) return isPublicIpv4(ip);
  if (kind === 6) return isPublicIpv6(ip);
  return false;
}

function ipKind(value: string): 4 | 6 | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) return 4;
  if (value.includes(":") && /^[0-9a-f:.]+$/.test(value)) return 6;
  return null;
}

function isPublicIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  // Azure WireServer: publicly numbered but reachable from GitHub-hosted
  // runners (which run on Azure), where it serves VM configuration.
  if (ip === "168.63.129.16") return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return false;
  if (a === 203 && b === 0 && parts[2] === 113) return false;
  if (a >= 224) return false; // multicast and reserved
  return true;
}

function isPublicIpv6(ip: string): boolean {
  const mapped = ip.match(/^(?:0*:)*:?ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return isPublicIpv4(mapped[1]);
  const groups = expandIpv6(ip);
  if (!groups) return false;
  if (groups.every((group) => group === 0)) return false; // ::
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) return false; // ::1
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return isPublicIpv4(`${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`);
  }
  const first = groups[0];
  if ((first & 0xfe00) === 0xfc00) return false; // unique local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (first === 0x2001 && groups[1] === 0x0db8) return false; // documentation
  if (first === 0x0064 && groups[1] === 0xff9b) return false; // NAT64 can reach IPv4 private space
  return true;
}

function expandIpv6(ip: string): number[] | null {
  let value = ip;
  const ipv4Tail = value.match(/(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (ipv4Tail) {
    const parts = ipv4Tail[1].split(".").map(Number);
    value = value.slice(0, -ipv4Tail[1].length) + `${((parts[0] << 8) | parts[1]).toString(16)}:${((parts[2] << 8) | parts[3]).toString(16)}`;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array.from({ length: halves.length === 2 ? missing : 0 }, () => "0"), ...tail];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => parseInt(group, 16));
}
