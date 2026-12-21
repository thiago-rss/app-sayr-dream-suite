import test from 'node:test';
import assert from 'node:assert/strict';
import { MidiMpeBus } from '../src/core/midi-mpe-bus.js';
import { KinetixPhysicsEngine } from '../src/dsp/physics-engine.js';
import { KINETIX_DEMO_PRESETS, applyTransferCurve } from '../src/dsp/kinetix-demo-presets.js';

test('midi-mpe-bus: Lower Zone, Pitch Bend 14-bit, throttling, Panic CC123 e fallback', async () => {
  const sent = [];
  const bus = new MidiMpeBus({ throttleHz: 50, onFallbackMessage: (m, b) => sent.push({ m, b }) });
  assert.equal((await bus.init({})).available, false);
  const rpn = bus.configureLowerZone(14);
  assert.deepEqual(rpn[2], [0xb0, 6, 14]);
  assert.equal(bus.sendNoteOn('v1', 60, 0.8).channel, 2);
  assert.equal(bus.sendPitchBend('v1', 0, 1000).bend14, 8192);
  assert.equal(bus.sendPitchBend('v1', 0.5, 1005), null);
  assert.equal(bus.sendPitchBend('v1', 1.0, 1030).bend14, 16383);
  const panicMsgs = bus.sendAllNotesOff();
  assert.equal(panicMsgs.length, 16);
  assert.deepEqual(panicMsgs[0], [0xb0, 123, 0]);
  assert.ok(sent.length >= 4);
});

test('physics-engine & presets: integrador, impulso, zonas editáveis e curvas de transferência', () => {
  assert.equal(applyTransferCurve(0.5, 'exp'), 0.25);
  assert.equal(applyTransferCurve(0.25, 'invert'), 0.75);
  assert.equal(applyTransferCurve(0.5, 'bipolar'), 0);
  assert.ok(Object.keys(KINETIX_DEMO_PRESETS).length >= 3);

  const eng = new KinetixPhysicsEngine();
  const initialCount = eng.zones.length;
  eng.addZone(0.1, 0.1, 5, 0.15);
  assert.equal(eng.zones.length, initialCount + 1);
  const removed = eng.removeZoneNear(0.1, 0.1);
  assert.ok(removed && eng.zones.length === initialCount);

  for (const scene of ['pendulum', 'orbit', 'particles']) {
    eng.resetScene(scene);
    eng.applyImpulse(1.0);
    let last = null;
    for (let i = 0; i < 300; i++) last = eng.step(1 / 60);
    assert.ok(last.points.length >= 2);
    for (const v of Object.values(last.metrics)) {
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1);
    }
  }
});
