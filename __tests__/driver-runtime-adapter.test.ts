/** @jest-environment node */
import fs from "fs";
import path from "path";
import { MongoClient } from "mongodb";

describe("the database driver can describe itself to the test database", () => {
  it("is wired into the Jest setup files", () => {
    const config = fs.readFileSync(path.join(process.cwd(), "jest.config.js"), "utf8");
    expect(config).toContain("test-support/driver-runtime-adapter.cjs");
  });

  it("builds a handshake that names the driver, the platform and the operating system", async () => {
    const client = new MongoClient("mongodb://127.0.0.1:1/handshake-check");
    const metadata = (await (client.options as unknown as { metadata: Promise<Record<string, unknown>> }).metadata) as {
      driver?: { name?: string; version?: string };
      platform?: string;
      os?: { type?: string };
    };
    expect(metadata.driver?.name).toContain("nodejs");
    expect(metadata.driver?.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(metadata.platform).toContain("Node.js");
    expect(typeof metadata.os?.type).toBe("string");
  });

  it("keeps an adapter the caller supplies", async () => {
    const os = { ...jest.requireActual<typeof import("os")>("os"), type: () => "ProbeOS" };
    const client = new MongoClient("mongodb://127.0.0.1:1/handshake-check", {
      runtimeAdapters: { os },
    } as never);
    const metadata = (await (client.options as unknown as { metadata: Promise<{ os?: { type?: string } }> }).metadata);
    expect(metadata.os?.type).toBe("ProbeOS");
  });
});
