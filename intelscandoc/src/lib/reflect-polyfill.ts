// Minimal Reflect metadata polyfill (no imports, must stay dependency-free).
// The WebAuthn server lib pulls in tsyringe, which throws at module init when
// Reflect.getMetadata is missing. The `reflect-metadata` package gets merged by the
// bundler into a chunk that evaluates after tsyringe, so we install this inline
// before the server entry is dynamically imported.
type Store = Map<PropertyKey | undefined, Map<unknown, unknown>>;

export function installReflectMetadata() {
  const R = Reflect as unknown as Record<string, unknown>;
  if (typeof R["getMetadata"] === "function") return;
  const stores = new WeakMap<object, Store>();

  const own = (target: object, prop: PropertyKey | undefined, create: boolean) => {
    let s = stores.get(target);
    if (!s) {
      if (!create) return undefined;
      s = new Map();
      stores.set(target, s);
    }
    let m = s.get(prop);
    if (!m && create) {
      m = new Map();
      s.set(prop, m);
    }
    return m;
  };

  const defineMetadata = (key: unknown, value: unknown, target: object, prop?: PropertyKey) => {
    own(target, prop, true)!.set(key, value);
  };
  const getOwnMetadata = (key: unknown, target: object, prop?: PropertyKey) => own(target, prop, false)?.get(key);
  const hasOwnMetadata = (key: unknown, target: object, prop?: PropertyKey) => own(target, prop, false)?.has(key) ?? false;
  const hasMetadata = (key: unknown, target: object, prop?: PropertyKey): boolean => {
    for (let t: object | null = target; t; t = Object.getPrototypeOf(t)) if (hasOwnMetadata(key, t, prop)) return true;
    return false;
  };
  const getMetadata = (key: unknown, target: object, prop?: PropertyKey): unknown => {
    for (let t: object | null = target; t; t = Object.getPrototypeOf(t)) {
      const m = own(t, prop, false);
      if (m?.has(key)) return m.get(key);
    }
    return undefined;
  };
  const metadata = (key: unknown, value: unknown) => (target: object, prop?: PropertyKey) =>
    defineMetadata(key, value, target, prop);

  Object.assign(R, { defineMetadata, getOwnMetadata, hasOwnMetadata, hasMetadata, getMetadata, metadata });
}
