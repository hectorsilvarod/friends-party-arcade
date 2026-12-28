import test from "node:test";
import assert from "node:assert/strict";
import { createArcadeServer } from "../server/index.mjs";

test("server serves public config, room relay, and blocks private files", async () => {
  const arcade = createArcadeServer({ port: 0, host: "127.0.0.1" });
  const info = await arcade.start();
  const baseUrl = `http://127.0.0.1:${info.port}`;

  try {
    // LAN info
    const lanRes = await fetch(`${baseUrl}/api/lan`);
    assert.equal(lanRes.status, 200);
    const lan = await lanRes.json();
    assert.ok(lan.address.startsWith("http://"));

    // Public config hides prompts
    const cfgRes = await fetch(`${baseUrl}/api/config/public`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.players.length, 5);
    assert.equal(cfg.prompts, undefined);

    // Static traversal blocked
    const leakRes = await fetch(`${baseUrl}/../friends.config.json`);
    assert.ok(leakRes.status === 403 || leakRes.status === 404);

    // Room create + phone sync + host sync + close
    const createRes = await fetch(`${baseUrl}/api/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const room = await createRes.json();
    assert.match(room.code, /^\d{4}$/);
    assert.ok(room.secret.length >= 32);

    const cid = "phone-test-client-123456";
    await fetch(`${baseUrl}/api/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: room.code, id: cid, input: { type: "claim_seat", seat: 0 } }),
    });

    const hostSync = await fetch(`${baseUrl}/api/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: room.code, secret: room.secret, views: { [cid]: { ok: true } } }),
    });
    const hostData = await hostSync.json();
    assert.equal(hostData.events.length, 1);
    assert.equal(hostData.events[0].input.type, "claim_seat");

    const phoneViewRes = await fetch(`${baseUrl}/api/sync`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: room.code, id: cid }),
    });
    const phoneData = await phoneViewRes.json();
    assert.deepEqual(phoneData.state, { ok: true });

    await fetch(`${baseUrl}/api/close`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: room.code, secret: room.secret }),
    });
  } finally {
    await arcade.stop();
  }
});
