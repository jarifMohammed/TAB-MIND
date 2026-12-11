export type LogLevel = 'info' | 'warn' | 'error';

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

/**
 * Minimal structured logger for the extension shell.
 * Never logs tab URLs, page titles, or user browsing metadata.
 */
export function createLogger(scope: string): Logger {
  const prefix = `[TabMind:${scope}]`;

  return {
    info(message: string) {
      console.info(`${prefix} ${message}`);
    },
    warn(message: string) {
      console.warn(`${prefix} ${message}`);
    },
    error(message: string) {
      console.error(`${prefix} ${message}`);
    },
  };
}
