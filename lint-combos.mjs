// マップのコンボ表記を読み、フレームの計算でつながらないものを探す。
//   node lint-combos.mjs          つながらない行と、読めない行を出す
//   node lint-combos.mjs --all    計算できない行・対象外の行も出す
//   node lint-combos.mjs <file>   index.html の代わりに調べるファイル
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const here = name => new URL(name, import.meta.url);
const args = process.argv.slice(2);
const showAll = args.includes("--all");
const file = args.find(x => !x.startsWith("--"));
const html = readFileSync(file || here("index.html"), "utf8");
const { simulate, getMove } = runInNewContext(readFileSync(here("combo.js"), "utf8") + ";({ simulate, getMove })");

const from = html.indexOf("const TREE_DATA"), to = html.indexOf("const collapsed");
if (from < 0 || to < 0) throw new Error("TREE_DATA と CONT が見つからない");
const { TREE_DATA, CONT } = runInNewContext(html.slice(from, to) + ";({ TREE_DATA, CONT })");

// ---- 表記の読み取り ----

const NOT_COMBO = /投げ|エンフォルド|空振り|重ね|ステ|シミー|パリィ|様子見|止め|詐欺|前J|立ち回り|スクトゥム|ジャンプ|インパクト|ガード|攻め|追撃|打撃|停止|割り込|^中央$/;
const ENEMY = /^ケンの|迅雷|奮迅|鎌蹴り|火砕蹴/;
const MOVE = /^(?:溜め)?(?:[1-9J][弱中強][PK]|(?:弱|中|強|OD)(?:ディマ|グラディウス|クアドリガ|ファランクス))(?:派生)?$|^強[PK]派生$|^(?:溜め)?SA1$|^SA[23]$|^CA$/;
const STATES = [[/パニカン/, 4], [/カウンター/, 2], [/^(?!.*(?:パニカン|カウンター)).*(?:Hit|ヒット)/, 0]];

// 「カウンター・パニカン」のような併記は、有利が少ない方で調べる
function stateOf(text) {
  const found = STATES.filter(([re]) => re.test(text)).map(([, bonus]) => bonus);
  return found.length ? Math.min(...found) : null;
}

const strip = text => text.replace(/（[^）]*）/g, "").trim();
// 注記の（）の中にある > と / では区切らない
const split = (text, mark) => text.split(new RegExp(`\\s*${mark}\\s*(?![^（]*）)`));

// 1つの区切りを { steps, bonus } にする。読めなければ null
function readToken(raw) {
  const bonus = stateOf(raw);
  let text = strip(raw).replace(/\((?:TC|パニカン|カウンター|[+-]\d+F)\)/g, "").replace(/^基本は\s*| が届く相手/g, "").replace(/〆|キャンセル$|^通常|^少し遅らせて|^最速/g, "")
    .replace(/^.*に (?=溜め|\d)/, "").replace(/\s*(?:通常)?(?:Hit|ヒット|カウンター|パニカン)(?:Hit|・SA3まで)?$/g, "").trim();
  const steps = [];
  const rush = text.match(/^(?:CR|生DR|DR|ラッシュ)\s*/);
  if (rush) {
    steps.push("ラッシュ");
    text = text.slice(rush[0].length);
  }
  if (text === "壁やられ") return { steps, bonus, wall: true };
  if (!text) return steps.length || bonus !== null ? { steps, bonus } : null;
  const tc = text.match(/^(5[弱中]P)\s*TC$/);
  if (tc) return { steps: [...steps, tc[1], tc[1]], bonus };
  return MOVE.test(text) ? { steps: [...steps, text], bonus } : null;
}

// 「A > B / C > D」は、A > B > D と A > C > D の両方として調べる。
// ただし「/」の後が先頭と同じ技なら、別々のコンボの併記とみなす
function variants(body) {
  const whole = split(body, "/");
  const head = strip(split(body, ">")[0]);
  if (whole.length > 1 && whole.slice(1).every(x => x.includes(">") && strip(split(x, ">")[0]) === head)) return whole.flatMap(variants);
  return split(body, ">").reduce((list, part) => {
    const options = split(part, "/");
    return list.flatMap(seq => options.map(x => [...seq, x]));
  }, [[]]);
}

function readLabel(label) {
  let text = label, bonus = null, have, name = null, guard = false, prefix = "";
  const takePrefix = () => {
    for (let m; (m = text.match(/^([^>]*?)：/)); text = text.slice(m[0].length).trim()) prefix += `${m[1]}：`;
  };
  takePrefix();
  const paren = text.match(/^\((.+?(?:\(TC\).*?)?)\)\s*/) || text.match(/^\(([^)]*)\)\s*/);
  if (paren) {
    text = text.slice(paren[0].length);
    guard = /ガード/.test(paren[1]);
    bonus = guard ? null : stateOf(paren[1]);
    const adv = paren[1].match(/H?\+(\d+)F/);
    if (adv && !guard) have = Number(adv[1]);
    const m = [...paren[1].matchAll(/((?:溜め)?\d[弱中強][PK])(\(TC\))?/g)].at(-1);
    if (m) name = m[1] + (m[2] ? " TC" : "");
    takePrefix();
  }
  // 「5強P パニカン・SA3まで：」のように、始動技が見出し側にある表記
  const lead = prefix.match(/(?:^|：)((?:溜め)?\d[弱中強][PK])?\s*(パニカン|カウンター)/);
  if (lead) {
    bonus = stateOf(lead[2]);
    name = name || lead[1] || null;
  }
  return { text, bonus, have, name, guard, prefix };
}

// 子の始動になる技を、見出しから取る（「DR 2中K（発生9F…）」など）
function headMove(label) {
  const parts = split(readLabel(label).text, ">").map(readToken);
  const token = parts.at(-1);
  const move = token && token.steps.at(-1);
  if (!move || move === "ラッシュ") return null;
  const before = parts.at(-2);
  const rushed = token.steps.includes("ラッシュ") || (!!before && before.steps.at(-1) === "ラッシュ");
  return { move, rushed, bonus: token.bonus };
}

// 相手の技の「（-14F）」から反撃の猶予を取る。複数あれば短い方
function punishFrames(text) {
  if (/させた/.test(text)) return null;
  const list = [...text.matchAll(/-(\d+)F/g)].map(m => Number(m[1]));
  return list.length ? Math.min(...list) : null;
}

// ---- 1行ずつの検査 ----

const results = [];

function check(node, ctx) {
  const label = node.label;
  const read = readLabel(label);
  const add = (level, detail = "") => results.push({ label, parent: ctx.path.at(-1) || "", level, detail });
  const own = read.bonus !== null;
  const next = { ...ctx, path: [...ctx.path, label], combo: null };

  if (read.guard) next.guard = true;
  else if (own) { next.guard = false; next.bonus = read.bonus; next.have = read.have; next.stated = true; }
  if (ctx.enemy) {
    const frames = punishFrames(label);
    if (frames !== null) next.punish = frames;
    else if (/ガード$|ガード（/.test(label) && !/させた/.test(label)) next.punish = null;
  }
  if (/インパクトが当たった|スタン/.test(label)) next.air = true;
  const head = headMove(label);
  if (head) {
    next.starter = head;
    next.guard = read.guard;
    if (!own) { next.bonus = head.bonus ?? 0; next.have = undefined; next.stated = head.bonus !== null; }
  }

  const body = read.text;
  const punish = ctx.enemy && read.prefix && punishFrames(read.prefix) !== null ? punishFrames(read.prefix) : next.punish !== ctx.punish ? undefined : ctx.punish;
  if (!body) return next;
  if (read.guard || (ctx.guard && !own && stateOf(body.split(">")[0]) === null)) { add("対象外", "ガードされた後"); return next; }

  if (/割り込む/.test(strip(label))) { add("対象外", "割り込み"); return next; }
  if (ctx.combo && /G[+±-]\d/.test(label)) { add("対象外", "起き攻め・立ち回り"); return next; }

  const reports = [];
  for (const parts of variants(body)) {
    let inlinePunish;
    if (ENEMY.test(parts[0])) {
      const frames = punishFrames(parts[0]);
      // 暴れ潰しは、反撃の猶予ではなく相手の技との出し合い
      if (frames === null || /暴れ/.test(node.sub || "")) { reports.push(["対象外", "相手の技"]); continue; }
      inlinePunish = frames;
      parts.shift();
    }
    const tokens = [];
    let stopped = "";
    for (const part of parts) {
      const token = readToken(part);
      if (!token) { stopped = part; break; }
      tokens.push(token);
    }
    const notCombo = stopped && NOT_COMBO.test(strip(stopped));
    if (stopped && !notCombo) {
      const looksLikeCombo = parts.length > 1;
      reports.push(looksLikeCombo ? ["読めない", stopped] : ["対象外", "説明"]);
      continue;
    }
    if (!tokens.length) { reports.push(["対象外", "起き攻め・立ち回り"]); continue; }

    let steps = tokens.flatMap(t => t.steps);
    let bonus = own ? read.bonus : tokens[0].bonus;
    const inlineState = !own && bonus !== null;
    const stateOnly = tokens[0].steps.length === 0;
    let start = null;
    if (ctx.oki && !own && !inlineState && !stateOnly && !ctx.stated) { reports.push(["対象外", "起き攻め・立ち回り"]); continue; }
    const starter = read.name ? { move: read.name } : ctx.starter;
    const usesStarter = (own || stateOnly || (ctx.stated && !inlineState)) && starter && steps[0] !== starter.move;

    if (ctx.combo && !own && !inlineState) {
      start = ctx.combo.start;
      steps = [...ctx.combo.steps, ...steps];
    } else if (inlinePunish) {
      start = { punish: inlinePunish };
    } else if (punish !== undefined && !(own && starter)) {
      start = { punish };
    } else if (own && read.have !== undefined && (ctx.air || !starter)) {
      start = { have: read.have };
    } else if ((ctx.air && !inlineState && !(stateOnly && starter)) || tokens.some(t => t.wall)) {
      start = { air: true };
    } else if (usesStarter || steps[0] === "ラッシュ") {
      if (!starter) { reports.push(["対象外", "起き攻め・立ち回り"]); continue; }
      start = { move: starter.move, bonus: bonus ?? ctx.bonus ?? 0, rushed: starter.rushed, have: own ? read.have : ctx.have };
      if (steps[0] === "ラッシュ" && !own && !stateOnly && !ctx.stated && !/まで：/.test(read.prefix)) { reports.push(["対象外", "起き攻め・立ち回り"]); continue; }
    } else {
      const rushed = !!(starter && starter.move === steps[0] && starter.rushed);
      start = { move: steps[0], bonus: bonus ?? ctx.bonus ?? 0, rushed };
      steps = steps.slice(1);
    }
    if (start.move && !getMove(start.move)) start = { air: true };
    if (!next.combo && steps.some(x => x !== "ラッシュ")) next.combo = { start, steps };
    if (!steps.length || (steps.length === 1 && steps[0] === "ラッシュ")) { reports.push(["対象外", notCombo ? "起き攻め・立ち回り" : "単発"]); continue; }

    if (/ノーゲージ/.test(label) && steps.some(x => x === "ラッシュ" || x.startsWith("OD"))) reports.push(["つながらない", "ノーゲージなのにDゲージを使っている"]);
    const rows = simulate(start, steps);
    if (!rows.length) { reports.push(["対象外", "起き攻め・立ち回り"]); continue; }
    const bad = rows.find(row => row.ok === false);
    const unknown = rows.find(row => row.ok === null);
    const kind = { link: "有利", cancel: "キャンセル猶予", rush: "ラッシュ後の猶予", punish: "反撃の猶予" };
    if (bad) reports.push(["つながらない", `${bad.from || (bad.kind === "punish" ? "反撃" : "始動")} → ${bad.name}：${bad.text || `${kind[bad.kind]}${bad.have}F / 発生${bad.startup}F`}`]);
    else if (unknown) reports.push(["計算できない", `${unknown.from || "始動"} → ${unknown.name}`]);
    else reports.push(["つながる", ""]);
  }

  // 併記のうち1つでも悪ければ、その行を悪い方で数える
  const order = ["つながらない", "読めない", "計算できない", "つながる", "対象外"];
  const [level, detail] = reports.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))[0];
  add(level, detail);
  return next;
}

const seen = new Set();
function walk(node, ctx) {
  const key = `${ctx.path.at(-1) || ""}|${node.label}`;
  const before = results.length;
  const next = check(node, ctx);
  // CONT の部品は何か所からも呼ばれるので、同じ行は1回だけ数える
  if (ctx.shared && seen.has(key)) results.length = before;
  seen.add(key);
  (node.children || []).forEach(child => walk(child, next));
}

const base = { path: [], starter: null, bonus: null, guard: false, stated: false, combo: null };
for (const group of TREE_DATA.children) {
  for (const move of group.children) walk(move, { ...base, enemy: group.id === "taisaku" || move.id === "punish" });
}
// 強ディマなどで浮かせた後の追撃。CONT のほかの部品は起き攻めかガード後の択
const JUGGLES = ["hd", "odd"];
for (const [key, make] of Object.entries(CONT)) {
  const made = make();
  for (const node of Array.isArray(made) ? made : [made]) {
    // 引数を渡さないと見出しが決まらない部品は、呼び出し元の側で調べる
    if (!node.label.includes("undefined")) walk(node, { ...base, shared: true, air: true, oki: !JUGGLES.includes(key) });
  }
}

// ---- 結果 ----

const lines = html.split("\n");
const used = new Map();
for (const r of results) {
  const hits = lines.flatMap((line, i) => line.includes(`"${r.label}"`) ? [i + 1] : []);
  const n = used.get(r.label) || 0;
  used.set(r.label, n + 1);
  r.line = hits[Math.min(n, hits.length - 1)] || 0;
}

const LEVELS = ["つながらない", "読めない", "計算できない", "対象外", "つながる"];
for (const level of showAll ? LEVELS : LEVELS.slice(0, 2)) {
  const list = results.filter(r => r.level === level).sort((a, b) => a.line - b.line);
  if (!list.length) continue;
  console.log(`\n■ ${level}（${list.length}）`);
  for (const r of list) console.log(`  ${r.line ? `${r.line}行` : "行不明"}  ${r.label}${r.detail ? `\n         ${r.detail}` : ""}${r.parent ? `\n         親：${r.parent}` : ""}`);
}
console.log(`\n${LEVELS.map(level => `${level} ${results.filter(r => r.level === level).length}`).join(" / ")} / 合計 ${results.length}`);
process.exitCode = results.some(r => r.level === "つながらない") ? 1 : 0;
