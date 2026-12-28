import { describe, expect, test } from "bun:test";
import { createServer, type AddressInfo } from "node:net";
import type { NetworkInterfaceInfo } from "node:os";
import {
  discoverLanPrinters,
  extractHttpHints,
  inferModeloPerfil,
  lookupMacVendor,
  parseArpTable,
  parseMdnsPacket,
  parsePrivateCidr,
  probeTcpPort,
  resolveLocalScanSubnets,
} from "./lan-printer-discovery.ts";

function encodeDnsName(name: string): Buffer {
  const parts = name
    .split(".")
    .filter(Boolean)
    .map((label) => {
      const buf = Buffer.from(label, "utf8");
      return Buffer.concat([Buffer.from([buf.length]), buf]);
    });
  return Buffer.concat([...parts, Buffer.from([0])]);
}

function buildSyntheticMdnsResponse(): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(0x8400, 2); // Standard query response
  header.writeUInt16BE(0, 4); // QDCOUNT
  header.writeUInt16BE(1, 6); // ANCOUNT
  header.writeUInt16BE(0, 8); // NSCOUNT
  header.writeUInt16BE(3, 10); // ARCOUNT

  const serviceType = "_pdl-datastream._tcp.local";
  const instanceName = "EPSON TM-T20III._pdl-datastream._tcp.local";
  const targetHost = "epson-t20.local";

  // Answer 1: PTR _pdl-datastream._tcp.local -> EPSON TM-T20III._pdl-datastream._tcp.local
  const ptrOwner = encodeDnsName(serviceType);
  const ptrTarget = encodeDnsName(instanceName);
  const ptrMeta = Buffer.alloc(10);
  ptrMeta.writeUInt16BE(12, 0);
  ptrMeta.writeUInt16BE(1, 2);
  ptrMeta.writeUInt32BE(120, 4);
  ptrMeta.writeUInt16BE(ptrTarget.length, 8);

  // Additional 1: SRV with pointer to instanceName (at offset 12 + ptrOwner.length + 10)
  const instanceOffset = 12 + ptrOwner.length + 10;
  const srvOwnerPtr = Buffer.from([0xc0 | (instanceOffset >> 8), instanceOffset & 0xff]);
  const srvTarget = encodeDnsName(targetHost);
  const srvRdataPrefix = Buffer.alloc(6);
  srvRdataPrefix.writeUInt16BE(0, 0);
  srvRdataPrefix.writeUInt16BE(0, 2);
  srvRdataPrefix.writeUInt16BE(9100, 4);
  const srvRdata = Buffer.concat([srvRdataPrefix, srvTarget]);
  const srvMeta = Buffer.alloc(10);
  srvMeta.writeUInt16BE(33, 0);
  srvMeta.writeUInt16BE(1, 2);
  srvMeta.writeUInt32BE(120, 4);
  srvMeta.writeUInt16BE(srvRdata.length, 8);

  // Additional 2: TXT
  const txtStrings = ["ty=TM-T20III", "mfg=EPSON"].map((s) => {
    const b = Buffer.from(s, "utf8");
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  const txtRdata = Buffer.concat(txtStrings);
  const txtMeta = Buffer.alloc(10);
  txtMeta.writeUInt16BE(16, 0);
  txtMeta.writeUInt16BE(1, 2);
  txtMeta.writeUInt32BE(120, 4);
  txtMeta.writeUInt16BE(txtRdata.length, 8);

  // Additional 3: A for targetHost
  const aOwner = encodeDnsName(targetHost);
  const aRdata = Buffer.from([192, 168, 1, 88]);
  const aMeta = Buffer.alloc(10);
  aMeta.writeUInt16BE(1, 0);
  aMeta.writeUInt16BE(1, 2);
  aMeta.writeUInt32BE(120, 4);
  aMeta.writeUInt16BE(4, 8);

  return Buffer.concat([
    header,
    ptrOwner,
    ptrMeta,
    ptrTarget,
    srvOwnerPtr,
    srvMeta,
    srvRdata,
    srvOwnerPtr,
    txtMeta,
    txtRdata,
    aOwner,
    aMeta,
    aRdata,
  ]);
}

describe("Motor de descubrimiento de impresoras LAN", () => {
  test("parsePrivateCidr normaliza red y expande hosts válidos /24 y /30", () => {
    const slash24 = parsePrivateCidr("192.168.1.55/24");
    expect(slash24.subnetLabel).toBe("192.168.1.0/24");
    expect(slash24.hosts.length).toBe(254);
    expect(slash24.hosts[0]).toBe("192.168.1.1");
    expect(slash24.hosts[253]).toBe("192.168.1.254");

    const slash30 = parsePrivateCidr("10.0.0.5/30");
    expect(slash30.subnetLabel).toBe("10.0.0.4/30");
    expect(slash30.hosts).toEqual(["10.0.0.5", "10.0.0.6"]);
  });

  test("resolveLocalScanSubnets filtra virtuales, deduplica /24 y excluye IP propia", () => {
    const fakeInterfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = {
      Loopback: [
        {
          address: "127.0.0.1",
          netmask: "255.0.0.0",
          family: "IPv4",
          mac: "00:00:00:00:00:00",
          internal: true,
          cidr: "127.0.0.1/8",
        },
      ],
      "vEthernet (WSL)": [
        {
          address: "172.24.16.1",
          netmask: "255.255.240.0",
          family: "IPv4",
          mac: "00:15:5d:00:00:01",
          internal: false,
          cidr: "172.24.16.1/20",
        },
      ],
      Tailscale: [
        {
          address: "100.80.10.2",
          netmask: "255.192.0.0",
          family: "IPv4",
          mac: "00:00:00:00:00:00",
          internal: false,
          cidr: "100.80.10.2/10",
        },
      ],
      Ethernet: [
        {
          address: "192.168.1.10",
          netmask: "255.255.255.0",
          family: "IPv4",
          mac: "aa:bb:cc:dd:ee:01",
          internal: false,
          cidr: "192.168.1.10/24",
        },
      ],
      "Wi-Fi": [
        {
          address: "192.168.1.11",
          netmask: "255.255.255.0",
          family: "IPv4",
          mac: "aa:bb:cc:dd:ee:02",
          internal: false,
          cidr: "192.168.1.11/24",
        },
      ],
    };

    const resolved = resolveLocalScanSubnets(fakeInterfaces);
    expect(resolved.subredesEscaneadas).toEqual(["192.168.1.0/24"]);
    expect(resolved.hosts).not.toContain("192.168.1.10");
    expect(resolved.hosts).not.toContain("192.168.1.11");
    expect(resolved.hosts).toContain("192.168.1.200");
    expect(resolved.hosts.length).toBe(252);
  });

  test("parseArpTable y lookupMacVendor normalizan MACs y resuelven fabricantes", () => {
    const arpStdout = `
Interfaz: 192.168.1.10 --- 0x8
  Dirección de Internet          Dirección física      Tipo
  192.168.1.1           10-20-30-40-50-60     dinámico
  192.168.1.55          00-26-ab-12-34-56     dinámico
  192.168.1.200         00-08-dc-99-88-77     estático
  192.168.1.255         ff-ff-ff-ff-ff-ff     estático
`;
    const map = parseArpTable(arpStdout);
    expect(map.get("192.168.1.55")).toBe("00:26:AB:12:34:56");
    expect(map.get("192.168.1.200")).toBe("00:08:DC:99:88:77");
    expect(map.has("192.168.1.255")).toBe(false);

    expect(lookupMacVendor("00:26:AB:12:34:56")).toBe("Seiko Epson");
    expect(lookupMacVendor("00:08:DC:99:88:77")).toBe("WIZnet");
    expect(lookupMacVendor("10:20:30:40:50:60")).toBeNull();
  });

  test("parseMdnsPacket decodifica respuesta con PTR, SRV, TXT, A y punteros DNS", () => {
    const packet = buildSyntheticMdnsResponse();
    const services = parseMdnsPacket(packet);
    expect(services).toEqual([
      {
        ip: "192.168.1.88",
        port: 9100,
        nombre: "TM-T20III",
        fabricante: "EPSON",
        hostname: "epson-t20",
      },
    ]);
  });

  test("extractHttpHints e inferModeloPerfil identifican Epson y Ribetec de forma conservadora", () => {
    expect(
      extractHttpHints("<html><head><title>EpsonNet Config - TM-T20III</title></head></html>", "Epson-HTTP")
    ).toEqual({
      title: "EpsonNet Config - TM-T20III",
      server: "Epson-HTTP",
    });

    expect(extractHttpHints("<title>404 Not Found</title>", null)).toEqual({
      title: null,
      server: null,
    });

    expect(
      inferModeloPerfil({
        nombreDetectado: "EpsonNet Config",
        hostname: null,
        fabricante: "Seiko Epson",
      })
    ).toBe("EPSON_TM_T20III");

    expect(
      inferModeloPerfil({
        nombreDetectado: "Ribetec RT-420ME",
        hostname: null,
        fabricante: "WIZnet",
      })
    ).toBe("RIBETEC_RT420ME");

    expect(
      inferModeloPerfil({
        nombreDetectado: "Router Casa",
        hostname: "gateway.local",
        fabricante: "Realtek",
      })
    ).toBeNull();
  });

  test("probeTcpPort detecta puerto abierto en 127.0.0.1 sin escribir ningún byte", async () => {
    let bytesReceived = 0;
    const server = createServer((socket) => {
      socket.on("data", (chunk) => {
        bytesReceived += typeof chunk === "string" ? Buffer.byteLength(chunk) : chunk.byteLength;
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });

    const address = server.address() as AddressInfo;
    try {
      const result = await probeTcpPort("127.0.0.1", address.port, 500);
      expect(result.open).toBe(true);
      expect(result.latenciaMs).not.toBeNull();
      expect(bytesReceived).toBe(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  test("discoverLanPrinters consolida TCP + mDNS y enriquece solo hosts activos", async () => {
    const probedHttpIps: string[] = [];

    const result = await discoverLanPrinters({
      puerto: 9100,
      subred: "192.168.1.0/29",
      probeTcp: async (host) => {
        if (host === "192.168.1.2" || host === "192.168.1.3") {
          return { open: true, latenciaMs: host === "192.168.1.2" ? 4 : 8 };
        }
        return { open: false, latenciaMs: null };
      },
      discoverMdns: async () => [
        {
          ip: "192.168.1.2",
          port: 9100,
          nombre: "TM-T20III",
          fabricante: "EPSON",
          hostname: "epson-caja",
        },
      ],
      readArpTable: async () =>
        new Map([
          ["192.168.1.2", "00:26:AB:12:34:56"],
          ["192.168.1.3", "00:08:DC:AA:BB:CC"],
        ]),
      probeHttp: async (ip) => {
        probedHttpIps.push(ip);
        if (ip === "192.168.1.3") {
          return { title: "Ribetec RT-420ME Web", server: null };
        }
        return { title: null, server: null };
      },
      reverseDns: async () => null,
    });

    expect(result.subredesEscaneadas).toEqual(["192.168.1.0/29"]);
    expect(result.puerto).toBe(9100);
    expect(probedHttpIps.sort()).toEqual(["192.168.1.2", "192.168.1.3"]);
    expect(result.dispositivos).toEqual([
      {
        ip: "192.168.1.2",
        puerto: 9100,
        nombreDetectado: "TM-T20III",
        hostname: "epson-caja",
        fabricante: "EPSON",
        mac: "00:26:AB:12:34:56",
        modeloSugerido: "EPSON_TM_T20III",
        latenciaMs: 4,
        origen: "TCP_Y_MDNS",
        impresoraRegistradaId: null,
        impresoraRegistradaNombre: null,
      },
      {
        ip: "192.168.1.3",
        puerto: 9100,
        nombreDetectado: "Ribetec RT-420ME Web",
        hostname: null,
        fabricante: "WIZnet",
        mac: "00:08:DC:AA:BB:CC",
        modeloSugerido: "RIBETEC_RT420ME",
        latenciaMs: 8,
        origen: "TCP_RAW",
        impresoraRegistradaId: null,
        impresoraRegistradaNombre: null,
      },
    ]);
  });
});
