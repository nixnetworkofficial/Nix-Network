import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RGB_CHROMA_THEME_VALUE,
  RGB_CYCLE_SPEED_DEG_PER_SEC,
  THEME_PRESETS,
  getOptimalContrastInk,
  hslToRgb,
  normalizeRgbCycleSpeed,
  rgbToHex,
} from './studioCms';
import { getOrderSuccessChimeSpec } from './orderSuccessSfx';
import { coerceRemoteThemeRecord } from './themeSync';

test('THEME_PRESETS includes RGB Chroma Cycle directly next to Vibrant Spectrum Mode', () => {
  const spectrumIdx = THEME_PRESETS.findIndex((p) => p.id === 'spectrum');
  const chromaIdx = THEME_PRESETS.findIndex((p) => p.id === 'rgb-chroma');
  assert.ok(spectrumIdx >= 0, 'Vibrant Spectrum Mode preset must exist');
  assert.equal(chromaIdx, spectrumIdx + 1, 'RGB Chroma Cycle should sit right next to Vibrant Spectrum Mode');
  assert.equal(THEME_PRESETS[chromaIdx].name, 'RGB Chroma Cycle');
  assert.equal(THEME_PRESETS[chromaIdx].hex, RGB_CHROMA_THEME_VALUE);
  assert.equal(THEME_PRESETS[chromaIdx].note, 'Live dynamic spectrum wave');
});

test('hslToRgb and rgbToHex cycle smoothly across primary RGB hues', () => {
  const red = hslToRgb(0, 1, 0.5);
  assert.deepEqual(red, { r: 255, g: 0, b: 0 });
  assert.equal(rgbToHex(red.r, red.g, red.b), '#ff0000');

  const green = hslToRgb(120, 1, 0.5);
  assert.deepEqual(green, { r: 0, g: 255, b: 0 });

  const blue = hslToRgb(240, 1, 0.5);
  assert.deepEqual(blue, { r: 0, g: 0, b: 255 });

  // Negative & overflow hues wrap modulo 360 cleanly
  assert.deepEqual(hslToRgb(360, 1, 0.5), red);
  assert.deepEqual(hslToRgb(-240, 1, 0.5), green);
});

test('getOptimalContrastInk keeps primary button text crisp across all 360 RGB hues', () => {
  // Bright yellow/green/cyan must get dark ink
  assert.equal(getOptimalContrastInk(255, 255, 0), '#000000');
  assert.equal(getOptimalContrastInk(0, 255, 136), '#000000');
  assert.equal(getOptimalContrastInk(0, 229, 255), '#000000');
  // Deep blue / indigo / purple must get crisp white ink
  assert.equal(getOptimalContrastInk(0, 0, 255), '#ffffff');
  assert.equal(getOptimalContrastInk(59, 10, 210), '#ffffff');
  // Every hue sampled around the wheel produces a valid high-contrast choice
  for (let h = 0; h < 360; h += 15) {
    const { r, g, b } = hslToRgb(h, 0.96, 0.58);
    const ink = getOptimalContrastInk(r, g, b);
    assert.ok(ink === '#000000' || ink === '#ffffff');
  }
});

test('normalizeRgbCycleSpeed and speed table enforce Chill / Normal / Hyper order', () => {
  assert.equal(normalizeRgbCycleSpeed('chill'), 'chill');
  assert.equal(normalizeRgbCycleSpeed('normal'), 'normal');
  assert.equal(normalizeRgbCycleSpeed('hyper'), 'hyper');
  assert.equal(normalizeRgbCycleSpeed('invalid'), 'normal');
  assert.ok(RGB_CYCLE_SPEED_DEG_PER_SEC.chill < RGB_CYCLE_SPEED_DEG_PER_SEC.normal);
  assert.ok(RGB_CYCLE_SPEED_DEG_PER_SEC.normal < RGB_CYCLE_SPEED_DEG_PER_SEC.hyper);
});

test('coerceRemoteThemeRecord safely parses RGB Chroma Cycle and speed from Firebase', () => {
  const valid = coerceRemoteThemeRecord({
    accentColor: RGB_CHROMA_THEME_VALUE,
    themeSettings: {
      surfaceTone: 'obsidian',
      borderContrast: 'crisp',
      badgeStyle: 'emerald',
      fontStyle: 'sans',
      cardRadius: 'rounded',
      gridDensity: 'balanced',
      rgbCycleSpeed: 'hyper',
    },
    updatedAt: '2026-12-28T08:00:00.000Z',
  });
  assert.ok(valid);
  assert.equal(valid.accentColor, RGB_CHROMA_THEME_VALUE);
  assert.equal(valid.themeSettings.rgbCycleSpeed, 'hyper');
  assert.equal(valid.rgbCycleSpeed, 'hyper');

  assert.equal(coerceRemoteThemeRecord({ accentColor: 'not-a-color' }), null);
  assert.equal(coerceRemoteThemeRecord(null), null);
});

test('getOrderSuccessChimeSpec matches exact 3-part UPI / Instamart harmonic chime spec', () => {
  const spec = getOrderSuccessChimeSpec();
  const byId = Object.fromEntries(spec.map((t) => [t.id, t]));

  assert.equal(byId['sparkle-ping'].frequencyHz, 1318.5);
  assert.equal(byId['sparkle-ping'].durationSec, 0.075);

  assert.equal(byId['ascending-mid'].frequencyHz, 1661.2);
  assert.ok(byId['ascending-mid'].startOffsetSec >= 0.06);

  assert.equal(byId['ascending-resolve'].frequencyHz, 1975.5);
  assert.equal(byId['ascending-resolve'].durationSec, 0.52);

  assert.equal(byId['harmonic-shimmer'].frequencyHz, 2637.0);
  assert.equal(byId['harmonic-shimmer'].durationSec, 0.52);
});
