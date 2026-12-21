import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SETLIST,
  GestureLoopRecorder,
  MasterClock,
  SetlistManager,
  radarPointToSpatial
} from '../src/core/suite-engine.js';
import { DREAM_LANGS, DREAM_THEMES, getLangPack } from '../src/core/dream-i18n.js';
import {
  DreamPackVault,
  buildSuiteSayrPack,
  parseSuiteSayrPack,
  sanitizeUntrustedJson
} from '../src/core/dream-pack-vault.js';
import {
  SCALA_PRESETS,
  buildFrequencyTable,
  exportScalaScl,
  exportSharedScalaJson,
  parseScalaKbm,
  parseScalaScl,
  parseSharedScalaJson
} from '../src/core/scala-tuning-engine.js';
import { decodeBleMidiPacket } from '../src/core/ble-midi-bridge.js';
import { SuiteSessionRecorder } from '../src/core/suite-session-recorder.js';
import { WorkletClockBridge } from '../src/core/worklet-clock-bridge.js';
import { buildSfzDocument, quantizeFreqToScalaTable } from '../apps/tape/src/core/sayr-wave4-engine.js';
import { NativeDawBridge, buildOscMessage, detectNativeHost } from '../src/core/native-daw-bridge.js';
import { ONBOARDING_PROFILES, filterCommands, parseParametricCommand } from '../src/core/command-palette.js';
import { DreamWasmBridge } from '../src/core/dream-wasm-bridge.js';
import { SuitePatchbayModel } from '../src/core/visual-patchbay.js';
import { SuiteAudioMasterBus, shapeMacroCurve } from '../src/core/suite-audio-master.js';
import { MasterSpectrumRenderer } from '../src/ui/master-spectrum-gl.js';
import { INSTRUMENT_PALETTES, KineticStageFX } from '../src/ui/kinetic-stage-fx.js';

test('MasterClock & WorkletClockBridge: BPM clamp, Tap Tempo e fallback determinístico', () => {
  const ticks = [];
  const clock = new MasterClock(120, (t) => ticks.push(t));
  assert.equal(clock.intervalMs, 500);
  assert.equal(clock.setBpm(300), 220);
  assert.equal(clock.setBpm(10), 40);
  clock.tap(1000);
  assert.equal(clock.tap(1500), 120);
  clock.stop();

  const bridge = new WorkletClockBridge(110);
  assert.equal(bridge.setBpm(140), 140);
  bridge.stop();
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
  assert.equal(radarPointToSpatial(1, 0).azimuthDeg, 90);
});

test('Wave 4 SFZ generator: gera definição SFZ válida pronta para DAW', () => {
  const sfz = buildSfzDocument({ sampleFileName: 'sayr-tape-hijaz.wav', presetName: 'Hijaz Canon', rootNote: 62 });
  assert.ok(sfz.includes('sample=sayr-tape-hijaz.wav'));
  assert.ok(sfz.includes('pitch_keycenter=62'));
  assert.ok(sfz.includes('<region>'));
});

test('Dream i18n & Observatório Puro: 6 temas exclusivos Dream (4 dark + 2 light) e 6 idiomas (incluindo Árabe RTL)', () => {
  assert.equal(DREAM_THEMES.length, 6);
  assert.equal(DREAM_THEMES[0].id, 'abyssal_dichroic');
  assert.equal(DREAM_THEMES.filter((t) => t.mode === 'light').length, 2);
  assert.equal(Object.keys(DREAM_LANGS).length, 6);
  assert.equal(getLangPack('ar').dir, 'rtl');
  assert.equal(getLangPack('pt').dir, 'ltr');
});

test('DreamPackVault & .sayrpack/v3: round-trip e proteção anti-prototype-pollution', () => {
  const dirty = JSON.parse('{"schema":"sayrpack/v3","studio":{"bpm":112},"__proto__":{"polluted":true},"constructor":{"bad":1}}');
  const clean = sanitizeUntrustedJson(dirty);
  assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
  assert.equal(({}).polluted, undefined);

  const pack = buildSuiteSayrPack({ name: 'Teste', bpm: 118, macroX: 0.4, macroY: 0.6, setlist: DEFAULT_SETLIST });
  const parsed = parseSuiteSayrPack(JSON.stringify(pack));
  assert.equal(parsed.schema, 'sayrpack/v3');
  assert.equal(parsed.studio.bpm, 118);

  const vault = new DreamPackVault(null);
  const entry = vault.addPack(parsed);
  assert.equal(vault.items.length, 1);
  assert.equal(vault.getPack(entry.id).name, 'Teste');
  vault.removePack(entry.id);
  assert.equal(vault.items.length, 0);
});

test('Scala (.scl / .kbm): parser de razões + cents, tabela 128 notas e round-trip', () => {
  const sclText = [
    '! hijaz-test.scl',
    'Hijaz Test',
    '7',
    '!',
    '16/15',
    '5/4',
    '4/3',
    '3/2',
    '8/5',
    '16/9',
    '2/1'
  ].join('\n');
  const parsed = parseScalaScl(sclText);
  assert.equal(parsed.cents.length, 7);
  assert.ok(Math.abs(parsed.cents[3] - 701.955) < 0.05);

  const kbm = parseScalaKbm('7\n0\n127\n60\n69\n432.0\n7');
  assert.equal(kbm.referenceHz, 432);
  const table = buildFrequencyTable(parsed, kbm);
  assert.equal(table.length, 128);
  assert.ok(Math.abs(table[69] - 432) < 0.01);

  const exported = exportScalaScl(SCALA_PRESETS['24-tet']);
  const reparsed = parseScalaScl(exported);
  assert.equal(reparsed.cents.length, 24);
});

test('BLE MIDI Decoder e SuiteSessionRecorder: decodificação GATT e timeline gravável', () => {
  const evs = decodeBleMidiPacket(new Uint8Array([0x80, 0x80, 0x90, 0x3c, 0x64]));
  assert.equal(evs.length, 1);
  assert.equal(evs[0].kind, 'noteon');
  assert.equal(evs[0].note, 60);

  const rec = new SuiteSessionRecorder();
  rec.startRecording(1000);
  rec.recordEvent('macro', { x: 0.3, y: 0.7 }, 1150);
  rec.recordEvent('clock', { bpm: 124 }, 1400);
  assert.equal(rec.stopRecording(), 2);
  const exported = rec.exportSession('Sessão Teste');
  assert.equal(exported.schema, 'sayrsession/v1');
  assert.equal(exported.durationMs, 400);
  assert.equal(exported.events.length, 2);
});

test('NativeDawBridge: detecção de host, OSC 1.0, Ableton Link e MTS-ESP', async () => {
  const host = detectNativeHost(null);
  assert.equal(host.runtime, 'headless');
  const pkt = buildOscMessage('sayr/macro/xy', [0.5, 0.8]);
  assert.equal(pkt.address, '/sayr/macro/xy');
  assert.equal(pkt.protocol, 'osc/1.0');

  const bridge = new NativeDawBridge(null);
  const res = await bridge.syncAbletonLink(120, true);
  assert.equal(res.transport, 'web-queue');
  assert.equal(res.packet.address, '/sayr/link/state');
  const mts = await bridge.pushMtsEspTable('24-TET', new Array(128).fill(440));
  assert.equal(mts.packet.args[1], 128);
});

test('Scala DSP Quantizer, Rust Tauri FFI & C++20 AUv3/WASM Kernel', () => {
  const table = buildFrequencyTable(SCALA_PRESETS['hijaz-just']);
  const q = quantizeFreqToScalaTable(442.5, table);
  assert.ok(table.includes(q));
  assert.ok(Math.abs(q - 440) < 15);

  const rustSrc = fs.readFileSync(new URL('../desktop/src-tauri/src/lib.rs', import.meta.url), 'utf8');
  assert.ok(rustSrc.includes('list_audio_midi_devices'));
  assert.ok(rustSrc.includes('sync_tuning_mts_esp'));
  assert.ok(rustSrc.includes('dream_dsp_status'));

  const cppKernel = fs.readFileSync(new URL('../native/auv3/SayrDreamDSPKernel.hpp', import.meta.url), 'utf8');
  assert.ok(cppKernel.includes('class SayrDreamDSPKernel'));
  assert.ok(cppKernel.includes('loadScalaTable'));
  assert.ok(cppKernel.includes('ModalResonatorBank'));
});

test('Command Palette (⌘K), 3 Perfis de Onboarding e DreamWasmBridge fallback', async () => {
  assert.equal(ONBOARDING_PROFILES.length, 3);
  const cmds = ONBOARDING_PROFILES.map((p) => ({ title: p.title, subtitle: p.subtitle, keywords: p.keywords, category: 'Perfil' }));
  const hits = filterCommands(cmds, 'hijaz oud');
  assert.equal(hits.length, 1);
  assert.ok(hits[0].title.includes('Oudista'));

  const wasm = new DreamWasmBridge();
  const st = await wasm.init(async (url) => {
    assert.ok(url.includes('manifest.json'), 'Deve consultar manifest.json antes do binário .wasm');
    return { ok: true, json: async () => ({ wasmBuilt: false }) };
  });
  assert.equal(st.mode, 'audioworklet-fallback');
  assert.equal(st.wasmActive, false);
});

test('v2.6.1–v3.5.0 Hardening & Observatório Puro: importSession, 6 temas Observatório, scalaPreset e Tauri loopback + build.rs', () => {
  assert.ok(DREAM_THEMES.some((t) => t.id === 'solar_caustic'));
  assert.ok(DREAM_THEMES.some((t) => t.id === 'opal_mist'));
  assert.ok(!DREAM_THEMES.some((t) => t.id === 'damascus_oud'));

  const pack = buildSuiteSayrPack({ name: 'Maqam', bpm: 92, scalaPreset: 'hijaz-just' });
  assert.equal(pack.studio.scalaPreset, 'hijaz-just');

  const rec = new SuiteSessionRecorder();
  const count = rec.importSession(JSON.stringify({
    schema: 'sayrsession/v1',
    events: [{ tMs: 0, type: 'clock', payload: { bpm: 96 } }, { tMs: 250, type: 'macro', payload: { x: 0.4, y: 0.6 } }]
  }));
  assert.equal(count, 2);

  const rustSrc = fs.readFileSync(new URL('../desktop/src-tauri/src/lib.rs', import.meta.url), 'utf8');
  assert.ok(rustSrc.includes('fn is_loopback_target'));
  assert.ok(fs.existsSync(new URL('../desktop/src-tauri/build.rs', import.meta.url)));
});

test('v3.0.0 Cockpit: ⌘K v2 Paramétrico, Patchbay Visual SVG, Audio Master Bus e Espectro WebGL2', () => {
  const pBpm = parseParametricCommand('bpm 112');
  assert.equal(pBpm.kind, 'bpm');
  assert.equal(pBpm.value, 112);
  assert.equal(parseParametricCommand('cue 2').value, 1);
  assert.equal(parseParametricCommand('3d on').value, true);
  assert.equal(parseParametricCommand('layout 4').value, 'quad');
  assert.equal(parseParametricCommand('rack patch').value, 'patch');

  const pb = new SuitePatchbayModel();
  assert.ok(pb.snapshot().length >= 3);
  assert.equal(pb.toggleRoute('live-in', 'master-bus', 0.9), true);
  assert.ok(pb.cycleGain('live-in', 'master-bus') > 0);
  assert.equal(pb.applyPreset('liveOud'), true);

  assert.equal(shapeMacroCurve(0.5, 'exp'), 0.25);
  assert.equal(shapeMacroCurve(0.5, 'scurve'), 0.5);
  const bus = new SuiteAudioMasterBus();
  bus.pulseActivity(0.8);
  const bins = bus.sampleSpectrum(1.0);
  assert.equal(bins.length, 128);

  const gl = new MasterSpectrumRenderer(null);
  assert.equal(gl.backend, 'none');
  gl.setScaleDegrees(24);
  assert.equal(gl.scaleDegrees, 24);
});

test('v3.4.0 Observatório Cinético (D1–D4): paletas por instrumento, KineticStageFX, WebGL2 accent e SSOT Observatory', () => {
  assert.equal(Object.keys(INSTRUMENT_PALETTES).length, 4);
  assert.equal(INSTRUMENT_PALETTES.kinetix.hex, '#36f5e1');
  assert.equal(INSTRUMENT_PALETTES.optic.hex, '#ff4f8b');

  const fakeRoot = { style: { vars: {}, setProperty(k, v) { this.vars[k] = v; } } };
  const fx = new KineticStageFX(fakeRoot);
  fx.ingestMeter({ lufs: -12, truePeak: 0.85, limiterActive: true });
  fx.pulseBeat(1);
  const snap = fx.step(1.5);
  assert.ok(snap.energy > 0);
  assert.ok(fakeRoot.style.vars['--audio-energy']);
  assert.ok(fakeRoot.style.vars['--standby-breath']);

  const gl = new MasterSpectrumRenderer(null);
  gl.setAccent(INSTRUMENT_PALETTES.body.rgb, INSTRUMENT_PALETTES.body.hex);
  assert.equal(gl.accentHex, '#b47cff');

  const wave4 = fs.readFileSync(new URL('../apps/tape/src/core/sayr-wave4-engine.js', import.meta.url), 'utf8');
  assert.ok(wave4.includes('dreamObservatory'));

  for (const app of ['tape', 'kinetix', 'body', 'optic']) {
    const css = fs.readFileSync(new URL(`../apps/${app}/src/styles.css`, import.meta.url), 'utf8');
    assert.ok(css.includes('abyssal_dichroic'), `${app}/src/styles.css deve definir temas Observatório`);
    assert.ok(css.includes('in-dream-suite'), `${app}/src/styles.css deve suportar modo embutido`);
    assert.ok(!css.includes('damascus_oud'), `${app}/src/styles.css não deve conter temas legados do Labs`);
  }
});

test('v3.6.0 Sanitização & Compartimentação Observatório: Rail 2D, Câmara Slide-Over, Estúdio Retrátil e Optic Transform Drawer', () => {
  const suiteHtml = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(suiteHtml.includes('id="suite-rail"'));
  assert.ok(suiteHtml.includes('id="btn-rail-toggle"'));
  assert.ok(suiteHtml.includes('id="suite-chamber-drawer"'));
  assert.ok(suiteHtml.includes('id="chamber-theme-grid"'));

  const opticHtml = fs.readFileSync(new URL('../apps/optic/index.html', import.meta.url), 'utf8');
  assert.ok(opticHtml.includes('id="drawer-optic-transform"'));
  assert.ok(opticHtml.includes('data-drawer-toggle="drawer-optic-transform"'));

  const bodyHtml = fs.readFileSync(new URL('../apps/body/index.html', import.meta.url), 'utf8');
  assert.ok(bodyHtml.includes('data-collapsed="true"'));

  for (const app of ['tape', 'kinetix', 'body', 'optic']) {
    const css = fs.readFileSync(new URL(`../apps/${app}/src/styles.css`, import.meta.url), 'utf8');
    const shell = fs.readFileSync(new URL(`../apps/${app}/src/ui/sayr-shell.js`, import.meta.url), 'utf8');
    assert.ok(css.includes('studio-bar-open'), `${app}/src/styles.css deve compartimentar sayr-studio-bar`);
    assert.ok(shell.includes('btn-studio-bar-toggle'), `${app}/src/ui/sayr-shell.js deve oferecer toggle ✦ Estúdio`);
  }
});

test('v3.7.0 Interop Labs (.sayrpack/v3 + shared-scala.json), Áudio Real Same-Origin, WASM DSP Real e ADR-002', async () => {
  const labsPack = JSON.stringify({
    schema: 'sayrpack/v3',
    schemaVersion: 'sayrpack/2.0',
    studio: 'oud',
    bpm: 96,
    maqam: { id: 'hijaz', name: 'Hijaz' },
    iqa: { id: 'maqsum', bpm: 96 }
  });
  const parsedLabs = parseSuiteSayrPack(labsPack);
  assert.equal(parsedLabs.studio.bpm, 96);
  assert.equal(parsedLabs.studio.scalaPreset, 'hijaz-just');
  assert.equal(parsedLabs.labsOrigin.studio, 'oud');
  assert.throws(() => parseSuiteSayrPack('a'.repeat(530000)), /excede o limite/);

  const sharedJson = exportSharedScalaJson([SCALA_PRESETS['hijaz-just'], SCALA_PRESETS['24-tet']]);
  const sharedParsed = parseSharedScalaJson(sharedJson);
  assert.equal(sharedParsed.length, 2);
  assert.equal(sharedParsed[0].scale.cents.length, 7);
  assert.equal(sharedParsed[1].scale.cents.length, 24);

  const manifestText = fs.readFileSync(new URL('../assets/wasm/manifest.json', import.meta.url), 'utf8');
  const wasmBytes = fs.readFileSync(new URL('../assets/wasm/sayr-dream-dsp.wasm', import.meta.url));
  const wasm = new DreamWasmBridge();
  const st = await wasm.init(async (url) => {
    if (url.includes('manifest.json')) return { ok: true, json: async () => JSON.parse(manifestText) };
    return { ok: true, arrayBuffer: async () => wasmBytes.buffer.slice(wasmBytes.byteOffset, wasmBytes.byteOffset + wasmBytes.byteLength) };
  });
  assert.equal(st.wasmActive, true);
  assert.equal(wasm.abiVersion(), 1);
  assert.ok(Math.abs(wasm.peakLimit(2.0, 0.96) - 0.96) < 1e-5);
  assert.ok(Math.abs(wasm.softClip(1.0, 1.0) - 0.5) < 1e-5);
  assert.ok(Math.abs(wasm.onePoleLp(1.0, 0.0, 0.25) - 0.25) < 1e-5);
  assert.ok(Math.abs(wasm.mixGain(0.2, 0.8, 0.5) - 0.5) < 1e-5);

  const bus = new SuiteAudioMasterBus();
  assert.equal(bus.registerEngineOutput('sayr-tape', { stream: null }), true);
  assert.equal(bus.applyPatchbayRoutes([{ from: 'tape-out', to: 'master-bus', gain: 0.75 }]), 1);
  assert.equal(bus.getBusStatus().connectedCount, 1);

  const adr = fs.readFileSync(new URL('../docs/ADR-002-NATIVE-STRATEGY.md', import.meta.url), 'utf8');
  assert.ok(adr.includes('ADR-002'));
  assert.ok(adr.includes('SayrTapeAUv3'));
  assert.ok(adr.includes('group.labs.sayraudio.studio.shared'));
});
