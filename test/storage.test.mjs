// storage.mjs（端末内保存のラッパ）の単体テスト。
// window / localStorage を差し替えて、ブラウザ無しでも読み書きの契約を検証する。
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { loadState, saveState, emptyState } from "../app/lib/storage.mjs";

const KEY = "mizukusa-param:v1";

/** 素朴なメモリ実装の localStorage。 */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    _map: map,
  };
}

/** window.localStorage を持つ window を仕込む。 */
function withStorage(storage) {
  globalThis.window = { localStorage: storage };
}

/** localStorage プロパティ参照そのものが投げる window を仕込む（storage access ブロック時）。 */
function withThrowingStorageProperty() {
  const win = {};
  Object.defineProperty(win, "localStorage", {
    get() {
      const err = new Error("The operation is insecure.");
      err.name = "SecurityError";
      throw err;
    },
  });
  globalThis.window = win;
}

afterEach(() => {
  delete globalThis.window;
});

const saved = {
  app: "mizukusa-param",
  version: 1,
  tanks: [
    { id: "t1", name: "メイン", ranges: {} },
    { id: "t2", name: "サブ", ranges: {} },
  ],
  entries: [{ id: "e1", tankId: "t2", date: "2026-01-01", values: { kh: 4 } }],
  activeTankId: "t2",
};

test("loadState: 前回選んでいた水槽を復元する", () => {
  withStorage(memoryStorage({ [KEY]: JSON.stringify(saved) }));
  assert.equal(loadState().activeTankId, "t2");
});

test("loadState: 保存された水槽が実在しない/未保存なら先頭に落とす", () => {
  withStorage(
    memoryStorage({ [KEY]: JSON.stringify({ ...saved, activeTankId: "t9" }) }),
  );
  assert.equal(loadState().activeTankId, "t1");

  const { activeTankId: _drop, ...noActive } = saved;
  withStorage(memoryStorage({ [KEY]: JSON.stringify(noActive) }));
  assert.equal(loadState().activeTankId, "t1");
});

test("loadState: localStorage 参照が SecurityError でも空 state を返す（例外を投げない）", () => {
  withThrowingStorageProperty();
  const st = loadState();
  assert.deepEqual(st.tanks.length, emptyState().tanks.length);
  assert.equal(st.entries.length, 0);
});

test("loadState: window が無い（SSR）でも空 state", () => {
  assert.equal(loadState().entries.length, 0);
});

test("saveState: 書けたら true・localStorage 参照が投げたら false", () => {
  const store = memoryStorage();
  withStorage(store);
  assert.equal(saveState(emptyState()), true);
  assert.equal(typeof store._map.get(KEY), "string");

  withThrowingStorageProperty();
  assert.equal(saveState(emptyState()), false);
});

test("saveState: setItem が投げたら false（容量超過）", () => {
  withStorage({
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => {},
  });
  assert.equal(saveState(emptyState()), false);
});

test("saveState → loadState のラウンドトリップで選択水槽が保たれる", () => {
  const store = memoryStorage();
  withStorage(store);
  const st = {
    version: 1,
    tanks: saved.tanks,
    entries: saved.entries,
    activeTankId: "t2",
  };
  assert.equal(saveState(st), true);
  assert.equal(loadState().activeTankId, "t2");
});
