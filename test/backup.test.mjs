// backup.mjs（取り込み検証・書き出し）の単体テスト。
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateBackup,
  makeBackup,
  isISODate,
  APP_ID,
} from "../app/lib/backup.mjs";

const good = {
  app: APP_ID,
  version: 1,
  tanks: [{ id: "t1", name: "メイン", ranges: { kh: { min: 3, max: 6 } } }],
  entries: [
    { id: "e1", tankId: "t1", date: "2026-01-01", values: { kh: 4, ph: 7 } },
  ],
};

test("validateBackup: 正しいデータを受理する", () => {
  const res = validateBackup(good);
  assert.equal(res.ok, true);
  assert.equal(res.data.tanks.length, 1);
  assert.equal(res.data.entries.length, 1);
  assert.deepEqual(res.data.tanks[0].ranges.kh, { min: 3, max: 6 });
});

test("validateBackup: JSON文字列も受理する", () => {
  const res = validateBackup(JSON.stringify(good));
  assert.equal(res.ok, true);
});

test("validateBackup: 壊れたJSONはエラー（例外にしない）", () => {
  const res = validateBackup("{ not json ");
  assert.equal(res.ok, false);
  assert.match(res.error, /JSON/);
});

test("validateBackup: 別アプリのバックアップは拒否", () => {
  const res = validateBackup({ ...good, app: "other-app" });
  assert.equal(res.ok, false);
});

test("validateBackup: tanks/entries が配列でなければ拒否", () => {
  assert.equal(
    validateBackup({ app: APP_ID, tanks: {}, entries: [] }).ok,
    false,
  );
  assert.equal(
    validateBackup({ app: APP_ID, tanks: [], entries: [] }).ok,
    false,
  ); // 有効な水槽なし
});

test("validateBackup: 未知キー・不正日付・存在しない水槽のエントリを捨てる", () => {
  const dirty = {
    app: APP_ID,
    tanks: [
      {
        id: "t1",
        name: "  ",
        ranges: { junk: { min: 1, max: 2 }, kh: { min: 3, max: 6 } },
      },
    ],
    entries: [
      {
        id: "e1",
        tankId: "t1",
        date: "2026-01-01",
        values: { kh: "4", junk: 9, ph: "abc" },
      }, // ph 不正値は落ちる
      { id: "e2", tankId: "t9", date: "2026-01-02", values: { kh: 5 } }, // 存在しない水槽 → 落ちる
      { id: "e3", tankId: "t1", date: "bad-date", values: { kh: 5 } }, // 不正日付 → 落ちる
      { id: "e4", tankId: "t1", date: "2026-01-03", values: {} }, // 値なし → 落ちる
    ],
  };
  const res = validateBackup(dirty);
  assert.equal(res.ok, true);
  // 名前が空白 → 既定名に
  assert.equal(res.data.tanks[0].name, "水槽");
  // junk レンジは除去、kh は残る
  assert.deepEqual(Object.keys(res.data.tanks[0].ranges), ["kh"]);
  // 生き残るのは e1 のみ、値は kh のみ（数値化）
  assert.equal(res.data.entries.length, 1);
  assert.deepEqual(res.data.entries[0].values, { kh: 4 });
});

test("isISODate: 実在しない暦日を拒否する（形だけの一致では通さない）", () => {
  assert.equal(isISODate("2026-01-01"), true);
  assert.equal(isISODate("2024-02-29"), true); // 閏年
  assert.equal(isISODate("2000-02-29"), true); // 400年ルール
  assert.equal(isISODate("2026-02-31"), false);
  assert.equal(isISODate("2026-02-29"), false); // 平年
  assert.equal(isISODate("1900-02-29"), false); // 100年ルール
  assert.equal(isISODate("2026-04-31"), false);
  assert.equal(isISODate("2026-99-99"), false);
  assert.equal(isISODate("2026-00-10"), false);
  assert.equal(isISODate("2026-01-00"), false);
  assert.equal(isISODate("2026-1-1"), false); // 桁不足
  assert.equal(isISODate("bad-date"), false);
  assert.equal(isISODate(undefined), false);
});

test("validateBackup: 実在しない暦日のエントリを捨てる", () => {
  const res = validateBackup({
    app: APP_ID,
    tanks: [{ id: "t1", name: "メイン", ranges: {} }],
    entries: [
      { id: "e1", tankId: "t1", date: "2026-02-31", values: { kh: 4 } },
      { id: "e2", tankId: "t1", date: "2026-99-99", values: { kh: 4 } },
      { id: "e3", tankId: "t1", date: "2026-02-28", values: { kh: 4 } },
    ],
  });
  assert.equal(res.ok, true);
  assert.deepEqual(
    res.data.entries.map((e) => e.date),
    ["2026-02-28"],
  );
});

test("validateBackup: activeTankId は実在するときだけ残す", () => {
  const tanks = [
    { id: "t1", name: "メイン", ranges: {} },
    { id: "t2", name: "サブ", ranges: {} },
  ];
  assert.equal(
    validateBackup({ app: APP_ID, tanks, entries: [], activeTankId: "t2" }).data
      .activeTankId,
    "t2",
  );
  // 実在しない ID / 未指定 は null（呼び出し側が先頭水槽へ落とす）
  assert.equal(
    validateBackup({ app: APP_ID, tanks, entries: [], activeTankId: "t9" }).data
      .activeTankId,
    null,
  );
  assert.equal(
    validateBackup({ app: APP_ID, tanks, entries: [] }).data.activeTankId,
    null,
  );
});

test("makeBackup → validateBackup のラウンドトリップで一致する（レンジも保持）", () => {
  const backup = makeBackup(
    { tanks: good.tanks, entries: good.entries },
    "2026-01-01T00:00:00Z",
  );
  assert.equal(backup.app, APP_ID);
  const res = validateBackup(backup);
  assert.equal(res.ok, true);
  assert.equal(res.data.entries.length, 1);
  assert.equal(res.data.tanks[0].name, "メイン");
  assert.deepEqual(res.data.tanks[0].ranges.kh, { min: 3, max: 6 });
});

test("validateBackup: 逆転レンジ(min>max)を正規化して受理する", () => {
  const res = validateBackup({
    app: APP_ID,
    tanks: [{ id: "t1", name: "x", ranges: { kh: { min: 8, max: 2 } } }],
    entries: [
      { id: "e1", tankId: "t1", date: "2026-01-01", values: { kh: 4 } },
    ],
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.data.tanks[0].ranges.kh, { min: 2, max: 8 });
});

test("validateBackup: プロトタイプ汚染を試みる入力でも Object.prototype を汚さない", () => {
  const before = Object.prototype.polluted;
  // 生の JSON 文字列で "__proto__" キーを渡す（JSON.parse は own プロパティとして復元する）。
  const malicious =
    '{"app":"mizukusa-param",' +
    '"tanks":[{"id":"t1","name":"x","ranges":{"__proto__":{"polluted":1},"kh":{"min":3,"max":6}}}],' +
    '"entries":[{"id":"e1","tankId":"t1","date":"2026-01-01","values":{"__proto__":{"polluted":1},"kh":4}}]}';
  const res = validateBackup(malicious);
  assert.equal(res.ok, true);
  assert.equal(Object.prototype.polluted, before); // 汚染されていない
  assert.equal({}.polluted, undefined);
  // 未知キー(__proto__由来の polluted)は values/ranges に混入しない
  assert.deepEqual(res.data.entries[0].values, { kh: 4 });
  assert.deepEqual(Object.keys(res.data.tanks[0].ranges), ["kh"]);
});
