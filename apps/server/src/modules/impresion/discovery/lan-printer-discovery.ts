import { execFile } from "node:child_process";
import { createSocket } from "node:dgram";
import { reverse as dnsReverse } from "node:dns/promises";
import { Socket } from "node:net";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import { promisify } from "node:util";
import {
  IMPRESORA_LIMITS,
  type ImpresoraRedDetectada,
  type OrigenDescubrimientoRed,
  type PerfilImpresora,
  type ResultadoDescubrimientoRed,
} from "@ticketflow/shared";

const execFileAsync = promisify(execFile);

const DEFAULT_TCP_PROBE_TIMEOUT_MS = 300;
const DEFAULT_TCP_CONCURRENCY = 48;
const DEFAULT_MDNS_TIMEOUT_MS = 900;
const DEFAULT_HTTP_TIMEOUT_MS = 450;
const DEFAULT_HTTP_MAX_BYTES = 8192;
const DEFAULT_RDNS_TIMEOUT_MS = 300;
const DEFAULT_ENRICH_CONCURRENCY = 8;
const MAX_AUTO_SUBNETS = 2;
const MAX_ARP_EXTRA_HOSTS = 64;

const MDNS_MULTICAST_ADDR = "224.0.0.251";
const MDNS_PORT = 5353;
const MDNS_SERVICE_TYPES = [
  "_pdl-datastream._tcp.local",
  "_printer._tcp.local",
] as const;

const VIRTUAL_ADAPTER_REGEX =
  /\b(vethernet|wsl|hyper-v|docker|vmware|virtualbox|tailscale|zerotier|npcap|loopback|tap|wireguard|hamachi|radmin|openvpn)\b/i;

const GENERIC_HTTP_TITLES = new Set([
  "404 not found",
  "403 forbidden",
  "401 unauthorized",
  "500 internal server error",
  "index of",
  "redirect",
  "moved permanently",
  "object moved",
  "welcome",
  "home",
  "login",
  "document",
]);

const OUI_VENDOR_MAP: Record<string, string> = {
  // Seiko Epson
  "00:00:48": "Seiko Epson",
  "00:26:AB": "Seiko Epson",
  "04:33:89": "Seiko Epson",
  "2C:73:A0": "Seiko Epson",
  "38:9D:92": "Seiko Epson",
  "44:D2:44": "Seiko Epson",
  "64:EB:8C": "Seiko Epson",
  "A4:D7:3C": "Seiko Epson",
  "B0:E8:92": "Seiko Epson",
  "CC:50:E3": "Seiko Epson",
  "E0:BB:9E": "Seiko Epson",
  "F8:D0:27": "Seiko Epson",
  // Zebra Technologies
  "00:07:4D": "Zebra Technologies",
  "00:A0:F8": "Zebra Technologies",
  "48:A4:93": "Zebra Technologies",
  "84:24:8D": "Zebra Technologies",
  "AC:3F:A4": "Zebra Technologies",
  "CC:78:AB": "Zebra Technologies",
  // Star Micronics
  "00:11:62": "Star Micronics",
  // Bixolon
  "00:15:0E": "Bixolon",
  "74:F0:7D": "Bixolon",
  // Brother
  "00:1B:A9": "Brother",
  "00:80:77": "Brother",
  "30:05:5C": "Brother",
  "3C:2A:F4": "Brother",
  "B4:22:00": "Brother",
  // HP
  "00:1E:0B": "HP",
  "3C:D9:2B": "HP",
  "A0:1D:48": "HP",
  "D4:C9:EF": "HP",
  // Common Ethernet controller / SoC boards in OEM thermal printers (e.g. Ribetec)
  "00:08:DC": "WIZnet",
  "00:0E:C6": "ASIX Electronics",
  "00:04:A3": "Microchip",
  "00:1E:C0": "Microchip",
  "00:80:0F": "Microchip",
  "00:E0:4C": "Realtek",
  "52:54:00": "Realtek / QEMU",
  "24:0A:C4": "Espressif",
  "30:AE:A4": "Espressif",
  "7C:9E:BD": "Espressif",
  "A4:CF:12": "Espressif",
  "DC:A6:32": "Espressif",
};

export interface TcpProbeResult {
  open: boolean;
  latenciaMs: number | null;
}

export interface MdnsDiscoveredService {
  ip: string;
  port: number;
  nombre: string | null;
  fabricante: string | null;
  hostname: string | null;
}

export interface HttpBannerHints {
  title: string | null;
  server: string | null;
}

export interface DiscoverLanPrintersOptions {
  puerto?: number;
  subred?: string;
  signal?: AbortSignal;
  tcpTimeoutMs?: number;
  mdnsTimeoutMs?: number;
  probeTcp?: (
    host: string,
    port: number,
    timeoutMs: number,
    signal?: AbortSignal
  ) => Promise<TcpProbeResult>;
  discoverMdns?: (
    timeoutMs: number,
    signal?: AbortSignal
  ) => Promise<MdnsDiscoveredService[]>;
  readArpTable?: () => Promise<Map<string, string>>;
  probeHttp?: (ip: string, signal?: AbortSignal) => Promise<HttpBannerHints>;
  reverseDns?: (ip: string) => Promise<string | null>;
  getNetworkInterfaces?: () => NodeJS.Dict<NetworkInterfaceInfo[]>;
}

const inFlightScans = new Map<string, Promise<ResultadoDescubrimientoRed>>();

export function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;

  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number.parseInt(part, 10);
    if (num < 0 || num > 255) return null;
    value = ((value << 8) | num) >>> 0;
  }
  return value;
}

export function intToIpv4(num: number): string {
  return [
    (num >>> 24) & 0xff,
    (num >>> 16) & 0xff,
    (num >>> 8) & 0xff,
    num & 0xff,
  ].join(".");
}

export function isPrivateIpv4(ip: string): boolean {
  const intVal = ipv4ToInt(ip);
  if (intVal === null) return false;
  const o1 = (intVal >>> 24) & 0xff;
  const o2 = (intVal >>> 16) & 0xff;
  if (o1 === 10) return true;
  if (o1 === 172 && o2 >= 16 && o2 <= 31) return true;
  if (o1 === 192 && o2 === 168) return true;
  return false;
}

export function parsePrivateCidr(cidr: string): {
  subnetLabel: string;
  hosts: string[];
} {
  const trimmed = cidr.trim();
  const slashIdx = trimmed.indexOf("/");
  if (slashIdx <= 0) {
    throw new Error(`CIDR inválido: ${cidr}`);
  }

  const ipStr = trimmed.slice(0, slashIdx);
  const prefix = Number.parseInt(trimmed.slice(slashIdx + 1), 10);
  const ipInt = ipv4ToInt(ipStr);

  if (
    ipInt === null ||
    !isPrivateIpv4(ipStr) ||
    !Number.isInteger(prefix) ||
    prefix < 24 ||
    prefix > 30
  ) {
    throw new Error(`Subred privada inválida: ${cidr}`);
  }

  const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
  const network = (ipInt & mask) >>> 0;
  const broadcast = (network | ~mask) >>> 0;
  const subnetLabel = `${intToIpv4(network)}/${prefix}`;

  const hosts: string[] = [];
  for (let addr = network + 1; addr < broadcast; addr += 1) {
    hosts.push(intToIpv4(addr >>> 0));
  }

  return { subnetLabel, hosts };
}

export function isVirtualAdapterName(name: string): boolean {
  return VIRTUAL_ADAPTER_REGEX.test(name);
}

function netmaskToPrefix(netmask: string): number {
  const maskInt = ipv4ToInt(netmask);
  if (maskInt === null) return 24;
  let prefix = 0;
  for (let bit = 31; bit >= 0; bit -= 1) {
    if (((maskInt >>> bit) & 1) === 1) {
      prefix += 1;
    } else {
      break;
    }
  }
  return prefix;
}

export function resolveLocalScanSubnets(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
  arpIps: string[] = []
): { subredesEscaneadas: string[]; hosts: string[] } {
  interface Candidate {
    name: string;
    address: string;
    netmask: string;
    prefix: number;
    virtual: boolean;
  }

  const candidates: Candidate[] = [];
  const localIps = new Set<string>();

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const info of addrs) {
      const isV4 = info.family === "IPv4" || (info.family as unknown) === 4;
      if (!isV4 || info.internal) continue;
      if (!isPrivateIpv4(info.address)) continue;

      localIps.add(info.address);
      candidates.push({
        name,
        address: info.address,
        netmask: info.netmask || "255.255.255.0",
        prefix: netmaskToPrefix(info.netmask || "255.255.255.0"),
        virtual: isVirtualAdapterName(name),
      });
    }
  }

  const physical = candidates.filter((c) => !c.virtual);
  const selected = physical.length > 0 ? physical : candidates;

  const seenSubnets = new Set<string>();
  const subredesEscaneadas: string[] = [];
  const hostSet = new Set<string>();
  const widerInterfaces: Array<{ network: number; mask: number }> = [];

  for (const iface of selected) {
    if (subredesEscaneadas.length >= MAX_AUTO_SUBNETS) break;

    const effectivePrefix = iface.prefix >= 24 && iface.prefix <= 30 ? iface.prefix : 24;
    const { subnetLabel, hosts } = parsePrivateCidr(`${iface.address}/${effectivePrefix}`);
    if (seenSubnets.has(subnetLabel)) continue;

    seenSubnets.add(subnetLabel);
    subredesEscaneadas.push(subnetLabel);

    for (const host of hosts) {
      if (!localIps.has(host)) {
        hostSet.add(host);
      }
    }

    if (iface.prefix < 24) {
      const ipInt = ipv4ToInt(iface.address);
      const maskInt = ipv4ToInt(iface.netmask);
      if (ipInt !== null && maskInt !== null) {
        widerInterfaces.push({ network: (ipInt & maskInt) >>> 0, mask: maskInt });
      }
    }
  }

  if (widerInterfaces.length > 0 && arpIps.length > 0) {
    let added = 0;
    for (const ip of arpIps) {
      if (added >= MAX_ARP_EXTRA_HOSTS) break;
      if (localIps.has(ip) || hostSet.has(ip) || !isPrivateIpv4(ip)) continue;
      const ipInt = ipv4ToInt(ip);
      if (ipInt === null) continue;

      const belongs = widerInterfaces.some(
        (iface) => ((ipInt & iface.mask) >>> 0) === iface.network
      );
      if (belongs) {
        hostSet.add(ip);
        added += 1;
      }
    }
  }

  return {
    subredesEscaneadas,
    hosts: Array.from(hostSet),
  };
}

/**
 * Sonda TCP de solo handshake: conecta y destruye inmediatamente el socket
 * sin escribir ningún byte para evitar impresiones o avances de papel.
 */
export function probeTcpPort(
  host: string,
  port: number,
  timeoutMs = DEFAULT_TCP_PROBE_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<TcpProbeResult> {
  if (signal?.aborted) {
    return Promise.resolve({ open: false, latenciaMs: null });
  }

  return new Promise<TcpProbeResult>((resolve) => {
    const socket = new Socket();
    const startedAt = performance.now();
    let settled = false;

    const finish = (open: boolean, latenciaMs: number | null) => {
      if (settled) return;
      settled = true;
      socket.setTimeout(0);
      socket.off("connect", onConnect);
      socket.off("timeout", onTimeout);
      socket.off("error", onError);
      signal?.removeEventListener("abort", onAbort);
      socket.destroy();
      resolve({ open, latenciaMs });
    };

    const onConnect = () => {
      const elapsed = Math.max(1, Math.round(performance.now() - startedAt));
      finish(true, elapsed);
    };

    const onTimeout = () => finish(false, null);
    const onError = () => finish(false, null);
    const onAbort = () => finish(false, null);

    signal?.addEventListener("abort", onAbort, { once: true });
    socket.setTimeout(timeoutMs);
    socket.on("connect", onConnect);
    socket.on("timeout", onTimeout);
    socket.on("error", onError);
    socket.connect({ host, port });
  });
}

function encodeDnsName(name: string): Buffer {
  const labels = name.split(".").filter(Boolean);
  const parts: Buffer[] = [];
  for (const label of labels) {
    const buf = Buffer.from(label, "utf8");
    parts.push(Buffer.from([buf.length]), buf);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

function buildMdnsPtrQueryPacket(serviceTypes: readonly string[]): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0); // Transaction ID = 0 (mDNS)
  header.writeUInt16BE(0, 2); // Standard query
  header.writeUInt16BE(serviceTypes.length, 4); // QDCOUNT

  const questions: Buffer[] = [];
  for (const svc of serviceTypes) {
    const qname = encodeDnsName(svc);
    const meta = Buffer.alloc(4);
    meta.writeUInt16BE(12, 0); // QTYPE = PTR
    meta.writeUInt16BE(1, 2); // QCLASS = IN
    questions.push(qname, meta);
  }

  return Buffer.concat([header, ...questions]);
}

function readDnsName(buf: Buffer, startOffset: number): { name: string; nextOffset: number } | null {
  const labels: string[] = [];
  let offset = startOffset;
  let nextOffset = -1;
  let jumps = 0;

  while (offset < buf.length && jumps < 16) {
    const len = buf[offset]!;
    if (len === 0) {
      if (nextOffset === -1) nextOffset = offset + 1;
      return { name: labels.join("."), nextOffset };
    }

    if ((len & 0xc0) === 0xc0) {
      if (offset + 1 >= buf.length) return null;
      const pointer = ((len & 0x3f) << 8) | buf[offset + 1]!;
      if (nextOffset === -1) nextOffset = offset + 2;
      offset = pointer;
      jumps += 1;
      continue;
    }

    if (len > 63 || offset + 1 + len > buf.length) {
      return null;
    }

    labels.push(buf.subarray(offset + 1, offset + 1 + len).toString("utf8"));
    offset += 1 + len;
  }

  return null;
}

function parseTxtStrings(rdata: Buffer): Record<string, string> {
  const result: Record<string, string> = {};
  let offset = 0;
  while (offset < rdata.length) {
    const len = rdata[offset]!;
    offset += 1;
    if (len === 0 || offset + len > rdata.length) break;
    const entry = rdata.subarray(offset, offset + len).toString("utf8");
    offset += len;
    const eqIdx = entry.indexOf("=");
    if (eqIdx > 0) {
      const key = entry.slice(0, eqIdx).trim().toLowerCase();
      const val = entry.slice(eqIdx + 1).trim();
      if (val) result[key] = val;
    }
  }
  return result;
}

function cleanInstanceDisplayName(instanceName: string): string {
  const firstPart = instanceName.split("._")[0] ?? instanceName;
  return firstPart.trim();
}

export function parseMdnsPacket(buf: Buffer): MdnsDiscoveredService[] {
  if (buf.length < 12) return [];

  const flags = buf.readUInt16BE(2);
  const isResponse = (flags & 0x8000) !== 0;
  if (!isResponse) return [];

  const qdCount = buf.readUInt16BE(4);
  const anCount = buf.readUInt16BE(6);
  const nsCount = buf.readUInt16BE(8);
  const arCount = buf.readUInt16BE(10);

  let offset = 12;
  for (let i = 0; i < qdCount; i += 1) {
    const qname = readDnsName(buf, offset);
    if (!qname || qname.nextOffset + 4 > buf.length) return [];
    offset = qname.nextOffset + 4;
  }

  const ptrInstances = new Set<string>();
  const srvMap = new Map<string, { target: string; port: number }>();
  const txtMap = new Map<string, Record<string, string>>();
  const aMap = new Map<string, string>();

  const totalRecords = anCount + nsCount + arCount;
  for (let i = 0; i < totalRecords && offset < buf.length; i += 1) {
    const rrName = readDnsName(buf, offset);
    if (!rrName || rrName.nextOffset + 10 > buf.length) break;

    const rrType = buf.readUInt16BE(rrName.nextOffset);
    const rdLength = buf.readUInt16BE(rrName.nextOffset + 8);
    const rdataOffset = rrName.nextOffset + 10;
    if (rdataOffset + rdLength > buf.length) break;

    const rdata = buf.subarray(rdataOffset, rdataOffset + rdLength);
    const ownerLower = rrName.name.toLowerCase();

    if (rrType === 12) {
      // PTR
      const target = readDnsName(buf, rdataOffset);
      if (target && target.name) {
        ptrInstances.add(target.name);
      }
    } else if (rrType === 33 && rdLength >= 6) {
      // SRV
      const port = rdata.readUInt16BE(4);
      const target = readDnsName(buf, rdataOffset + 6);
      if (target && target.name) {
        srvMap.set(ownerLower, { target: target.name, port });
      }
    } else if (rrType === 16) {
      // TXT
      txtMap.set(ownerLower, parseTxtStrings(rdata));
    } else if (rrType === 1 && rdLength === 4) {
      // A
      aMap.set(ownerLower, `${rdata[0]}.${rdata[1]}.${rdata[2]}.${rdata[3]}`);
    }

    offset = rdataOffset + rdLength;
  }

  const instances =
    ptrInstances.size > 0
      ? Array.from(ptrInstances)
      : Array.from(srvMap.keys());

  const services: MdnsDiscoveredService[] = [];
  for (const instance of instances) {
    const key = instance.toLowerCase();
    const srv = srvMap.get(key);
    if (!srv) continue;

    const targetLower = srv.target.toLowerCase();
    const ip = aMap.get(targetLower);
    if (!ip || !isPrivateIpv4(ip)) continue;

    const txt = txtMap.get(key) ?? {};
    const nombre =
      txt.ty ??
      txt.mdl ??
      txt.usb_mdl ??
      txt.product ??
      cleanInstanceDisplayName(instance);
    const fabricante = txt.mfg ?? null;
    const hostname = srv.target.replace(/\.local\.?$/i, "") || null;

    services.push({
      ip,
      port: srv.port,
      nombre: nombre || null,
      fabricante,
      hostname,
    });
  }

  return services;
}

export async function discoverMdnsPrinters(
  timeoutMs = DEFAULT_MDNS_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<MdnsDiscoveredService[]> {
  if (signal?.aborted) return [];

  return new Promise<MdnsDiscoveredService[]>((resolve) => {
    const found = new Map<string, MdnsDiscoveredService>();
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let socket: ReturnType<typeof createSocket> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      signal?.removeEventListener("abort", finish);
      if (socket) {
        try {
          socket.close();
        } catch {
          // ignore close errors
        }
      }
      resolve(Array.from(found.values()));
    };

    try {
      socket = createSocket({ type: "udp4", reuseAddr: true });
      socket.unref();

      socket.on("error", () => finish());
      socket.on("message", (msg, rinfo) => {
        const parsed = parseMdnsPacket(msg);
        for (const svc of parsed) {
          const ip = svc.ip || rinfo.address;
          if (!isPrivateIpv4(ip)) continue;
          const key = `${ip}:${svc.port}`;
          const prev = found.get(key);
          found.set(key, {
            ip,
            port: svc.port,
            nombre: svc.nombre ?? prev?.nombre ?? null,
            fabricante: svc.fabricante ?? prev?.fabricante ?? null,
            hostname: svc.hostname ?? prev?.hostname ?? null,
          });
        }
      });

      signal?.addEventListener("abort", finish, { once: true });
      timer = setTimeout(finish, timeoutMs);

      socket.bind(0, () => {
        if (settled || !socket) return;
        const query = buildMdnsPtrQueryPacket(MDNS_SERVICE_TYPES);
        socket.send(query, MDNS_PORT, MDNS_MULTICAST_ADDR, (err) => {
          if (err) finish();
        });
      });
    } catch {
      finish();
    }
  });
}

export function normalizeMac(raw: string): string {
  return raw.trim().replace(/-/g, ":").toUpperCase();
}

export function parseArpTable(stdout: string): Map<string, string> {
  const map = new Map<string, string>();
  const regex = /(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})/g;
  for (const match of stdout.matchAll(regex)) {
    const ip = match[1]!;
    const mac = normalizeMac(match[2]!);
    if (mac !== "FF:FF:FF:FF:FF:FF" && isPrivateIpv4(ip)) {
      map.set(ip, mac);
    }
  }
  return map;
}

export async function readWindowsArpTable(): Promise<Map<string, string>> {
  try {
    const { stdout } = await execFileAsync("arp", ["-a"], {
      windowsHide: true,
      timeout: 2500,
      maxBuffer: 512 * 1024,
    });
    return parseArpTable(stdout);
  } catch {
    return new Map();
  }
}

export function lookupMacVendor(mac: string | null): string | null {
  if (!mac) return null;
  const normalized = normalizeMac(mac);
  const oui = normalized.slice(0, 8);
  return OUI_VENDOR_MAP[oui] ?? null;
}

export function extractHttpHints(html: string, serverHeader: string | null): HttpBannerHints {
  const cleanServer = serverHeader?.trim() || null;
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!titleMatch) {
    return { title: null, server: cleanServer };
  }

  const rawTitle = titleMatch[1]!
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!rawTitle || GENERIC_HTTP_TITLES.has(rawTitle.toLowerCase())) {
    return { title: null, server: cleanServer };
  }

  return {
    title: rawTitle.slice(0, 80),
    server: cleanServer,
  };
}

export async function probeHttpBanner(
  ip: string,
  signal?: AbortSignal
): Promise<HttpBannerHints> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_HTTP_TIMEOUT_MS);
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const response = await fetch(`http://${ip}/`, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
    });
    const serverHeader = response.headers.get("server");

    let html = "";
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      try {
        while (totalBytes < DEFAULT_HTTP_MAX_BYTES) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          const remaining = DEFAULT_HTTP_MAX_BYTES - totalBytes;
          const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
          chunks.push(slice);
          totalBytes += slice.byteLength;
        }
      } finally {
        await reader.cancel().catch(() => {});
      }

      const merged = Buffer.concat(chunks);
      html = merged.toString("utf8");
    }

    return extractHttpHints(html, serverHeader);
  } catch {
    return { title: null, server: null };
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

export async function resolveReverseHostname(ip: string): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const names = await Promise.race([
      dnsReverse(ip),
      new Promise<string[]>((resolve) => {
        timer = setTimeout(() => resolve([]), DEFAULT_RDNS_TIMEOUT_MS);
      }),
    ]);
    const first = names[0]?.trim();
    return first ? first : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function inferModeloPerfil(hints: {
  nombreDetectado: string | null;
  hostname: string | null;
  fabricante: string | null;
  httpServer?: string | null;
}): PerfilImpresora | null {
  const combined = [
    hints.nombreDetectado,
    hints.hostname,
    hints.fabricante,
    hints.httpServer,
  ]
    .filter(Boolean)
    .join(" ");

  if (!combined) return null;

  if (/\b(epson|tm-?t20|tm-?t88|tm-?m30)\b/i.test(combined)) {
    return "EPSON_TM_T20III";
  }
  if (/\b(ribetec|rt-?420|rt420)\b/i.test(combined)) {
    return "RIBETEC_RT420ME";
  }
  return null;
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
  signal?: AbortSignal
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function next() {
    while (index < items.length) {
      if (signal?.aborted) return;
      const current = items[index]!;
      index += 1;
      results.push(await worker(current));
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => next()));
  return results;
}

async function executeLanDiscovery(
  options: DiscoverLanPrintersOptions
): Promise<ResultadoDescubrimientoRed> {
  const startedAt = performance.now();
  const puerto = options.puerto ?? IMPRESORA_LIMITS.TCP_PORT_DEFAULT;
  const tcpTimeoutMs = options.tcpTimeoutMs ?? DEFAULT_TCP_PROBE_TIMEOUT_MS;
  const mdnsTimeoutMs = options.mdnsTimeoutMs ?? DEFAULT_MDNS_TIMEOUT_MS;
  const probeTcp = options.probeTcp ?? probeTcpPort;
  const discoverMdns = options.discoverMdns ?? discoverMdnsPrinters;
  const readArp = options.readArpTable ?? readWindowsArpTable;
  const probeHttp = options.probeHttp ?? probeHttpBanner;
  const reverseDns = options.reverseDns ?? resolveReverseHostname;

  let subredesEscaneadas: string[];
  let hosts: string[];

  if (options.subred) {
    const parsed = parsePrivateCidr(options.subred);
    subredesEscaneadas = [parsed.subnetLabel];
    hosts = parsed.hosts;
  } else {
    const preArp = await readArp();
    const resolved = resolveLocalScanSubnets(
      options.getNetworkInterfaces?.() ?? networkInterfaces(),
      Array.from(preArp.keys())
    );
    subredesEscaneadas = resolved.subredesEscaneadas;
    hosts = resolved.hosts;
  }

  const hostSet = new Set(hosts);
  const tcpHits = new Map<string, number>();

  const [, mdnsResults] = await Promise.all([
    runWithConcurrency(
      hosts,
      DEFAULT_TCP_CONCURRENCY,
      async (ip) => {
        const res = await probeTcp(ip, puerto, tcpTimeoutMs, options.signal);
        if (res.open && res.latenciaMs !== null) {
          tcpHits.set(ip, res.latenciaMs);
        }
      },
      options.signal
    ),
    discoverMdns(mdnsTimeoutMs, options.signal),
  ]);

  if (options.signal?.aborted) {
    return {
      dispositivos: [],
      subredesEscaneadas,
      puerto,
      duracionMs: Math.round(performance.now() - startedAt),
    };
  }

  interface MergedCandidate {
    ip: string;
    puerto: number;
    latenciaMs: number | null;
    origen: OrigenDescubrimientoRed;
    mdnsNombre: string | null;
    mdnsFabricante: string | null;
    mdnsHostname: string | null;
  }

  const merged = new Map<string, MergedCandidate>();

  for (const [ip, latenciaMs] of tcpHits.entries()) {
    merged.set(`${ip}:${puerto}`, {
      ip,
      puerto,
      latenciaMs,
      origen: "TCP_RAW",
      mdnsNombre: null,
      mdnsFabricante: null,
      mdnsHostname: null,
    });
  }

  for (const svc of mdnsResults) {
    if (options.subred && !hostSet.has(svc.ip)) continue;
    if (svc.port !== puerto) continue;

    const key = `${svc.ip}:${svc.port}`;
    const existing = merged.get(key);
    if (existing) {
      existing.origen = "TCP_Y_MDNS";
      existing.mdnsNombre = svc.nombre ?? existing.mdnsNombre;
      existing.mdnsFabricante = svc.fabricante ?? existing.mdnsFabricante;
      existing.mdnsHostname = svc.hostname ?? existing.mdnsHostname;
    } else {
      merged.set(key, {
        ip: svc.ip,
        puerto: svc.port,
        latenciaMs: null,
        origen: "MDNS",
        mdnsNombre: svc.nombre,
        mdnsFabricante: svc.fabricante,
        mdnsHostname: svc.hostname,
      });
    }
  }

  const candidates = Array.from(merged.values());
  const arpMap = candidates.length > 0 ? await readArp() : new Map<string, string>();

  const dispositivos = await runWithConcurrency(
    candidates,
    DEFAULT_ENRICH_CONCURRENCY,
    async (cand): Promise<ImpresoraRedDetectada> => {
      const mac = arpMap.get(cand.ip) ?? null;
      const ouiVendor = lookupMacVendor(mac);

      const [httpHints, rdnsHost] = await Promise.all([
        probeHttp(cand.ip, options.signal),
        cand.mdnsHostname ? Promise.resolve(cand.mdnsHostname) : reverseDns(cand.ip),
      ]);

      const nombreDetectado = cand.mdnsNombre ?? httpHints.title ?? null;
      const fabricante = cand.mdnsFabricante ?? ouiVendor ?? null;
      const hostname = cand.mdnsHostname ?? rdnsHost ?? null;

      const modeloSugerido = inferModeloPerfil({
        nombreDetectado,
        hostname,
        fabricante,
        httpServer: httpHints.server,
      });

      return {
        ip: cand.ip,
        puerto: cand.puerto,
        nombreDetectado,
        hostname,
        fabricante,
        mac,
        modeloSugerido,
        latenciaMs: cand.latenciaMs,
        origen: cand.origen,
        impresoraRegistradaId: null,
        impresoraRegistradaNombre: null,
      };
    },
    options.signal
  );

  return {
    dispositivos,
    subredesEscaneadas,
    puerto,
    duracionMs: Math.round(performance.now() - startedAt),
  };
}

export async function discoverLanPrinters(
  options: DiscoverLanPrintersOptions = {}
): Promise<ResultadoDescubrimientoRed> {
  const hasTestOverrides = Boolean(
    options.probeTcp ||
      options.discoverMdns ||
      options.readArpTable ||
      options.probeHttp ||
      options.reverseDns ||
      options.getNetworkInterfaces
  );

  if (hasTestOverrides || options.signal) {
    return executeLanDiscovery(options);
  }

  const key = `${options.subred ?? "auto"}:${options.puerto ?? IMPRESORA_LIMITS.TCP_PORT_DEFAULT}`;
  const existing = inFlightScans.get(key);
  if (existing) {
    return existing;
  }

  const promise = executeLanDiscovery(options).finally(() => {
    inFlightScans.delete(key);
  });
  inFlightScans.set(key, promise);
  return promise;
}
