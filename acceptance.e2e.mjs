/**
 * 水草パラメータ（水景ログ）受入E2E — コンソール check_items の機械実行版。
 * キーは check_items.key と一致させること。
 *
 * 方針: 実装内部を覗かず、利用者の操作だけで判定する。
 *       記録計ツールなので「文字が出た」ではなく「測定を入れたらレーンに推移が出て、
 *       レンジ外は逸脱として色フラグが立ち、レンジを変えると判定が変わる」まで見る。
 */

const F = {
  date: 'input[aria-label="測定日"]',
  ph: 'input[aria-label="pH"]',
  kh: 'input[aria-label="炭酸塩硬度（°dH）"]',
  gh: 'input[aria-label="総硬度（°dH）"]',
  no3: 'input[aria-label="硝酸塩（mg/L）"]',
  po4: 'input[aria-label="リン酸塩（mg/L）"]',
  temp: 'input[aria-label="水温（°C）"]',
};

/**
 * 日付欄に値を入れる。native `<input type="date">` はセグメント打鍵(fillDate)が
 * 環境依存で壊れるため、React 互換の native value setter で値を設定して input/change を
 * 発火する（本アプリの日付欄は非制御 ref で、送信時に .value を読む）。
 */
async function setDate(h, iso) {
  await h.page.$eval(
    F.date,
    (el, d) => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(el),
        "value",
      ).set;
      setter.call(el, d);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    },
    iso,
  );
  const got = await h.page.$eval(F.date, (el) => el.value);
  if (got !== iso)
    throw new Error(`日付を設定できません（入れた: ${iso} / 欄: ${got}）`);
}

/** 1回分の測定を記録する（date は "YYYY-MM-DD"、values は key→数値）。 */
async function record(h, date, values) {
  await setDate(h, date);
  for (const [key, v] of Object.entries(values)) {
    await h.fill(F[key], String(v));
  }
  await h.clickText("記録する");
  await h.wait(250);
}

/** 指定パラメータのレーン section を返す（化学記号/名称で特定）。 */
async function lane(h, pname) {
  return h.page.evaluateHandle((name) => {
    const secs = Array.from(document.querySelectorAll("section.lane"));
    return (
      secs.find((s) =>
        (s.querySelector(".pname")?.textContent || "").includes(name),
      ) || null
    );
  }, pname);
}

/** レーンの状態を読む（逸脱クラス・ピル文言・読み取り値）。 */
async function laneState(h, pname) {
  const handle = await lane(h, pname);
  const el = handle.asElement();
  if (!el) throw new Error(`レーンが見つかりません: ${pname}`);
  return el.evaluate((s) => ({
    dev: s.classList.contains("dev"),
    pill: (s.querySelector(".pill")?.textContent || "").trim(),
    reading: (s.querySelector(".reading")?.textContent || "").trim(),
    hasChart: !!s.querySelector("svg polyline, svg .pt"),
  }));
}

export const items = {
  /** 起動してトップが表示され、記録フォームがそろっている */
  launch_renders: async (h) => {
    await h.goto("/");
    await h.expectText("水景ログ");
    await h.expectText("水質推移");
    await h.expectNoText("Application error");
    for (const sel of Object.values(F)) await h.expectSelector(sel);
    await h.expectText("記録する");
    // 測定ゼロなら空状態の案内が出ていること
    await h.expectText("まだ測定がありません");
    h.note("トップ表示・7項目の入力欄・空状態を確認");
  },

  /** 測定を記録すると各項目のレーンに推移グラフが出る */
  record_measurement: async (h) => {
    await h.goto("/");
    await record(h, "2026-01-05", {
      ph: 6.8,
      kh: 4,
      gh: 6,
      no3: 10,
      po4: 0.5,
      temp: 24,
    });
    await record(h, "2026-01-12", {
      ph: 6.9,
      kh: 4.5,
      gh: 6,
      no3: 12,
      po4: 0.6,
      temp: 24.5,
    });
    await h.expectNoText("まだ測定がありません");
    await h.expectMatch(/測定\s*2\s*回/, "測定回数");
    // pH レーンに折れ線か測定点が描かれ、直近値が読めること
    const st = await laneState(h, "pH");
    if (!st.hasChart)
      throw new Error("pH レーンにグラフ（折れ線/測定点）が出ていません");
    if (!/6\.9/.test(st.reading))
      throw new Error(`pH の直近読み取り値が出ていません: ${st.reading}`);
    h.note(`2回記録 → pH レーン ${st.reading} / ${st.pill}`);
  },

  /** レンジ外の測定が逸脱として色フラグで示される */
  deviation_flag: async (h) => {
    await h.goto("/");
    // KH 既定レンジ 3〜6。9 は上限超過 → 逸脱。
    await record(h, "2026-02-01", { kh: 9, ph: 7.0 });
    const kh = await laneState(h, "炭酸塩硬度");
    if (!kh.dev)
      throw new Error("KH=9（既定上限6超）がレーンで逸脱扱いになっていません");
    if (!/上限/.test(kh.pill))
      throw new Error(`KH の状態ピルが「上限」を示しません: ${kh.pill}`);
    // 全体の逸脱カウントが警告として出ること
    await h.expectMatch(/逸脱\s*\d+\s*件/, "逸脱件数バッジ");
    // レンジ内の pH は逸脱でないこと（誤検出しない）
    const ph = await laneState(h, "pH");
    if (ph.dev)
      throw new Error("レンジ内の pH=7.0 が誤って逸脱扱いになっています");
    h.note(`KH=9 → ${kh.pill}（逸脱表示）／pH=7.0 はレンジ内`);
  },

  /** 目標レンジを変えると帯と逸脱判定が変わる */
  range_adjust: async (h) => {
    await h.goto("/");
    await record(h, "2026-03-01", { kh: 9 });
    let kh = await laneState(h, "炭酸塩硬度");
    if (!kh.dev) throw new Error("前提: KH=9 が逸脱になっていません");
    // 目標レンジ調整を開き、KH 上限を 10 へ広げる → 9 はレンジ内になるはず
    await h.clickText("目標レンジを調整");
    await h.wait(200);
    await h.fill('input[aria-label="炭酸塩硬度 上限"]', "10");
    await h.wait(300);
    kh = await laneState(h, "炭酸塩硬度");
    if (kh.dev)
      throw new Error("KH 上限を 10 に広げても KH=9 が逸脱のままです");
    if (!/レンジ内/.test(kh.pill))
      throw new Error(`上限拡大後に「レンジ内」になりません: ${kh.pill}`);
    h.note("KH 上限 6→10 で KH=9 が逸脱→レンジ内に変化");
  },

  /** 記録したデータが再読み込み後も残る（端末内保存） */
  persist_reload: async (h) => {
    await h.goto("/");
    await record(h, "2026-04-10", { ph: 7.1, kh: 5 });
    // 別ページ経由で確実にリロード
    await h.goto("/");
    await h.wait(300);
    await h.expectNoText("まだ測定がありません");
    const st = await laneState(h, "pH");
    if (!/7\.1/.test(st.reading))
      throw new Error(`再読み込み後に pH=7.1 が残っていません: ${st.reading}`);
    h.note("記録→再読み込みで測定が保持されている");
  },

  /** 免責・注意書きが掲載されている */
  disclaimer_present: async (h) => {
    await h.goto("/");
    await h.expectText("端末内");
    await h.expectMatch(/目安であり/, "目安である旨");
    await h.expectMatch(/助言ではありません/, "飼育・水質管理の助言でない旨");
    await h.expectMatch(/バックアップ/, "バックアップの案内");
  },

  /** スマホ幅でも崩れない */
  mobile_ok: async (h) => {
    for (const width of [390, 360]) {
      await h.viewport(width, 844);
      await h.goto("/");
      await record(h, "2026-05-01", { kh: 4, ph: 6.8 });
      await h.expectNoHorizontalOverflow();
      const spill = await h.page.evaluate(() => {
        const limit = document.documentElement.clientWidth;
        return Array.from(document.querySelectorAll(".app *"))
          .filter((e) => e.getBoundingClientRect().right > limit + 1)
          .map((e) => `${e.tagName}.${e.className}`)
          .slice(0, 5);
      });
      if (spill.length)
        throw new Error(
          `幅${width}px で右にはみ出す要素があります: ${spill.join(", ")}`,
        );
      h.note(`幅${width}px: 横あふれなし`);
    }
  },

  /** 刻みに合わない値が記録でき、読み込んだ値が別の日の記録に混ざらない */
  record_odd_values: async (h) => {
    await h.goto("/");
    await record(h, "2026-05-01", { temp: 24.3, no3: 8.86 });
    await setDate(h, "2026-05-01");
    await setDate(h, "2026-05-02");
    for (const key of ["temp", "no3"]) {
      const left = await h.page.$eval(F[key], (el) => el.value);
      if (left !== "") throw new Error(`別の日付に前の値が残っています: ${left}`);
    }
    const reading = (await laneState(h, "水温")).reading;
    if (!reading.includes("24.3"))
      throw new Error(`24.3 が記録されていません: ${reading}`);
    // 打ち込んだ値は、記録のある日を通過しても消えない
    await setDate(h, "2026-05-03");
    await h.fill(F.temp, "25.1");
    for (const date of ["2026-05-01", "2026-05-04"]) {
      await setDate(h, date);
      const typed = await h.page.$eval(F.temp, (el) => el.value);
      if (typed !== "25.1")
        throw new Error(`打ち込んだ値が失われました（${date}）: ${typed}`);
    }
    h.note("半端な値の記録と、日付変更時の欄の扱いを確認");
  },
};

/**
 * デザイン確認用の画面（受入合否には関与しない）。
 * 空のフォームでは違和感を判定できないので、複数日ぶんの測定を入れ、
 * 逸脱が1件出ている「いちばん長く見る」状態を作る。
 */
export const designStates = {
  "main-populated": async (h) => {
    await h.goto("/");
    await record(h, "2026-06-01", {
      ph: 6.8,
      kh: 4,
      gh: 6,
      no3: 10,
      po4: 0.4,
      temp: 24,
    });
    await record(h, "2026-06-08", {
      ph: 6.9,
      kh: 4.5,
      gh: 6.5,
      no3: 15,
      po4: 0.6,
      temp: 24.5,
    });
    await record(h, "2026-06-15", {
      ph: 7.0,
      kh: 5,
      gh: 7,
      no3: 28,
      po4: 0.8,
      temp: 25,
    }); // NO3=28 逸脱
    await record(h, "2026-06-22", {
      ph: 6.9,
      kh: 5,
      gh: 7,
      no3: 18,
      po4: 0.7,
      temp: 25,
    });
    await h.wait(300);
    h.note("4回ぶんの測定（NO3 に逸脱1件）を表示した状態");
  },
  dark: async (h) => {
    await h.goto("/");
    // 明示ダークに切り替える（自動→明→暗 の順に巡回するので最大2回）。
    for (let i = 0; i < 3; i++) {
      const isDark = await h.page.evaluate(
        () => document.documentElement.dataset.theme === "dark",
      );
      if (isDark) break;
      await h.clickText("配色");
      await h.wait(200);
    }
    // ダーク状態でも測定が見えるように1件入れておく
    await record(h, "2026-06-15", { ph: 7.0, kh: 5, no3: 28, temp: 25 });
    await h.wait(200);
    const ok = await h.page.evaluate(
      () => document.documentElement.dataset.theme === "dark",
    );
    if (!ok) h.note("ダーク切替UIが見つからず自動配色で撮影");
    else h.note("明示ダーク配色で撮影");
  },
};
