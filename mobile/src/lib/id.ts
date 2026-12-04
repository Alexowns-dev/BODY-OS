/**
 * UUID-Erzeugung. Standard: Web-Crypto (Node, Browser). Auf iPhone/Android wird beim
 * App-Start expo-crypto eingesetzt (siehe app/_layout.tsx).
 */
let generator: () => string = () => globalThis.crypto.randomUUID();

export function setIdGenerator(fn: () => string): void {
  generator = fn;
}

export function newId(): string {
  return generator();
}

export function nowIso(): string {
  return new Date().toISOString();
}
