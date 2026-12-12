import { describe, expect, it, vi } from 'vitest';
import { APP_NAME, APP_VERSION, CURRENT_PHASE } from '../src/shared/constants.js';
import { createLogger } from '../src/shared/logger.js';

describe('shared extension helpers', () => {
  it('exports expected Phase 1 constants', () => {
    expect(APP_NAME).toBe('TabMind');
    expect(APP_VERSION).toBe('0.1.0');
    expect(CURRENT_PHASE).toContain('Phase 1');
  });

  it('prefixes log messages with TabMind scope', () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const logger = createLogger('TestScope');
    logger.info('started');
    logger.warn('warning');
    logger.error('failed');

    expect(infoSpy).toHaveBeenCalledWith('[TabMind:TestScope] started');
    expect(warnSpy).toHaveBeenCalledWith('[TabMind:TestScope] warning');
    expect(errorSpy).toHaveBeenCalledWith('[TabMind:TestScope] failed');

    vi.restoreAllMocks();
  });
});
