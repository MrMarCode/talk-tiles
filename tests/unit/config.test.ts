import { describe, expect, it } from 'vitest';
import { normalizeIcon, normalizeSettings, validateConfig } from '../../src/lib/config';
import { DEFAULT_SETTINGS, getDefaultPackage } from '../../src/lib/defaults';
import { validatePackage } from '../../src/lib/package';

const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';

describe('getDefaultPackage', () => {

   it('passes its own validation without warnings or changes', () => {
      const result = validatePackage(getDefaultPackage());
      expect(result.ok && [result.warnings, result.package]).toEqual([[], getDefaultPackage()]);
   });

   it('gives every default tile a bundled pictogram', () => {
      const config = getDefaultPackage();
      const tiles = [...config.core, ...config.categories.flatMap((cat) => cat.tiles)];
      const isBundled = (kind?: string) => (kind === 'arasaac') || (kind === 'custom');
      expect(tiles.filter((tile) => !isBundled(tile.icon?.kind)).map((tile) => tile.label)).toEqual([]);
   });

   it('uses a 5 x 4 grid', () => {
      expect([DEFAULT_SETTINGS.cols, DEFAULT_SETTINGS.rows]).toEqual([5, 4]);
   });

   it('returns a new object on each call', () => {
      const first = getDefaultPackage();
      first.categories[0].label = 'changed';
      first.sentences.push('changed');
      expect([getDefaultPackage().categories[0].label, getDefaultPackage().sentences.includes('changed')]).toEqual(['Yes / No', false]);
   });

});

describe('validateConfig (old version 1 files)', () => {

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
      expect(result.ok && result.config.core.length).toBe(getDefaultPackage().core.length);
   });

   it('removes control characters and trims labels', () => {
      const result = validateConfig({ categories: [{ label: ' Fo\u0000od ', tiles: [] }] });
      expect(result.ok && result.config.categories[0].label).toBe('Fo od');
   });

});

describe('normalizeIcon', () => {

   it('keeps a custom picture name', () => {
      expect(normalizeIcon({ kind: 'custom', name: 'pray' })).toEqual({ kind: 'custom', name: 'pray' });
   });

   it('drops a custom name that could leave the picture folder', () => {
      expect(normalizeIcon({ kind: 'custom', name: '../secret' })).toBeNull();
   });

   it('keeps a bundled pictogram id', () => {
      expect(normalizeIcon({ kind: 'arasaac', id: 2349 })).toEqual({ kind: 'arasaac', id: 2349 });
   });

   it('keeps an inline PNG data URL', () => {
      expect(normalizeIcon({ kind: 'image', src: PNG_DATA_URL })).toEqual({ kind: 'image', src: PNG_DATA_URL });
   });

   it('keeps a stored asset id', () => {
      const id = 'a'.repeat(64);
      expect(normalizeIcon({ kind: 'asset', id })).toEqual({ kind: 'asset', id });
   });

   it('rejects an asset id that is not a SHA-256 hash', () => {
      expect(normalizeIcon({ kind: 'asset', id: '../x' })).toBeNull();
   });

   it('reads the short forms of the bundled JSON files', () => {
      expect([normalizeIcon(2349), normalizeIcon('pray')]).toEqual([{ kind: 'arasaac', id: 2349 }, { kind: 'custom', name: 'pray' }]);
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
