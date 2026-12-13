import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  execute: vi.fn(),
  initializeServer: vi.fn(async () => {}),
}));

vi.mock("@/lib/server-init", () => ({
  initializeServer: state.initializeServer,
}));

vi.mock("@/lib/db/provider", () => ({
  getDatabase: () => ({ execute: state.execute }),
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  beforeEach(() => {
    state.execute.mockReset();
    state.initializeServer.mockReset();
    state.initializeServer.mockResolvedValue(undefined);
  });

  it("mengembalikan 200 dengan status ok saat database bisa dihubungi", async () => {
    state.execute.mockResolvedValue([{ "?column?": 1 }]);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("ok");
    expect(typeof body.timestamp).toBe("string");
    expect(state.initializeServer).toHaveBeenCalledTimes(1);
    expect(state.execute).toHaveBeenCalledTimes(1);
  });

  it("mengembalikan 503 saat database tidak bisa dihubungi", async () => {
    state.execute.mockRejectedValue(new Error("connect ECONNREFUSED 127.0.0.1:5433"));

    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.status).toBe("error");
    expect(body.database).toBe("error");
    expect(body.message).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain("ECONNREFUSED");
  });

  it("mengembalikan 503 saat inisialisasi server gagal", async () => {
    state.initializeServer.mockRejectedValue(new Error("env belum lengkap"));

    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.status).toBe("error");
    expect(body.database).toBe("error");
  });
});
