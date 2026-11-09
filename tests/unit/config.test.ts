import { describe, expect, it } from 'vitest';
import { normalizeIcon, normalizeSettings, parseConfigJson, serializeConfig, validateConfig } from '../../src/lib/config';
import { DEFAULT_SETTINGS, getDefaultConfig } from '../../src/lib/defaults';

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';

describe('getDefaultConfig', () => {

   it('passes its own validation without warnings', () => {
      const result = validateConfig(getDefaultConfig());
      expect(result.ok && result.warnings).toEqual([]);
   });

   it('gives every default tile a bundled pictogram', () => {
      const config = getDefaultConfig();
      const tiles = [...config.core, ...config.categories.flatMap((cat) => cat.tiles)];
      expect(tiles.filter((tile) => tile.icon?.kind !== 'arasaac').map((tile) => tile.label)).toEqual([]);
   });

   it('uses a 5 x 4 grid', () => {
      expect([DEFAULT_SETTINGS.cols, DEFAULT_SETTINGS.rows]).toEqual([5, 4]);
   });

   it('returns a new object on each call', () => {
      const first = getDefaultConfig();
      first.categories[0].label = 'changed';
      expect(getDefaultConfig().categories[0].label).not.toBe('changed');
   });

});

describe('validateConfig', () => {

   it('rejects a non-object', () => {
      expect(validateConfig([]).ok).toBe(false);
   });

   it('rejects a config without a categories list', () => {
      expect(validateConfig({ settings: {} }).ok).toBe(false);
   });

   it('rejects an unknown version', () => {
      expect(validateConfig({ version: 2, categories: [] }).ok).toBe(false);
   });

   it('drops a tile without a label and reports it', () => {
      const result = validateConfig({
         categories: [{ id: 'c', label: 'Food', tiles: [{ label: 'tea' }, { emoji: 'x' }] }],
      });
      expect(result.ok && [result.config.categories[0].tiles.length, result.warnings.length]).toEqual([1, 1]);
   });

   it('makes duplicate ids unique', () => {
      const result = validateConfig({
         categories: [{ id: 'a', label: 'A', tiles: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }],
      });
      const ids = result.ok ? [result.config.categories[0].id, ...result.config.categories[0].tiles.map((t) => t.id)] : [];
      expect(new Set(ids).size).toBe(3);
   });

   it('drops speak text that equals the label', () => {
      const result = validateConfig({ categories: [{ label: 'A', tiles: [{ label: 'tea', speak: 'tea' }] }] });
      expect(result.ok && result.config.categories[0].tiles[0]).not.toHaveProperty('speak');
   });

   it('replaces an unknown category color with gray', () => {
      const result = validateConfig({ categories: [{ label: 'A', color: 'chartreuse', tiles: [] }] });
      expect(result.ok && result.config.categories[0].color).toBe('gray');
   });

   it('clamps a category grid override', () => {
      const result = validateConfig({ categories: [{ label: 'A', grid: { cols: 1, rows: 99 }, tiles: [] }] });
      expect(result.ok && result.config.categories[0].grid).toEqual({ cols: 2, rows: 6 });
   });

   it('uses the default core row when the file has none', () => {
      const result = validateConfig({ categories: [] });
      expect(result.ok && result.config.core.length).toBe(getDefaultConfig().core.length);
   });

   it('removes control characters and trims labels', () => {
      const result = validateConfig({ categories: [{ label: ' Fo\u0000od ', tiles: [] }] });
      expect(result.ok && result.config.categories[0].label).toBe('Fo od');
   });

});

describe('normalizeIcon', () => {

   it('keeps a bundled pictogram id', () => {
      expect(normalizeIcon({ kind: 'arasaac', id: 2349 })).toEqual({ kind: 'arasaac', id: 2349 });
   });

   it('keeps an inline PNG data URL', () => {
      expect(normalizeIcon({ kind: 'image', src: PNG_DATA_URL })).toEqual({ kind: 'image', src: PNG_DATA_URL });
   });

   it('rejects a remote URL, so the app never loads from the network', () => {
      expect(normalizeIcon({ kind: 'image', src: 'https://example.org/a.png' })).toBeNull();
   });

   it('rejects an SVG data URL', () => {
      expect(normalizeIcon({ kind: 'image', src: 'data:image/svg+xml;base64,PHN2Zz4=' })).toBeNull();
   });

   it('rejects a non-integer pictogram id', () => {
      expect(normalizeIcon({ kind: 'arasaac', id: '12' })).toBeNull();
   });

});

describe('normalizeSettings', () => {

   it('fills missing settings with defaults', () => {
      expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS);
   });

   it('clamps out-of-range values', () => {
      const settings = normalizeSettings({ scale: 10, cols: 20, rows: 0, rate: 9, tapGuardMs: -5 });
      expect([settings.scale, settings.cols, settings.rows, settings.rate, settings.tapGuardMs]).toEqual([2, 8, 2, 2, 0]);
   });

   it('ignores wrong types', () => {
      const settings = normalizeSettings({ speakOnTap: 'yes', voiceURI: 42 });
      expect([settings.speakOnTap, settings.voiceURI]).toEqual([false, null]);
   });

});

describe('parseConfigJson', () => {

   it('round-trips an exported config', () => {
      const config = getDefaultConfig();
      config.settings.cols = 3;
      const result = parseConfigJson(serializeConfig(config));
      expect(result.ok && result.config).toEqual(config);
   });

   it('rejects text that is not JSON', () => {
      const result = parseConfigJson('not json');
      expect(!result.ok && result.errors).toEqual(['The file is not valid JSON.']);
   });

});
