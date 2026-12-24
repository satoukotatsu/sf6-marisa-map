// コンボがつながるかの計算。quiz.html と lint-combos.mjs で共用する
const R = "ラッシュ";
const FOLLOW_RE = /^(?:(?:[弱中強]|OD)ディマ|(?:溜め)?5強P|(?:溜め)?6強K)$/;

// 公式フレーム表（2026年12月24日時点）の値。[発生, 持続, 硬直, ヒット硬直差, ダメージ, その他]
// ヒット硬直差の null は吹き飛び。c: 必殺技・ラッシュ・SAでキャンセル可、sa: 指定の番号のSAだけでキャンセル可、start: 始動補正、combo: コンボ補正
const MOVES = {
  "5弱P": [6, 3, 11, 0, 400, { start: 20 }],
  "5弱K": [6, 2, 14, 0, 400, { c: 1, start: 20 }],
  "5中P": [7, 4, 15, 2, 700],
  "5中K": [11, 4, 16, 4, 800],
  "5強P": [12, 2, 23, 3, 1000, { start: 10 }],
  "溜め5強P": [23, 2, 22, 7, 1200, { start: 10, pc: 15 }],
  "5強K": [15, 2, 25, 1, 1000, { start: 10, pc: null }],
  "溜め5強K": [24, 2, 25, null, 1200, { start: 10 }],
  "2弱P": [4, 2, 10, 4, 300, { c: 1, start: 20 }],
  "2弱K": [5, 3, 12, 2, 300, { start: 20 }],
  "2中P": [8, 3, 16, 3, 700, { c: 1 }],
  "2中K": [9, 3, 18, 5, 600, { start: 20 }],
  "2強P": [9, 5, 23, null, 900],
  "溜め2強P": [21, 6, 21, null, 1000],
  "2強K": [11, 3, 26, null, 1000],
  "溜め2強K": [20, 3, 23, null, 1200],
  "4強P": [8, 2, 21, 3, 900, { c: 1 }],
  "溜め4強P": [20, 2, 24, 13, 1000, { c: 1 }],
  "6中P": [9, 2, 20, 2, 800],
  "3強P": [21, 2, 21, 0, 900],
  "溜め3強P": [28, 2, 19, 5, 1000],
  "6強K": [14, 4, 20, 4, 900, { c: 1 }],
  "溜め6強K": [27, 4, 19, 10, 1000, { c: 1 }],
  "5弱P TC": [14, 3, 22, -3, 600, { c: 1, combo: 15 }],
  "5中P TC": [14, 2, 23, -3, 600, { c: 1 }],
  "5強P派生": [24, 3, 19, null, 1000],
  "6強K派生": [16, 5, 25, null, 1000],
  "強P派生": [11, 2, 26, null, 800],
  "強K派生": [11, 4, 23, null, 800],
  "弱ディマ": [12, 4, 30, -3, 600, { sa: 3 }],
  "中ディマ": [16, 5, 30, 0, 700, { sa: 3 }],
  "強ディマ": [22, 4, 30, null, 800],
  "ODディマ": [16, 4, 26, null, 600],
  "弱ディマ派生": [13, 5, 23, null, 600],
  "中ディマ派生": [13, 5, 24, null, 600, { combo: 20 }],
  "強ディマ派生": [18, 5, 23, null, 600, { combo: 20 }],
  "ODディマ派生": [13, 5, 23, null, 600, { combo: 20 }],
  "弱グラディウス": [17, 4, 21, null, 1200],
  "中グラディウス": [19, 4, 21, null, 1400],
  "強グラディウス": [22, 4, 21, null, 1600],
  "ODグラディウス": [19, 4, 21, null, 1700],
  "弱クアドリガ": [20, 4, 24, null, 1400],
  "中クアドリガ": [24, 4, 22, null, 1500],
  "強クアドリガ": [29, 4, 21, null, 1600],
  "ODクアドリガ": [24, 4, 24, null, 1500],
  "弱ファランクス": [25, 6, 15, null, 1500],
  "中ファランクス": [28, 6, 15, null, 1600],
  "強ファランクス": [32, 6, 15, null, 1700],
  "ODファランクス": [28, 6, 15, null, 1400, { combo: 20 }],
  "SA1": [19, 5, 60, null, 2200],
  "溜めSA1": [42, 6, 60, null, 2900],
  "SA2": [9, 43, 59, null, 3000],
  "SA3": [13, 7, 60, null, 4000],
  "CA": [13, 7, 60, null, 4500]
};
// キャンセルラッシュから最速で技を出すまでの消費。マップの「2中P > CR は最速+7F相当」から逆算した値
const RUSH_COST = 9;
const RUSH_BONUS = 4;

const isFollowUp = (step, base) => step === "派生" || (/[PK]$/.test(base) && step === base.replace("溜め", ""));

// 派生は、派生ボタンでも、同じボタンをもう一度押す実際の操作でも答えられる。
// どちらも「元の技」「派生」の2手にそろえて比べる。raw は画面に出す手の番号
function canonical(steps, move) {
  const out = [];
  let base = move;
  steps.forEach((step, raw) => {
    const tc = base === "6中P" && step.match(/^[56]?(強[PK])(?:派生)?$/);
    if (tc) {
      out.push({ step: tc[1] + "派生", raw });
      base = "";
      return;
    }
    const plain = step.replace(/派生$/, "");
    if (FOLLOW_RE.test(base) && isFollowUp(plain || step, base)) {
      out.push({ step: "派生", raw });
      base = "";
      return;
    }
    out.push({ step: plain || step, raw });
    base = plain;
    if (plain && plain !== step) {
      out.push({ step: "派生", raw });
      base = "";
    }
  });
  return out;
}

const getMove = name => {
  const m = MOVES[name] || MOVES[name.replace("溜め", "")];
  return m && { startup: m[0], active: m[1], recovery: m[2], hit: m[3], damage: m[4], start: 0, combo: 0, ...m[5] };
};

function starter(q) {
  const bonus = q.state.includes("パニッシュ") ? 4 : q.state.includes("カウンター") ? 2 : 0;
  const rushed = q.move.startsWith("生DR ");
  const parts = q.move.replace("生DR ", "").split(" > ");
  const name = parts.length > 1 ? parts[1] + " TC" : parts[0];
  return { name, first: parts[0], bonus, rushed, move: getMove(name) };
}

// have: 次の技が間に合う上限のF。null は吹き飛びなどで計算できない状態
const linkFrames = (m, bonus) => bonus === 4 && m.pc !== undefined ? m.pc : m.hit === null ? null : m.hit + bonus;
const canCancel = (m, step) => /^(?:溜め)?(?:SA\d|CA)$/.test(step) ? !!m.c || (m.sa === 3 && /^(?:SA3|CA)$/.test(step)) : !!m.c;
const cancelFrames = (m, bonus) => (m.c || m.sa) && m.hit !== null ? m.active - 1 + m.recovery + m.hit + bonus : null;

// 1手ごとに、つながるか（true / false / 計算できないときは null）を調べる。
// from.move: 始動技の名前。なければ from.punish（反撃の猶予F。不明なら null）から始まる
// from.air: 始動の時点で相手が浮いている、または有利Fが分からない
// from.have: 始動技の有利Fが持続当てなどで決まっているときの値
function simulate(from, input) {
  const first = from.move ? getMove(from.move) : from.have !== undefined ? { active: 0, recovery: 0, hit: from.have } : null;
  const punishing = from.punish !== undefined;
  let prev = first ? { name: from.move || "", move: first, bonus: (from.bonus || 0) + (from.rushed ? RUSH_BONUS : 0) } : null;
  let air = from.air || (prev ? from.have === undefined && linkFrames(prev.move, prev.bonus) === null : !punishing);
  let rushed = false, rushFrames = null;
  const startRush = () => {
    rushed = true;
    rushFrames = prev && prev.move.c && !air ? cancelFrames(prev.move, prev.bonus) : null;
    if (rushFrames !== null) rushFrames -= RUSH_COST;
  };
  if (from.rushing) startRush();
  const rows = [];
  canonical(input, from.move || "").forEach(({ step, raw }, i) => {
    if (step === R) return startRush();
    const prevName = prev ? prev.name.replace("溜め", "") : "";
    const tc = !rushed && /^5[弱中]P$/.test(step) && step === prevName;
    const follow = /派生$/.test(step);
    const name = step === "派生" ? prevName + "派生" : tc ? step + " TC" : step;
    const move = getMove(name);
    const row = { raw, name, from: prev ? prev.name : "", startup: move && move.startup, have: null, kind: "link", ok: null };
    if (follow) {
      row.kind = "follow";
      row.ok = !(name === "強K派生" && from.crouching);
      if (!row.ok) row.text = "しゃがみに当たらない";
    } else if (tc) {
      row.kind = "tc";
      row.ok = true;
    } else if (/^(?:溜め)?J/.test(step)) {
      if (prev && !air && !rushed) {
        row.ok = false;
        row.text = "ジャンプ攻撃は間に合わない";
      }
    } else if (prev && move && !air) {
      const chain = /^2弱[PK]$/.test(prevName) && /^2弱[PK]$/.test(step);
      const cancelable = !/[PK]$/.test(step) && canCancel(prev.move, step);
      if (rushed) { row.kind = "rush"; row.have = rushFrames; }
      else if (chain) row.kind = "chain";
      else if (cancelable) { row.kind = "cancel"; row.have = cancelFrames(prev.move, prev.bonus); }
      else row.have = i === 0 && from.have !== undefined ? from.have : linkFrames(prev.move, prev.bonus);
      row.ok = chain ? true : row.have === null ? null : move.startup <= row.have;
    } else if (!prev && move && i === 0 && from.punish) {
      row.kind = "punish";
      row.have = from.punish;
      row.ok = move.startup <= from.punish;
    }
    rows.push(row);
    prev = move ? { name, move, bonus: (i === 0 && punishing ? 4 : 0) + (rushed && /[PK]$/.test(step) ? RUSH_BONUS : 0) } : null;
    if (!move || move.hit === null) air = true;
    rushed = false;
  });
  return rows;
}

function analyze(q, input) {
  const s = starter(q);
  const guarded = /ガード/.test(q.state);
  return simulate({
    move: guarded || !s.move ? undefined : s.name,
    bonus: s.bonus,
    rushed: s.rushed,
    rushing: q.state.endsWith(R),
    punish: guarded ? null : undefined,
    crouching: (q.cond || "").includes("しゃがみ")
  }, input);
}

// 基本の補正（100・100・80・70…）に、始動補正・コンボ補正・ラッシュの15%を重ねた目安。
// ディマの1段目と派生は、まとめて1つの技として補正を数える
const SCALE = [100, 100, 80, 70, 60, 50, 40, 30, 20, 10];
function comboDamage(q, input) {
  const s = starter(q);
  const guarded = /ガード/.test(q.state);
  const hits = guarded ? [] : s.move ? (s.name.endsWith(" TC") ? [s.first, s.name] : [s.name]) : ["インパクト"];
  const rushAt = q.state.endsWith(R) ? hits.length : Infinity;
  const rows = analyze(q, input);
  const firstRush = input.indexOf(R);
  let total = 0, count = 0, start = 0, combo = 0;
  const add = (name, raw, n) => {
    const m = name === "インパクト" ? { damage: 800, start: 20, combo: 0 } : getMove(name);
    if (!m) return false;
    if (/ディマ派生$/.test(name) && count > 0) count--;
    const scale = Math.max(10, SCALE[Math.min(count, 9)] - (count ? start : 0) - combo);
    const rush = n >= rushAt || (firstRush >= 0 && raw > firstRush) ? 0.85 : 1;
    const counter = n === 0 && (guarded || q.state.includes("カウンター")) ? 1.2 : 1;
    total += m.damage * scale / 100 * rush * counter;
    if (n === 0) start = m.start;
    else combo += m.combo;
    count++;
    return true;
  };
  const list = [...hits.map(name => [name, -1]), ...rows.map(row => [row.name, row.raw])];
  return list.every(([name, raw], n) => add(name, raw, n)) ? Math.round(total / 10) * 10 : null;
}
