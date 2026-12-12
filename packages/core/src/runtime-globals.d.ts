/**
 * Minimal runtime-neutral WHATWG globals available in browsers, service workers, and Node.js.
 * Intentionally excludes DOM (window/document) and Chrome Extension APIs to preserve core isolation.
 */
declare class URLSearchParams {
  constructor(init?: string);
  append(name: string, value: string): void;
  entries(): IterableIterator<[string, string]>;
  toString(): string;
}

declare class URL {
  constructor(url: string, base?: string | URL);
  readonly protocol: string;
  readonly hostname: string;
  port: string;
  readonly pathname: string;
  readonly search: string;
  readonly searchParams: URLSearchParams;
  readonly hash: string;
  href: string;
  toString(): string;
}

declare type CoreTimerHandle = { readonly __coreTimerBrand: unique symbol };

declare function setTimeout(callback: () => void, ms?: number): CoreTimerHandle;
declare function clearTimeout(timeoutId: CoreTimerHandle): void;
