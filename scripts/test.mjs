import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETLIST,
  GestureLoopRecorder,
  MasterClock,
  SetlistManager,
  radarPointToSpatial
} from '../src/core/suite-engine.js';
import { buildSfzDocument } from '../apps/tape/src/core/sayr-wave4-engine.js';

test('MasterClock: BPM clamp, intervalMs e Tap Tempo determinístico', () => {
  const ticks = [];
  const clock = new MasterClock(120, (t) => ticks.push(t));
  assert.equal(clock.intervalMs, 500);
  assert.equal(clock.setBpm(300), 220);
  assert.equal(clock.setBpm(10), 40);
  clock.tap(1000);
  const tapped = clock.tap(1500);
  assert.equal(tapped, 120);
  clock.stop();
  assert.equal(clock.playing, false);
});

test('GestureLoopRecorder: gravação e interpolação contínua em loop', () => {
  const rec = new GestureLoopRecorder();
  rec.startRecording(1000);
  rec.recordPoint(0.0, 0.2, 1000);
  rec.recordPoint(1.0, 0.8, 2000);
  assert.equal(rec.stopRecording(2000), true);
  assert.equal(rec.looping, true);
  const mid = rec.sampleAt(2500);
  assert.ok(mid && Math.abs(mid.x - 0.5) < 0.01 && Math.abs(mid.y - 0.5) < 0.01);
});

test('SetlistManager e Radar 3D: navegação circular, cenas custom e geometria espacial', () => {
  const sl = new SetlistManager(DEFAULT_SETLIST);
  assert.equal(sl.cues.length, 4);
  assert.equal(sl.step(1).id, 'tempestade-magnetica');
  assert.equal(sl.step(-1).id, 'alvorada-hijaz');
  sl.addCue({ name: '5. Final', bpm: 92, macroX: 0.3, macroY: 0.7 });
  assert.equal(sl.cues.length, 5);

  const front = radarPointToSpatial(0, -0.5);
  assert.equal(front.azimuthDeg, 0);
  assert.ok(front.distance >= 0.6 && front.distance <= 5.0);

  const right = radarPointToSpatial(1, 0);
  assert.equal(right.azimuthDeg, 90);
});

test('Wave 4 SFZ generator: gera definição SFZ válida pronta para DAW', () => {
  const sfz = buildSfzDocument({ sampleFileName: 'sayr-tape-hijaz.wav', presetName: 'Hijaz Canon', rootNote: 62 });
  assert.ok(sfz.includes('sample=sayr-tape-hijaz.wav'));
  assert.ok(sfz.includes('pitch_keycenter=62'));
  assert.ok(sfz.includes('<region>'));
});
