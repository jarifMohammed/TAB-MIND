import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface ChromeManifestV3 {
  manifest_version: number;
  name: string;
  version: string;
  description?: string;
  icons?: Record<string, string>;
  action?: {
    default_title?: string;
    default_popup?: string;
    default_icon?: Record<string, string>;
  };
  background?: {
    service_worker: string;
    type?: string;
  };
  permissions?: string[];
}

const publicDir = resolve(import.meta.dirname, '../public');
const manifestPath = resolve(publicDir, 'manifest.json');

describe('Chrome Extension Manifest V3', () => {
  const raw = readFileSync(manifestPath, 'utf-8');
  const manifest = JSON.parse(raw) as ChromeManifestV3;

  it('uses manifest_version 3 with required metadata', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.name).toBe('TabMind');
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(manifest.description).toBeTruthy();
  });

  it('configures popup action and ES module service worker', () => {
    expect(manifest.action?.default_popup).toBe('popup.html');
    expect(manifest.background?.service_worker).toBe('background/service-worker.js');
    expect(manifest.background?.type).toBe('module');
  });

  it('references existing PNG icon assets', () => {
    const iconPaths = Object.values(manifest.icons ?? {});
    expect(iconPaths.length).toBeGreaterThan(0);

    for (const relPath of iconPaths) {
      const fullPath = resolve(publicDir, relPath);
      expect(existsSync(fullPath)).toBe(true);
      const header = readFileSync(fullPath).subarray(0, 8);
      // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
      expect(Array.from(header)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    }
  });

  it('requests required v0.2 permissions (tabs, storage, tabGroups, scripting, offscreen)', () => {
    expect(manifest.permissions ?? []).toEqual([
      'tabs',
      'storage',
      'tabGroups',
      'scripting',
      'offscreen',
    ]);
  });
});
