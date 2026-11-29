/* Curriculum: units -> skills. Every skill has a short explanation (learn), and a generator (gen)
   that returns an endless supply of problems, each with a full worked solution (steps).
   Problem: {q, type:'num'|'frac'|'choice'|'line', a, choices?, steps:[html], vis?, line?, tol?, simplest?, keys?} */
"use strict";
(function () {
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
const lcm = (a, b) => a / gcd(a, b) * b;
const M = s => `<span class="m">${s}</span>`;            // LTR math run
const F = (n, d) => `<span class="fr"><i>${n}</i><i>${d}</i></span>`; // stacked fraction
const fr = (n, d) => { const g = gcd(n, d); return { n: n / g, d: d / g }; };
const fstr = f => f.d === 1 ? String(f.n) : F(f.n, f.d);
const r2 = x => Math.round(x * 1000) / 1000;
const NAMES = ["أحمد", "سارة", "يوسف", "مريم", "علي", "ليلى", "عمر", "نور", "خالد", "هبة"];
const ITEMS = [["تفاحة", "تفاحات"], ["قلما", "أقلام"], ["كتابا", "كتب"], ["كرة", "كرات"], ["حلوى", "حلويات"], ["بيضة", "بيضات"]];
const CUR = "درهم";

/* ---------- visuals (SVG) ---------- */
const svg = (w, h, body, cls) => `<svg class="vis ${cls || ""}" viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
function tenFrame(n, m, c2) { // n dots (optionally + m dots in a second color) in ten frames
  const frames = Math.max(1, Math.ceil((n + (m || 0)) / 10)); let b = "";
  for (let f = 0; f < frames; f++) {
    const ox = f * 130;
    for (let i = 0; i < 10; i++) {
      const x = ox + 4 + (i % 5) * 24, y = 4 + Math.floor(i / 5) * 24, k = f * 10 + i;
      b += `<rect x="${x}" y="${y}" width="24" height="24" fill="none" stroke="var(--ink)" stroke-opacity=".35"/>`;
      if (k < n) b += `<circle cx="${x + 12}" cy="${y + 12}" r="8" fill="var(--a1)"/>`;
      else if (k < n + (m || 0)) b += `<circle cx="${x + 12}" cy="${y + 12}" r="8" fill="${c2 || "var(--a2)"}"/>`;
    }
  }
  return svg(frames * 130, 56, b);
}
function blocks(h, t, o) { // base-ten blocks
  let b = "", x = 4;
  for (let i = 0; i < h; i++) { for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) b += `<rect x="${x + c * 5}" y="${4 + r * 5}" width="5" height="5" fill="var(--a1)" stroke="var(--card)" stroke-width=".6"/>`; x += 56; }
  for (let i = 0; i < t; i++) { for (let r = 0; r < 10; r++) b += `<rect x="${x}" y="${4 + r * 5}" width="5" height="5" fill="var(--a2)" stroke="var(--card)" stroke-width=".6"/>`; x += 9; }
  x += 6;
  for (let i = 0; i < o; i++) { b += `<rect x="${x + (i % 3) * 7}" y="${34 + Math.floor(i / 3) * 7}" width="6" height="6" fill="var(--a3)"/>`; }
  x += o ? 24 : 0;
  return svg(Math.max(x, 60), 58, b);
}
function arrayDots(r, c, col) {
  let b = ""; for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) b += `<circle cx="${12 + j * 22}" cy="${12 + i * 22}" r="8" fill="${col || "var(--a1)"}"/>`;
  return svg(c * 22 + 4, r * 22 + 4, b);
}
function groups(g, per) { // g circles each containing per dots
  let b = ""; const W = 74;
  for (let k = 0; k < g; k++) { const ox = k * (W + 6); b += `<rect x="${ox + 2}" y="2" width="${W}" height="64" rx="14" fill="none" stroke="var(--ink)" stroke-opacity=".3"/>`;
    for (let i = 0; i < per; i++) b += `<circle cx="${ox + 14 + (i % 4) * 16}" cy="${16 + Math.floor(i / 4) * 16}" r="6" fill="var(--a1)"/>`; }
  return svg(g * (W + 6), 70, b);
}
function fracBar(n, d, opts) {
  opts = opts || {}; const W = opts.w || 300, bars = Math.max(1, Math.ceil(n / d)); let b = "";
  for (let k = 0; k < bars; k++) for (let i = 0; i < d; i++) {
    const idx = k * d + i, x = 2 + i * (W / d), y = 2 + k * 40;
    b += `<rect x="${x}" y="${y}" width="${W / d}" height="34" fill="${idx < n ? (opts.col || "var(--a1)") : "var(--bg2)"}" stroke="var(--ink)" stroke-opacity=".5"/>`;
  }
  return svg(W + 4, bars * 40, b);
}
function grid(w, h) {
  let b = ""; const s = Math.min(26, Math.floor(280 / Math.max(w, h)));
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) b += `<rect x="${2 + j * s}" y="${2 + i * s}" width="${s}" height="${s}" fill="var(--a2)" fill-opacity=".35" stroke="var(--a2)"/>`;
  return svg(w * s + 4, h * s + 4, b);
}
function rectShape(w, h, unit) {
  const W = 220, H = Math.max(60, Math.min(150, W * h / w));
  return svg(W + 80, H + 50, `<rect x="40" y="10" width="${W}" height="${H}" fill="var(--a2)" fill-opacity=".25" stroke="var(--a2)" stroke-width="3"/>
    <text x="${40 + W / 2}" y="${H + 36}" text-anchor="middle" font-size="16" fill="var(--ink)">${w} ${unit}</text>
    <text x="${W + 48}" y="${10 + H / 2}" font-size="16" fill="var(--ink)">${h} ${unit}</text>`);
}
function triShape(b_, h, unit) {
  return svg(300, 180, `<polygon points="40,150 260,150 110,20" fill="var(--a3)" fill-opacity=".25" stroke="var(--a3)" stroke-width="3"/>
    <line x1="110" y1="20" x2="110" y2="150" stroke="var(--ink)" stroke-dasharray="5 4"/><rect x="110" y="138" width="12" height="12" fill="none" stroke="var(--ink)"/>
    <text x="150" y="172" text-anchor="middle" font-size="16" fill="var(--ink)">القاعدة ${b_} ${unit}</text>
    <text x="116" y="90" font-size="16" fill="var(--ink)">الارتفاع ${h} ${unit}</text>`);
}
function circleShape(r, unit) {
  return svg(220, 200, `<circle cx="110" cy="100" r="80" fill="var(--a1)" fill-opacity=".18" stroke="var(--a1)" stroke-width="3"/><line x1="110" y1="100" x2="190" y2="100" stroke="var(--ink)" stroke-width="2"/><circle cx="110" cy="100" r="3" fill="var(--ink)"/><text x="150" y="92" text-anchor="middle" font-size="16" fill="var(--ink)">${r} ${unit}</text>`);
}

/* ---------- problem helpers ---------- */
function vert(nums, op, ans) { // vertical (column) layout, digits right-aligned
  const strs = nums.map(String), A = ans != null ? String(ans) : null;
  const len = Math.max(...strs.map(x => x.length), A ? A.length : 0);
  const row = (x, o) => `<tr><td class="op">${o || ""}</td>${[...x.padStart(len, " ")].map(ch => `<td>${ch === " " ? "" : ch}</td>`).join("")}</tr>`;
  let h = `<table class="col">`;
  strs.forEach((x, i) => h += row(x, i === strs.length - 1 ? op : ""));
  h += `<tr class="line"><td colspan="${len + 1}"></td></tr>`;
  if (A != null) h += row(A, "");
  return h + `</table>`;
}
function addSteps(a, b) {
  const A = String(a).split("").reverse(), B = String(b).split("").reverse(), n = Math.max(A.length, B.length), names = ["الآحاد", "العشرات", "المئات", "الآلاف", "عشرات الآلاف"];
  let c = 0; const st = [];
  for (let i = 0; i < n; i++) {
    const x = +(A[i] || 0), y = +(B[i] || 0), s = x + y + c;
    st.push(`${names[i]}: ${M(`${x} + ${y}${c ? " + " + c : ""} = ${s}`)}${s >= 10 ? ` ← نكتب ${s % 10} ونحمل 1` : ""}`);
    c = s >= 10 ? 1 : 0;
  }
  if (c) st.push(`نكتب الـ 1 المحمولة في اليسار.`);
  st.push(vert([a, b], "+", a + b));
  return st;
}
function subSteps(a, b) {
  const A = String(a).split("").reverse().map(Number), B = String(b).split("").reverse().map(Number), names = ["الآحاد", "العشرات", "المئات", "الآلاف", "عشرات الآلاف"];
  const st = []; const D = A.slice();
  for (let i = 0; i < D.length; i++) {
    const y = B[i] || 0;
    if (D[i] < y) {
      let j = i + 1; while (D[j] === 0) j++;
      D[j]--; for (let k = j - 1; k > i; k--) D[k] = 9;
      st.push(`${names[i]}: ${M(D[i] + " − " + y)} لا يمكن ← نستلف 1 من ${names[i + 1]} فيصبح ${M(D[i] + 10)}`);
      D[i] += 10;
    }
    st.push(`${names[i]}: ${M(`${D[i]} − ${y} = ${D[i] - y}`)}`);
  }
  st.push(vert([a, b], "−", a - b));
  return st;
}
function noCarry(a, b) { const A = String(a).split("").reverse(), B = String(b).split("").reverse(); let r = ""; for (let i = 0; i < Math.max(A.length, B.length); i++) r = ((+(A[i] || 0) + +(B[i] || 0)) % 10) + r; return +r; }
function absDigits(a, b) { const A = String(a).split("").reverse(), B = String(b).split("").reverse(); let r = ""; for (let i = 0; i < A.length; i++) r = Math.abs(+A[i] - +(B[i] || 0)) + r; return +r; }
const BUG = {
  carry: "يبدو أنك نسيت الـ 1 المحمولة: عندما يتجاوز مجموع خانة 9 نحمل 1 إلى الخانة التالية.",
  borrow: "يبدو أنك طرحت الرقم الأصغر من الأكبر في كل خانة. عندما يكون الرقم العلوي أصغر، يجب أن نستلف من الخانة التالية.",
  denom: "يبدو أنك جمعت المقامات أيضا. المقام يبقى كما هو (بعد توحيده)، ونجمع البسط فقط.",
  flip: "في قسمة الكسور يجب أن نقلب الكسر الثاني ثم نضرب.",
  sign: "الرقم صحيح لكن الإشارة خاطئة. راجع قاعدة الإشارات.",
  order: "انتبه لترتيب العمليات: الأقواس أولا، ثم الضرب والقسمة، ثم الجمع والطرح.",
  inverse: "لحل المعادلة نستعمل العملية العكسية: عكس الجمع طرح، وعكس الضرب قسمة.",
  area: "هذه هي المساحة. المحيط هو مجموع أطوال الأضلاع.",
  perim: "هذا هو المحيط. المساحة = الطول × العرض.",
  half: "لا تنسَ القسمة على 2: المثلث نصف مستطيل.",
  place: "هذا هو الرقم نفسه، لكن المطلوب قيمته حسب خانته (مثلا الرقم 5 في خانة العشرات قيمته 50).",
  quot: "هذا هو ناتج القسمة، والمطلوب هو الباقي.",
  addmul: "يبدو أنك جمعت بدل أن تضرب.",
  disc: "هذا مقدار الخصم، والمطلوب هو السعر بعد الخصم.",
  pct: "تذكّر: % تعني من مئة، فيجب أن نقسم على 100.",
};
function numProb(q, a, steps, extra) { return Object.assign({ q, a, type: "num", steps }, extra || {}); }
function choice(q, a, opts, steps, extra) { return Object.assign({ q, a: String(a), type: "choice", choices: shuffle([...new Set(opts.map(String))]), steps }, extra || {}); }
function near(a, k, lo) { const s = new Set([a]); let g = 0; while (s.size < (k || 4) && g++ < 50) { const v = a + pick([-3, -2, -1, 1, 2, 3, 10, -10]); if (v >= (lo == null ? 0 : lo)) s.add(v); } return [...s]; }
function wp(tpl) { const n = pick(NAMES), n2 = pick(NAMES.filter(x => x !== n)), it = pick(ITEMS); return tpl(n, n2, it); }
const tens = ["", "عشرة", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];

/* ---------- curriculum ---------- */
const U = [];
function unit(id, t, icon, skills) { U.push({ id, t, icon, skills }); }

unit("n", "الأعداد", "🔢", [
 { id: "n1", t: "العد حتى 20", learn: `نعدّ الأشياء واحدا واحدا. الإطار العشري يساعدنا: كل صف فيه 5 مربعات، والإطار كامل فيه 10.`, ex: () => tenFrame(7), fact: 1,
   gen() { const n = ri(1, 20); return numProb("كم نقطة يوجد؟", n, [n > 10 ? `إطار كامل = 10، والإطار الثاني فيه ${n - 10} ← ${M(`10 + ${n - 10} = ${n}`)}` : n > 5 ? `صف كامل = 5، وفي الصف الثاني ${n - 5} ← ${M(`5 + ${n - 5} = ${n}`)}` : `نعدّ: ${[...Array(n)].map((_, i) => i + 1).join("، ")}`], { vis: tenFrame(n) }); } },
 { id: "n2", t: "العشرات والآحاد (حتى 100)", learn: `كل عمود أزرق = 10 (عشرة)، وكل مربع صغير = 1. العدد 34 يعني 3 عشرات و4 آحاد.`, ex: () => blocks(0, 3, 4),
   gen() { const t = ri(1, 9), o = ri(0, 9), n = t * 10 + o; return Math.random() < .5
     ? numProb("ما العدد الذي تمثله المكعبات؟", n, [`${t} أعمدة = ${t} عشرات = ${M(t * 10)}`, `${o} مربعات = ${M(o)}`, `${M(`${t * 10} + ${o} = ${n}`)}`], { vis: blocks(0, t, o) })
     : numProb(`كم عشرة في العدد ${M(n)}؟`, t, [`في العدد ${M(n)}: الرقم ${t} في خانة العشرات، و${o} في خانة الآحاد.`, `إذن فيه ${t} عشرات.`]); } },
 { id: "n3", t: "مقارنة الأعداد", learn: `نقارن أولا الرقم الأكبر خانة (العشرات قبل الآحاد). الرمز ${M("&gt;")} يعني «أكبر من»، و${M("&lt;")} «أصغر من». فم التمساح يفتح دائما نحو العدد الأكبر 🐊.`,
   gen() { const lim = pick([20, 100, 1000]); let a = ri(0, lim), b = Math.random() < .15 ? a : ri(0, lim); const s = a > b ? "&gt;" : a < b ? "&lt;" : "="; return choice(`اختر الرمز الصحيح: ${M(`${a} ☐ ${b}`)}`, s, ["&gt;", "&lt;", "="], [a === b ? "العددان متساويان." : `${M(Math.max(a, b))} أكبر من ${M(Math.min(a, b))}`, M(`${a} ${s} ${b}`)]); } },
 { id: "n4", t: "خط الأعداد", learn: `خط الأعداد يرتب الأعداد من الأصغر إلى الأكبر. لتحديد مكان عدد، فكّر: هل هو قريب من البداية أم من النهاية أم من المنتصف؟ هذه المهارة من أقوى ما يبني الحس العددي.`,
   gen() { const max = pick([10, 20, 100, 100, 1000]), a = ri(1, max - 1); return { q: `اضغط على مكان العدد ${M(a)} على خط الأعداد`, type: "line", a, line: { min: 0, max, labels: [0, max / 2, max] }, tol: max * 0.05, steps: [`المنتصف هو ${M(max / 2)}.`, `${M(a)} ${a < max / 2 ? "أصغر من المنتصف، فهو في النصف الأيسر" : a > max / 2 ? "أكبر من المنتصف، فهو في النصف الأيمن" : "هو المنتصف بالضبط"}.`] }; } },
 { id: "n5", t: "القيمة المكانية حتى 1000", learn: `في العدد 352: الرقم 3 في خانة المئات (300)، و5 في خانة العشرات (50)، و2 في خانة الآحاد. إذن ${M("352 = 300 + 50 + 2")}.`, ex: () => blocks(3, 5, 2),
   gen() { const h = ri(1, 9), t = ri(0, 9), o = ri(0, 9), n = h * 100 + t * 10 + o, k = ri(0, 2);
     if (k === 0) return numProb("ما العدد الذي تمثله المكعبات؟", n, [`${h} مربعات كبيرة = ${M(h * 100)}`, `${t} أعمدة = ${M(t * 10)}`, `${o} مكعبات صغيرة = ${M(o)}`, M(`${h * 100} + ${t * 10} + ${o} = ${n}`)], { vis: blocks(h, t, o) });
     if (k === 1) return numProb(`اكتب العدد: ${M(`${h * 100} + ${t * 10} + ${o}`)}`, n, [`${h} مئات، ${t} عشرات، ${o} آحاد ← ${M(n)}`]);
     const pl = pick([["المئات", h * 100], ["العشرات", t * 10], ["الآحاد", o]]); return numProb(`ما قيمة رقم خانة ${pl[0]} في العدد ${M(n)}؟`, pl[1], [`${M(n)} = ${M(`${h * 100} + ${t * 10} + ${o}`)}`, `قيمة خانة ${pl[0]} هي ${M(pl[1])}`], { bugs: [[+String(pl[1])[0], BUG.place]] }); } },
 { id: "n6", t: "الأعداد الكبيرة والتقريب", learn: `للتقريب لأقرب عشرة ننظر إلى رقم الآحاد: إذا كان 5 أو أكثر نقرّب للأعلى، وإذا كان أقل من 5 نقرّب للأسفل. مثال: 47 ≈ 50، و43 ≈ 40.`,
   gen() { const to = pick([10, 100, 1000]), n = ri(to + 1, to * 99); const r = Math.round(n / to) * to; const d = Math.floor(n % to / (to / 10)); return numProb(`قرّب ${M(n)} لأقرب ${to === 10 ? "عشرة" : to === 100 ? "مئة" : "ألف"}`, r, [`ننظر إلى الرقم الذي بعد خانة التقريب: ${M(d)}`, d >= 5 ? `${d} ≥ 5 ← نقرّب للأعلى` : `${d} < 5 ← نقرّب للأسفل`, `${M(n)} ≈ ${M(r)}`]); } },
]);

unit("a", "الجمع", "➕", [
 { id: "a1", t: "الجمع حتى 10", learn: `الجمع يعني أن نضمّ مجموعتين ونعدّ الكل. ${M("3 + 4")}: نبدأ من 3 ثم نعدّ 4 خطوات: 4، 5، 6، 7.`, ex: () => tenFrame(3, 4), fact: 1,
   gen() { const a = ri(0, 9), b = ri(0, 10 - a); return numProb(M(`${a} + ${b} = ?`), a + b, [`نبدأ من ${M(Math.max(a, b))} ونعدّ ${Math.min(a, b)} خطوات للأمام.`, M(`${a} + ${b} = ${a + b}`)], { vis: tenFrame(a, b) }); } },
 { id: "a2", t: "الجمع حتى 20 (إكمال العشرة)", learn: `حيلة ذكية: نكمل إلى 10 أولا. ${M("8 + 5")}: نأخذ 2 من الـ5 لنكمل 8 إلى 10، ويبقى 3 ← ${M("10 + 3 = 13")}.`, ex: () => tenFrame(8, 5), fact: 1,
   gen() { const a = ri(5, 9), b = ri(10 - a + 1, 9), need = 10 - a; return numProb(M(`${a} + ${b} = ?`), a + b, [`${M(a)} يحتاج ${M(need)} ليصبح 10.`, `نقسم ${M(b)} إلى ${M(need)} و${M(b - need)}.`, M(`${a} + ${need} = 10`), M(`10 + ${b - need} = ${a + b}`)], { vis: tenFrame(a, b) }); } },
 { id: "a3", t: "جمع عددين من رقمين بدون حمل", learn: `نجمع الآحاد مع الآحاد، والعشرات مع العشرات. ${M("32 + 45")}: ${M("2 + 5 = 7")} و${M("30 + 40 = 70")} ← 77.`,
   gen() { let a, b; do { a = ri(10, 89); b = ri(10, 89); } while ((a % 10) + (b % 10) >= 10 || a + b >= 100); return numProb(vert([a, b], "+"), a + b, addSteps(a, b)); } },
 { id: "a4", t: "الجمع مع الحمل", learn: `إذا كان مجموع خانة 10 أو أكثر، نكتب رقم الآحاد ونحمل 1 إلى الخانة التالية. ${M("47 + 35")}: ${M("7 + 5 = 12")} ← نكتب 2 ونحمل 1، ثم ${M("4 + 3 + 1 = 8")} ← 82.`,
   gen() { let a, b; do { a = ri(15, 99); b = ri(15, 99); } while ((a % 10) + (b % 10) < 10); return numProb(vert([a, b], "+"), a + b, addSteps(a, b), { bugs: [[noCarry(a, b), BUG.carry]] }); } },
 { id: "a5", t: "جمع الأعداد الكبيرة", learn: `نفس الطريقة لأي عدد: نرتب الأعداد عموديا ونبدأ من اليمين (الآحاد) نحو اليسار، ونحمل كلما احتجنا.`,
   gen() { const d = pick([3, 3, 4]), a = ri(10 ** (d - 1), 10 ** d - 1), b = ri(10 ** (d - 2), 10 ** d - 1); return numProb(vert([a, b], "+"), a + b, addSteps(a, b), { bugs: [[noCarry(a, b), BUG.carry]] }); } },
]);

unit("s", "الطرح", "➖", [
 { id: "s1", t: "الطرح حتى 10", learn: `الطرح يعني أن نأخذ من مجموعة. ${M("9 − 4")}: عندنا 9، نأخذ 4، يبقى 5. ويمكن أن نسأل: كم ينقص 4 لتصبح 9؟`, fact: 1,
   gen() { const a = ri(1, 10), b = ri(0, a); return numProb(M(`${a} − ${b} = ?`), a - b, [`نبدأ من ${M(a)} ونعدّ ${b} خطوات للخلف.`, `أو: ${M(`${b} + ? = ${a}`)} ← ${M(a - b)}`, M(`${a} − ${b} = ${a - b}`)], { vis: tenFrame(a - b, b, "var(--bad)") }); } },
 { id: "s2", t: "الطرح حتى 20", learn: `نطرح إلى 10 أولا. ${M("15 − 7")}: ${M("15 − 5 = 10")} ثم ${M("10 − 2 = 8")}. أو فكّر بالجمع: ${M("7 + 8 = 15")}.`, fact: 1,
   gen() { const a = ri(11, 18), b = ri(a - 9, 9), k = a - 10; return numProb(M(`${a} − ${b} = ?`), a - b, [`نطرح ${M(k)} أولا لنصل إلى 10: ${M(`${a} − ${k} = 10`)}`, `بقي أن نطرح ${M(b - k)}: ${M(`10 − ${b - k} = ${a - b}`)}`]); } },
 { id: "s3", t: "الطرح بدون استلاف", learn: `نطرح الآحاد من الآحاد، والعشرات من العشرات: ${M("68 − 23")} ← ${M("8 − 3 = 5")} و${M("6 − 2 = 4")} ← 45.`,
   gen() { let a, b; do { a = ri(20, 99); b = ri(10, a); } while ((a % 10) < (b % 10)); return numProb(vert([a, b], "−"), a - b, subSteps(a, b)); } },
 { id: "s4", t: "الطرح مع الاستلاف", learn: `إذا كان الرقم العلوي أصغر، نستلف 1 من الخانة التالية (= 10). ${M("52 − 27")}: ${M("2 − 7")} لا يمكن ← نستلف فيصبح ${M("12 − 7 = 5")}، والعشرات ${M("4 − 2 = 2")} ← 25.`,
   gen() { const d = pick([2, 2, 3, 3, 4]); let a, b; do { a = ri(10 ** (d - 1) + 10, 10 ** d - 1); b = ri(10, a - 1); } while ((a % 10) >= (b % 10)); return numProb(vert([a, b], "−"), a - b, subSteps(a, b), { bugs: [[absDigits(a, b), BUG.borrow]] }); } },
 { id: "s5", t: "مسائل كلامية: جمع وطرح", learn: `اقرأ المسألة وابحث: هل نضمّ أشياء (جمع) أم نأخذ أو نقارن (طرح)؟ كلمات مثل «بقي» و«الفرق» و«أكثر بكم» تعني غالبا الطرح.`,
   gen() { const k = ri(0, 3);
     if (k === 0) return wp((n, n2, it) => { const a = ri(5, 60), b = ri(3, 40); return numProb(`عند ${n} ${a} ${it[1]}، وأعطاه ${n2} ${b} ${it[1]} أخرى. كم أصبح عنده؟`, a + b, [`أعطاه ← تزيد ← جمع`, M(`${a} + ${b} = ${a + b}`)]); });
     if (k === 1) return wp((n, n2, it) => { const a = ri(20, 90), b = ri(3, a - 1); return numProb(`عند ${n} ${a} ${it[1]}. أكل أو أعطى ${b}. كم بقي؟`, a - b, [`«بقي» ← طرح`, M(`${a} − ${b} = ${a - b}`)]); });
     if (k === 2) return wp((n, n2) => { const a = ri(30, 200), b = ri(10, a - 5); return numProb(`مع ${n} ${a} ${CUR}، ومع ${n2} ${b} ${CUR}. بكم يزيد ما مع ${n}؟`, a - b, [`«بكم يزيد» ← نحسب الفرق ← طرح`, M(`${a} − ${b} = ${a - b}`)]); });
     return wp(n => { const p = ri(5, 50), q = ri(5, 50), pay = Math.ceil((p + q + 1) / 50) * 50; return numProb(`اشترى ${n} قميصا بـ ${p} ${CUR} وكتابا بـ ${q} ${CUR}، ودفع ${pay} ${CUR}. كم الباقي؟`, pay - p - q, [`المجموع: ${M(`${p} + ${q} = ${p + q}`)}`, `الباقي: ${M(`${pay} − ${p + q} = ${pay - p - q}`)}`]); }); } },
]);

const table = (lo, hi) => function () { const a = pick(lo), b = ri(1, 10); const [x, y] = Math.random() < .5 ? [a, b] : [b, a];
  return numProb(M(`${x} × ${y} = ?`), x * y, [`${M(`${x} × ${y}`)} يعني ${x} مجموعات في كل منها ${y}.`, `${M([...Array(Math.min(x, 10))].map(() => y).join(" + "))} = ${M(x * y)}`], Object.assign({ bugs: [[x + y, BUG.addmul]] }, x * y <= 40 && x <= 6 ? { vis: arrayDots(x, y) } : {})); };
unit("m", "الضرب", "✖️", [
 { id: "m1", t: "معنى الضرب", learn: `الضرب جمع متكرر. ${M("3 × 4")} يعني 3 صفوف في كل صف 4 ← ${M("4 + 4 + 4 = 12")}. الترتيب لا يهم: ${M("3 × 4 = 4 × 3")}.`, ex: () => arrayDots(3, 4),
   gen() { const r = ri(2, 5), c = ri(2, 6); return Math.random() < .5 ? numProb(`كم نقطة؟ (${r} صفوف، في كل صف ${c})`, r * c, [M(`${r} × ${c}`), M([...Array(r)].map(() => c).join(" + ") + " = " + r * c)], { vis: arrayDots(r, c) })
     : choice(`أي عملية ضرب تساوي ${M([...Array(r)].map(() => c).join(" + "))}؟`, `${r} × ${c}`, [`${r} × ${c}`, `${r} + ${c}`, `${c} × ${c}`, `${r + 1} × ${c}`], [`${c} مكررة ${r} مرات ← ${M(`${r} × ${c}`)}`]); } },
 { id: "m2", t: "جداول 2 و5 و10", learn: `×2 يعني الضعف. ×10: نضيف صفرا (${M("7 × 10 = 70")}). ×5 هو نصف ×10 (${M("7 × 5 = 35")}).`, fact: 1, gen: table([2, 5, 10]) },
 { id: "m3", t: "جداول 3 و4", learn: `×4 = الضعف ثم الضعف مرة أخرى: ${M("6 × 4")} ← ${M("6 × 2 = 12")} ← ${M("12 × 2 = 24")}. ×3 = ×2 ثم نضيف العدد مرة.`, fact: 1, gen: table([3, 4]) },
 { id: "m4", t: "جداول 6 إلى 9", learn: `استعمل ما تعرفه: ${M("7 × 8")} = ${M("7 × 4")} مرتين = 28 + 28 = 56. وجدول 9: ${M("9 × 6 = 60 − 6 = 54")}.`, fact: 1, gen: table([6, 7, 8, 9]) },
 { id: "m5", t: "ضرب عدد كبير في رقم واحد", learn: `نفكّك العدد: ${M("23 × 4")} = ${M("20 × 4 + 3 × 4")} = ${M("80 + 12 = 92")}.`,
   gen() { const a = ri(12, pick([99, 999])), b = ri(2, 9); const parts = String(a).split("").reverse().map((d, i) => +d * 10 ** i).filter(Boolean).reverse(); return numProb(M(`${a} × ${b} = ?`), a * b, [`نفكّك ${M(a)} = ${M(parts.join(" + "))}`, ...parts.map(p => M(`${p} × ${b} = ${p * b}`)), `نجمع: ${M(parts.map(p => p * b).join(" + ") + " = " + a * b)}`]); } },
 { id: "m6", t: "ضرب عددين من رقمين", learn: `نستعمل طريقة الشبكة: ${M("24 × 13")} = ${M("20×10 + 20×3 + 4×10 + 4×3")} = ${M("200 + 60 + 40 + 12 = 312")}.`,
   gen() { const a = ri(11, 99), b = ri(11, 99), at = a - a % 10, ao = a % 10, bt = b - b % 10, bo = b % 10; const ps = [[at, bt], [at, bo], [ao, bt], [ao, bo]].filter(p => p[0] && p[1]); return numProb(M(`${a} × ${b} = ?`), a * b, [`نفكّك: ${M(`${a} = ${at} + ${ao}`)} و${M(`${b} = ${bt} + ${bo}`)}`, ...ps.map(p => M(`${p[0]} × ${p[1]} = ${p[0] * p[1]}`)), `المجموع: ${M(ps.map(p => p[0] * p[1]).join(" + ") + " = " + a * b)}`]); } },
]);

function longDiv(a, b) {
  const ds = String(a).split("").map(Number); let r = 0, q = ""; const st = [];
  ds.forEach((d, i) => { const cur = r * 10 + d; const k = Math.floor(cur / b); if (q || k) { st.push(`${i ? `ننزل ${d} ← ` : ""}${M(`${cur} ÷ ${b} = ${k}`)} (${M(`${k} × ${b} = ${k * b}`)})، الباقي ${M(cur - k * b)}`); } q += k; r = cur - k * b; });
  return { q: +q, r, st };
}
unit("d", "القسمة", "➗", [
 { id: "d1", t: "معنى القسمة", learn: `القسمة توزيع بالتساوي. ${M("12 ÷ 3")}: نوزع 12 على 3 مجموعات ← في كل مجموعة 4.`, ex: () => groups(3, 4),
   gen() { const g = ri(2, 4), per = ri(2, 6), n = g * per; return wp((nm, n2, it) => numProb(`وزّع ${nm} ${n} ${it[1]} على ${g} أطفال بالتساوي. كم يأخذ كل طفل؟`, per, [M(`${n} ÷ ${g} = ${per}`), `تحقق: ${M(`${g} × ${per} = ${n}`)}`], { vis: groups(g, per) })); } },
 { id: "d2", t: "حقائق القسمة", learn: `القسمة عكس الضرب. لحساب ${M("56 ÷ 8")} اسأل: 8 ضرب كم = 56؟ ← 7.`, fact: 1,
   gen() { const b = ri(2, 10), q = ri(1, 10); return numProb(M(`${b * q} ÷ ${b} = ?`), q, [`اسأل: ${M(`${b} × ? = ${b * q}`)}`, M(`${b} × ${q} = ${b * q}`), `إذن ${M(`${b * q} ÷ ${b} = ${q}`)}`]); } },
 { id: "d3", t: "القسمة مع باقٍ", learn: `أحيانا لا تنقسم الأشياء تماما. ${M("17 ÷ 5")} = 3 والباقي 2، لأن ${M("5 × 3 = 15")} وبقي 2. الباقي دائما أصغر من المقسوم عليه.`,
   gen() { const b = ri(2, 9), q = ri(1, 9), r = ri(1, b - 1), a = b * q + r; return Object.assign(numProb(`${M(`${a} ÷ ${b}`)} = ؟ والباقي = ؟ <br><small>اكتب الباقي فقط</small>`, r, [`أكبر مضاعف لـ ${b} لا يتجاوز ${a}: ${M(`${b} × ${q} = ${b * q}`)}`, `الباقي: ${M(`${a} − ${b * q} = ${r}`)}`, `إذن ${M(`${a} ÷ ${b} = ${q}`)} والباقي ${M(r)}`]), { bugs: [[q, BUG.quot]] }); } },
 { id: "d4", t: "القسمة الطويلة", learn: `نقسم رقما رقما من اليسار: كم مرة يدخل المقسوم عليه؟ نكتب الناتج، نضرب، نطرح، ثم ننزل الرقم التالي.`,
   gen() { const b = ri(2, 9), q = ri(12, pick([99, 250])), a = b * q; const L = longDiv(a, b); return numProb(M(`${a} ÷ ${b} = ?`), q, [...L.st, `الناتج ${M(q)}`]); } },
]);

unit("f", "الكسور", "🍕", [
 { id: "f1", t: "ما هو الكسر؟", learn: `الكسر جزء من كل. ${F(3, 4)}: قسمنا الشيء إلى 4 أجزاء متساوية (المقام) وأخذنا 3 منها (البسط).`, ex: () => fracBar(3, 4),
   gen() { const d = ri(2, 10), n = ri(1, d); return { q: "ما الكسر الملوّن؟", type: "frac", a: { n, d }, exact: true, vis: fracBar(n, d), steps: [`عدد الأجزاء كلها = ${d} ← المقام`, `عدد الأجزاء الملوّنة = ${n} ← البسط`, `الكسر = ${F(n, d)}`] }; } },
 { id: "f2", t: "الكسور على خط الأعداد", learn: `بين 0 و1 نقسم المسافة إلى أجزاء متساوية حسب المقام. ${F(3, 4)} يعني 3 خطوات من 4 بين 0 و1. الكسر عدد مثل باقي الأعداد!`,
   gen() { const d = pick([2, 3, 4, 5, 6, 8, 10]), n = ri(1, d - 1); return { q: `اضغط على مكان ${F(n, d)} على خط الأعداد`, type: "line", a: n / d, line: { min: 0, max: 1, labels: [0, 1], ticks: d }, tol: 0.5 / d, steps: [`نقسم المسافة من 0 إلى 1 إلى ${d} أجزاء`, `نعدّ ${n} أجزاء من الصفر`] }; } },
 { id: "f3", t: "الكسور المتكافئة والتبسيط", learn: `${F(1, 2)} = ${F(2, 4)} = ${F(4, 8)}: نفس الكمية. نضرب أو نقسم البسط والمقام على نفس العدد. للتبسيط نقسم على أكبر قاسم مشترك.`, ex: () => fracBar(2, 4) + fracBar(1, 2),
   gen() { if (Math.random() < .5) { const d = ri(2, 6), n = ri(1, d - 1), g = fr(n, d); const k = ri(2, 5); return { q: `بسّط الكسر ${F(g.n * k, g.d * k)}`, type: "frac", a: g, simplest: true, steps: [`أكبر عدد يقسم ${g.n * k} و${g.d * k} هو ${k}`, `${F(g.n * k, g.d * k)} = ${F(`${g.n * k}÷${k}`, `${g.d * k}÷${k}`)} = ${F(g.n, g.d)}`] }; }
     const d = ri(2, 6), n = ri(1, d - 1), k = ri(2, 5); return numProb(`${F(n, d)} = ${F("؟", d * k)} <br><small>اكتب البسط الناقص</small>`, n * k, [`المقام ضُرب في ${k} (${M(`${d} × ${k} = ${d * k}`)})`, `نضرب البسط أيضا: ${M(`${n} × ${k} = ${n * k}`)}`]); } },
 { id: "f4", t: "مقارنة الكسور", learn: `إذا كان المقام نفسه: الأكبر بسطا هو الأكبر. وإلا نوحّد المقامات، أو نقارن بالضرب التبادلي: ${F("a", "b")} و${F("c", "d")} ← نقارن ${M("a×d")} مع ${M("c×b")}.`,
   gen() { let a, b, c, d; do { b = ri(2, 10); d = ri(2, 10); a = ri(1, b - 1); c = ri(1, d - 1); } while (a * d === c * b && Math.random() < .8); const s = a * d > c * b ? "&gt;" : a * d < c * b ? "&lt;" : "=";
     return choice(`اختر الرمز: ${F(a, b)} ${M("☐")} ${F(c, d)}`, s, ["&gt;", "&lt;", "="], [b === d ? `المقام نفسه ← نقارن البسط: ${a} و${c}` : `الضرب التبادلي: ${M(`${a} × ${d} = ${a * d}`)} و${M(`${c} × ${b} = ${c * b}`)}`, `${F(a, b)} ${M(s)} ${F(c, d)}`], { vis: fracBar(a, b, { w: 240 }) + fracBar(c, d, { w: 240, col: "var(--a2)" }) }); } },
 { id: "f5", t: "جمع وطرح الكسور (نفس المقام)", learn: `إذا كان المقام نفسه نجمع (أو نطرح) البسط فقط ونترك المقام: ${F(2, 7)} + ${F(3, 7)} = ${F(5, 7)}.`,
   gen() { const d = ri(3, 12), op = Math.random() < .5 ? "+" : "−"; let a = ri(1, d - 1), b = ri(1, d - 1); if (op === "−" && b > a) [a, b] = [b, a]; const n = op === "+" ? a + b : a - b;
     return { q: `${F(a, d)} ${M(op)} ${F(b, d)} = ?`, type: "frac", a: { n, d }, steps: [`المقام نفسه (${d}) ← نحسب البسط فقط: ${M(`${a} ${op} ${b} = ${n}`)}`, `الناتج ${F(n, d)}${gcd(n, d) > 1 && n ? ` = ${fstr(fr(n, d))}` : ""}`], bugs: op === "+" ? [[n / (2 * d), BUG.denom]] : [] }; } },
 { id: "f6", t: "جمع وطرح الكسور (مقامات مختلفة)", learn: `نوحّد المقامات أولا: ${F(1, 2)} + ${F(1, 3)} = ${F(3, 6)} + ${F(2, 6)} = ${F(5, 6)}.`,
   gen() { let b = ri(2, 8), d = ri(2, 8); while (d === b) d = ri(2, 8); const op = Math.random() < .5 ? "+" : "−"; let a = ri(1, b - 1), c = ri(1, d - 1); if (op === "−" && a * d < c * b) { [a, b, c, d] = [c, d, a, b]; }
     const L = lcm(b, d), A = a * L / b, C = c * L / d, n = op === "+" ? A + C : A - C;
     return { q: `${F(a, b)} ${M(op)} ${F(c, d)} = ?`, type: "frac", a: { n, d: L }, steps: [`المقام المشترك (أصغر مضاعف مشترك لـ ${b} و${d}) = ${L}`, `${F(a, b)} = ${F(A, L)} و ${F(c, d)} = ${F(C, L)}`, `${F(A, L)} ${M(op)} ${F(C, L)} = ${F(n, L)}${gcd(n, L) > 1 && n ? ` = ${fstr(fr(n, L))}` : ""}`], bugs: op === "+" ? [[(a + c) / (b + d), BUG.denom]] : [[(a - c) / Math.max(1, b - d), BUG.denom]] }; } },
 { id: "f7", t: "ضرب الكسور وقسمتها", learn: `الضرب: بسط × بسط، ومقام × مقام: ${F(2, 3)} × ${F(3, 4)} = ${F(6, 12)} = ${F(1, 2)}. القسمة: نقلب الكسر الثاني ونضرب.`,
   gen() { const a = ri(1, 6), b = ri(2, 7), c = ri(1, 6), d = ri(2, 7); if (Math.random() < .6) return { q: `${F(a, b)} ${M("×")} ${F(c, d)} = ?`, type: "frac", a: { n: a * c, d: b * d }, steps: [`البسط: ${M(`${a} × ${c} = ${a * c}`)}`, `المقام: ${M(`${b} × ${d} = ${b * d}`)}`, `${F(a * c, b * d)}${gcd(a * c, b * d) > 1 ? ` = ${fstr(fr(a * c, b * d))}` : ""}`] };
     return { q: `${F(a, b)} ${M("÷")} ${F(c, d)} = ?`, type: "frac", a: { n: a * d, d: b * c }, steps: [`نقلب الكسر الثاني: ${F(c, d)} ← ${F(d, c)}`, `${F(a, b)} × ${F(d, c)} = ${F(a * d, b * c)}${gcd(a * d, b * c) > 1 ? ` = ${fstr(fr(a * d, b * c))}` : ""}`], bugs: [[a * c / (b * d), BUG.flip]] }; } },
]);

unit("x", "العشرية والنسب المئوية", "💯", [
 { id: "x1", t: "الأعداد العشرية", learn: `الفاصلة تفصل الأعداد الكاملة عن الأجزاء. ${M("0.3")} = ثلاثة أعشار = ${F(3, 10)}، و${M("0.25")} = ${F(25, 100)}. ${M("2.5")} = اثنان ونصف.`, ex: () => fracBar(3, 10),
   gen() { const k = ri(0, 2); if (k === 0) { const n = ri(1, 9); return numProb(`اكتب ${F(n, 10)} كعدد عشري`, n / 10, [`${F(n, 10)} = ${n} أعشار = ${M("0." + n)}`], { vis: fracBar(n, 10), keys: "." }); }
     if (k === 1) { const n = ri(1, 99); return numProb(`اكتب ${F(n, 100)} كعدد عشري`, n / 100, [`${F(n, 100)} = ${n} من مئة = ${M((n / 100).toFixed(2))}`], { keys: "." }); }
     const a = r2(ri(1, 999) / 100), b = r2(ri(1, 999) / 100); if (a === b) return this.gen(); const s = a > b ? "&gt;" : "&lt;"; return choice(`اختر الرمز: ${M(`${a.toFixed(2)} ☐ ${b.toFixed(2)}`)}`, s, ["&gt;", "&lt;", "="], [`نقارن الأعداد الكاملة أولا، ثم الأعشار، ثم الأجزاء من مئة.`, M(`${a.toFixed(2)} ${s} ${b.toFixed(2)}`)]); } },
 { id: "x2", t: "جمع وطرح العشرية", learn: `نرتب الفواصل تحت بعضها، ثم نجمع أو نطرح كالعادة: ${M("3.45 + 1.2 = 4.65")}.`,
   gen() { const a = r2(ri(10, 999) / 100), b = r2(ri(10, 999) / 100), op = Math.random() < .5 ? "+" : "−"; const [x, y] = op === "−" && b > a ? [b, a] : [a, b]; const ans = r2(op === "+" ? x + y : x - y);
     return numProb(M(`${x.toFixed(2)} ${op} ${y.toFixed(2)} = ?`), ans, [`نرتب الفواصل عموديا:`, vert([x.toFixed(2), y.toFixed(2)], op, ans.toFixed(2))], { keys: "." }); } },
 { id: "x3", t: "ضرب وقسمة العشرية على 10 و100", learn: `×10: تتحرك الفاصلة خانة لليمين (${M("3.45 × 10 = 34.5")}). ÷10: خانة لليسار (${M("3.45 ÷ 10 = 0.345")}). ×100 أو ÷100: خانتين.`,
   gen() { const a = r2(ri(1, 9999) / 100), k = pick([10, 100, 1000]), mul = Math.random() < .5; const ans = mul ? r2(a * k) : Math.round(a / k * 1e6) / 1e6; const z = String(k).length - 1;
     return numProb(M(`${a} ${mul ? "×" : "÷"} ${k} = ?`), ans, [`${k} فيها ${z} أصفار ← الفاصلة تتحرك ${z} خانات ${mul ? "لليمين" : "لليسار"}`, M(`${a} ${mul ? "×" : "÷"} ${k} = ${ans}`)], { keys: "." }); } },
 { id: "x4", t: "النسبة المئوية", learn: `% تعني «من مئة». 50% = النصف، 25% = الربع، 10% = نقسم على 10. لحساب 30% من 80: 10% = 8، إذن 30% = 24.`,
   gen() { const p = pick([10, 20, 25, 50, 75, 5, 30, 40, 15]), base = pick([20, 40, 60, 80, 100, 120, 200, 240, 300, 400, 500]); const ans = p * base / 100;
     return numProb(`كم ${M(p + "%")} من ${M(base)}؟`, ans, [`10% من ${base} = ${M(base / 10)}`, p === 50 ? `50% = النصف ← ${M(ans)}` : p === 25 ? `25% = الربع ← ${M(`${base} ÷ 4 = ${ans}`)}` : `${p}% = ${M(`${p / 10} × ${base / 10} = ${ans}`)}`], { keys: ".", bugs: [[p * base, BUG.pct], [base - ans, "هذا ما يتبقى بعد طرح النسبة. المطلوب النسبة نفسها."]] }); } },
 { id: "x5", t: "التخفيضات والأسعار", learn: `في التخفيض: نحسب قيمة الخصم ثم نطرحها من السعر. قميص بـ 200 مع خصم 25%: الخصم 50، السعر الجديد 150.`,
   gen() { const price = pick([40, 60, 80, 100, 120, 150, 200, 250, 300, 400]), p = pick([10, 20, 25, 50, 30]); const disc = price * p / 100;
     return wp(n => numProb(`سعر حذاء ${price} ${CUR}، وعليه تخفيض ${M(p + "%")}. كم سيدفع ${n}؟`, price - disc, [`قيمة الخصم: ${M(`${p}% × ${price} = ${disc}`)}`, `السعر بعد الخصم: ${M(`${price} − ${disc} = ${price - disc}`)}`], { keys: ".", bugs: [[disc, BUG.disc]] })); } },
]);

unit("g", "الأعداد السالبة", "🌡️", [
 { id: "g1", t: "الأعداد السالبة وخط الأعداد", learn: `الأعداد السالبة أصغر من الصفر، مثل الحرارة تحت الصفر (−5°). على خط الأعداد تكون يسار الصفر. −8 أصغر من −2!`,
   gen() { if (Math.random() < .5) { const a = ri(-10, 10); return { q: `اضغط على مكان ${M(a)}`, type: "line", a, line: { min: -10, max: 10, labels: [-10, -5, 0, 5, 10], ticks: 20 }, tol: 0.6, keys: "-", steps: [`${a < 0 ? "عدد سالب ← يسار الصفر" : a > 0 ? "عدد موجب ← يمين الصفر" : "الصفر في المنتصف"}، على بعد ${Math.abs(a)} خطوات.`] }; }
     let a = ri(-20, 10), b = ri(-20, 10); if (a === b) b++; const s = a > b ? "&gt;" : "&lt;"; return choice(`اختر الرمز: ${M(`${a} ☐ ${b}`)}`, s, ["&gt;", "&lt;", "="], [`العدد الأبعد إلى اليمين على خط الأعداد هو الأكبر.`, M(`${a} ${s} ${b}`)]); } },
 { id: "g2", t: "جمع وطرح الأعداد السالبة", learn: `على خط الأعداد: جمع عدد موجب ← نتحرك يمينا، وطرحه ← يسارا. وطرح عدد سالب = جمع: ${M("5 − (−3) = 5 + 3 = 8")}.`,
   gen() { const a = ri(-12, 12), b = ri(-12, 12), op = Math.random() < .5 ? "+" : "−"; const bb = b < 0 ? `(${b})` : b; const ans = op === "+" ? a + b : a - b; const eff = op === "+" ? b : -b;
     return numProb(M(`${a} ${op} ${bb} = ?`), ans, [op === "−" && b < 0 ? `طرح سالب = جمع: ${M(`${a} + ${-b}`)}` : op === "+" && b < 0 ? `جمع سالب = طرح: ${M(`${a} − ${-b}`)}` : `نبدأ من ${M(a)}`, `نتحرك ${Math.abs(eff)} خطوات ${eff >= 0 ? "يمينا" : "يسارا"} ← ${M(ans)}`], { keys: "-", bugs: ans ? [[-ans, BUG.sign]] : [] }); } },
 { id: "g3", t: "ضرب وقسمة الأعداد السالبة", learn: `القاعدة: نفس الإشارتين ← موجب (${M("−3 × −4 = 12")}). إشارتان مختلفتان ← سالب (${M("−3 × 4 = −12")}).`,
   gen() { const a = ri(-10, 10) || 3, b = ri(-10, 10) || -2; if (Math.random() < .6) { const p = a * b; return numProb(M(`${a < 0 ? `(${a})` : a} × ${b < 0 ? `(${b})` : b} = ?`), p, [`${M(`${Math.abs(a)} × ${Math.abs(b)} = ${Math.abs(p)}`)}`, (a < 0) === (b < 0) ? "نفس الإشارتين ← موجب" : "إشارتان مختلفتان ← سالب", M(String(p))], { keys: "-", bugs: p ? [[-p, BUG.sign]] : [] }); }
     const p = a * b; return numProb(M(`${p < 0 ? `(${p})` : p} ÷ ${a < 0 ? `(${a})` : a} = ?`), b, [`${M(`${Math.abs(p)} ÷ ${Math.abs(a)} = ${Math.abs(b)}`)}`, (p < 0) === (a < 0) ? "نفس الإشارتين ← موجب" : "إشارتان مختلفتان ← سالب"], { keys: "-", bugs: b ? [[-b, BUG.sign]] : [] }); } },
]);

unit("o", "أولوية العمليات والقوى", "🧮", [
 { id: "o1", t: "ترتيب العمليات", learn: `الترتيب: (1) الأقواس، (2) القوى، (3) الضرب والقسمة من اليسار لليمين، (4) الجمع والطرح من اليسار لليمين. ${M("2 + 3 × 4 = 2 + 12 = 14")} وليس 20!`,
   gen() { const k = ri(0, 2), a = ri(2, 9), b = ri(2, 9), c = ri(2, 9);
     if (k === 0) return numProb(M(`${a} + ${b} × ${c} = ?`), a + b * c, [`الضرب أولا: ${M(`${b} × ${c} = ${b * c}`)}`, `ثم الجمع: ${M(`${a} + ${b * c} = ${a + b * c}`)}`], { bugs: [[(a + b) * c, BUG.order]] });
     if (k === 1) return numProb(M(`(${a} + ${b}) × ${c} = ?`), (a + b) * c, [`الأقواس أولا: ${M(`${a} + ${b} = ${a + b}`)}`, `ثم: ${M(`${a + b} × ${c} = ${(a + b) * c}`)}`], { bugs: [[a + b * c, BUG.order]] });
     const d = b * c; return numProb(M(`${a * 3} − ${d} ÷ ${b} = ?`), a * 3 - c, [`القسمة أولا: ${M(`${d} ÷ ${b} = ${c}`)}`, `ثم: ${M(`${a * 3} − ${c} = ${a * 3 - c}`)}`], { keys: "-", bugs: [[(a * 3 - d) / b, BUG.order]] }); } },
 { id: "o2", t: "المربعات والجذور", learn: `${M("5²")} = ${M("5 × 5 = 25")} (مربع العدد). الجذر التربيعي عكسه: ${M("√25 = 5")} لأن ${M("5 × 5 = 25")}.`, ex: () => grid(4, 4),
   gen() { const n = ri(1, 15); return Math.random() < .5 ? numProb(M(`${n}² = ?`), n * n, [M(`${n}² = ${n} × ${n} = ${n * n}`)], n <= 8 ? { vis: grid(n, n) } : {}) : numProb(M(`√${n * n} = ?`), n, [`أي عدد ضرب نفسه = ${n * n}؟`, M(`${n} × ${n} = ${n * n}`), M(`√${n * n} = ${n}`)]); } },
]);

unit("e", "الجبر", "🔤", [
 { id: "e1", t: "المتغيرات والتعويض", learn: `الحرف (مثل ${M("x")}) يمثل عددا. ${M("3x")} تعني ${M("3 × x")}. إذا كان ${M("x = 4")} فإن ${M("3x + 2 = 3 × 4 + 2 = 14")}.`,
   gen() { const x = ri(1, 10), a = ri(2, 9), b = ri(1, 15), op = Math.random() < .7 ? "+" : "−"; const v = op === "+" ? a * x + b : a * x - b;
     return numProb(`إذا كان ${M(`x = ${x}`)}، احسب ${M(`${a}x ${op} ${b}`)}`, v, [`نعوّض: ${M(`${a} × ${x} ${op} ${b}`)}`, `الضرب أولا: ${M(`${a * x} ${op} ${b} = ${v}`)}`], { keys: "-" }); } },
 { id: "e2", t: "معادلات بخطوة واحدة", learn: `المعادلة ميزان: ما نفعله لطرف نفعله للطرف الآخر. ${M("x + 5 = 12")} ← نطرح 5 من الطرفين ← ${M("x = 7")}.`,
   gen() { const x = ri(-5, 20), k = ri(0, 2); if (k === 0) { const a = ri(1, 20); return numProb(`حل المعادلة: ${M(`x + ${a} = ${x + a}`)}`, x, [`نطرح ${a} من الطرفين`, M(`x = ${x + a} − ${a} = ${x}`)], { keys: "-", bugs: [[x + 2 * a, BUG.inverse]] }); }
     if (k === 1) { const a = ri(1, 20); return numProb(`حل المعادلة: ${M(`x − ${a} = ${x - a}`)}`, x, [`نضيف ${a} للطرفين`, M(`x = ${x - a} + ${a} = ${x}`)], { keys: "-", bugs: [[x - 2 * a, BUG.inverse]] }); }
     const a = ri(2, 9); return numProb(`حل المعادلة: ${M(`${a}x = ${a * x}`)}`, x, [`نقسم الطرفين على ${a}`, M(`x = ${a * x} ÷ ${a} = ${x}`)], { keys: "-", bugs: [[a * a * x, BUG.inverse], [a * x - a, BUG.inverse]] }); } },
 { id: "e3", t: "معادلات بخطوتين", learn: `${M("2x + 3 = 11")}: أولا نتخلص من +3 (نطرح 3) ← ${M("2x = 8")}، ثم نقسم على 2 ← ${M("x = 4")}. تحقق دائما بالتعويض!`,
   gen() { const x = ri(-5, 12), a = ri(2, 9), b = ri(1, 20), op = Math.random() < .6 ? "+" : "−"; const r = op === "+" ? a * x + b : a * x - b;
     return numProb(`حل المعادلة: ${M(`${a}x ${op} ${b} = ${r}`)}`, x, [`${op === "+" ? `نطرح ${b} من` : `نضيف ${b} إلى`} الطرفين: ${M(`${a}x = ${a * x}`)}`, `نقسم على ${a}: ${M(`x = ${x}`)}`, `تحقق: ${M(`${a} × ${x} ${op} ${b} = ${r}`)} ✓`], { keys: "-", bugs: [[(op === "+" ? r + b : r - b) / a, BUG.inverse], [r / a - (op === "+" ? b : -b), "اقسم الطرفين كاملين: ابدأ بالتخلص من العدد المضاف أو المطروح، ثم اقسم."]] }); } },
 { id: "e4", t: "تبسيط العبارات الجبرية", learn: `نجمع الحدود المتشابهة فقط: ${M("3x + 5 + 2x = 5x + 5")}. لا نجمع ${M("x")} مع عدد بدون ${M("x")}.`,
   gen() { const a = ri(1, 9), b = ri(1, 9), c = ri(1, 12), d = ri(1, 12); const A = a + b, C = c + d; const right = `${A}x + ${C}`;
     return choice(`بسّط: ${M(`${a}x + ${c} + ${b}x + ${d}`)}`, right, [right, `${A + C}x`, `${a + c}x + ${b + d}`, `${A}x + ${C + 1}`, `${A * C}x`].slice(0, 4), [`حدود x: ${M(`${a}x + ${b}x = ${A}x`)}`, `الأعداد: ${M(`${c} + ${d} = ${C}`)}`, M(right)]); } },
]);

unit("h", "الهندسة والقياس", "📐", [
 { id: "h1", t: "المحيط", learn: `المحيط = طول الحدود من الخارج. محيط المستطيل = ${M("2 × (الطول + العرض)")}. مثل طول سياج حول حديقة.`, ex: () => rectShape(6, 4, "م"),
   gen() { const w = ri(2, 20), h = ri(2, 15); return numProb("ما محيط المستطيل؟ (بالمتر)", 2 * (w + h), [`المحيط = ${M(`${w} + ${h} + ${w} + ${h}`)}`, `= ${M(`2 × (${w} + ${h}) = ${2 * (w + h)}`)} م`], { vis: rectShape(w, h, "م"), bugs: [[w * h, BUG.area], [w + h, "هذا نصف المحيط فقط: للمستطيل 4 أضلاع، فنضرب في 2."]] }); } },
 { id: "h2", t: "مساحة المستطيل", learn: `المساحة = عدد المربعات التي تغطي الشكل. مساحة المستطيل = ${M("الطول × العرض")}، وتقاس بالمتر المربع (م²).`, ex: () => grid(5, 3),
   gen() { const w = ri(2, 12), h = ri(2, 9); return numProb(`ما مساحة المستطيل؟ (م²)`, w * h, [`المساحة = الطول × العرض`, M(`${w} × ${h} = ${w * h}`) + " م²"], { vis: w <= 10 && h <= 8 ? grid(w, h) : rectShape(w, h, "م"), bugs: [[2 * (w + h), BUG.perim]] }); } },
 { id: "h3", t: "مساحة المثلث", learn: `المثلث نصف مستطيل! مساحته = ${M("(القاعدة × الارتفاع) ÷ 2")}.`,
   gen() { const b = 2 * ri(2, 10), h = ri(2, 12); return numProb("ما مساحة المثلث؟ (سم²)", b * h / 2, [`المساحة = (القاعدة × الارتفاع) ÷ 2`, M(`(${b} × ${h}) ÷ 2 = ${b * h} ÷ 2 = ${b * h / 2}`)], { vis: triShape(b, h, "سم"), bugs: [[b * h, BUG.half]] }); } },
 { id: "h4", t: "الدائرة", learn: `π ≈ 3.14. محيط الدائرة = ${M("2 × π × نصف القطر")}، ومساحتها = ${M("π × نصف القطر²")}.`,
   gen() { const r = ri(1, 10); if (Math.random() < .5) { const a = r2(2 * 3.14 * r); return numProb(`محيط دائرة نصف قطرها ${r} سم؟ (استعمل π = 3.14)`, a, [M(`2 × 3.14 × ${r} = ${a}`)], { vis: circleShape(r, "سم"), keys: ".", tol: 0.011 }); }
     const a = r2(3.14 * r * r); return numProb(`مساحة دائرة نصف قطرها ${r} سم؟ (استعمل π = 3.14)`, a, [M(`3.14 × ${r}² = 3.14 × ${r * r} = ${a}`)], { vis: circleShape(r, "سم"), keys: ".", tol: 0.011 }); } },
]);

unit("l", "رياضيات الحياة اليومية", "🛒", [
 { id: "l1", t: "النقود والباقي", learn: `لحساب الباقي: المبلغ المدفوع − الثمن. للتحقق اجمع الثمن والباقي فيجب أن يساوي المدفوع.`,
   gen() { const items = ri(2, 3), ps = [...Array(items)].map(() => r2(ri(5, 95) / 1 + pick([0, 0.5, 0.25, 0.75]))), tot = r2(ps.reduce((a, b) => a + b, 0)), pay = Math.ceil(tot / 50) * 50 + (Math.random() < .3 ? 50 : 0);
     return wp(n => numProb(`اشترى ${n} أغراضا بالأسعار: ${M(ps.join(" ، "))} ${CUR}، ودفع ${pay} ${CUR}. كم الباقي؟`, r2(pay - tot), [`المجموع: ${M(`${ps.join(" + ")} = ${tot}`)}`, `الباقي: ${M(`${pay} − ${tot} = ${r2(pay - tot)}`)}`], { keys: "." })); } },
 { id: "l2", t: "الوقت", learn: `الساعة = 60 دقيقة، واليوم = 24 ساعة. ساعتان ونصف = ${M("2 × 60 + 30 = 150")} دقيقة.`,
   gen() { const k = ri(0, 2); if (k === 0) { const h = ri(1, 5), m = pick([0, 15, 30, 45, 10, 20]); return numProb(`كم دقيقة في ${h} ساعة و${m} دقيقة؟`, h * 60 + m, [M(`${h} × 60 = ${h * 60}`), M(`${h * 60} + ${m} = ${h * 60 + m}`)]); }
     if (k === 1) { const s = ri(6, 20), sm = pick([0, 15, 30, 45]), dur = ri(30, 200); const end = s * 60 + sm + dur; return numProb(`بدأ فيلم الساعة ${s}:${String(sm).padStart(2, "0")} ومدته ${dur} دقيقة. في أي ساعة ينتهي؟ <br><small>اكتب الساعة فقط (بدون الدقائق)</small>`, Math.floor(end / 60) % 24, [`${dur} دقيقة = ${Math.floor(dur / 60)} ساعة و${dur % 60} دقيقة`, `${s}:${String(sm).padStart(2, "0")} + ${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, "0")} = ${Math.floor(end / 60) % 24}:${String(end % 60).padStart(2, "0")}`]); }
     const m = ri(2, 12) * 30; return numProb(`كم ساعة في ${m} دقيقة؟`, m / 60, [M(`${m} ÷ 60 = ${m / 60}`)], { keys: "." }); } },
 { id: "l3", t: "النسبة والتناسب", learn: `إذا كان 3 أقلام بـ 12 درهما، فثمن القلم الواحد ${M("12 ÷ 3 = 4")}. ثم نضرب لأي عدد: 5 أقلام = 20. هذه «طريقة الوحدة».`,
   gen() { const u = ri(2, 15), a = ri(2, 6), b = ri(2, 12); if (Math.random() < .6) return wp((n, n2, it) => numProb(`${a} ${it[1]} ثمنها ${a * u} ${CUR}. كم ثمن ${b}؟`, b * u, [`ثمن الواحدة: ${M(`${a * u} ÷ ${a} = ${u}`)}`, `ثمن ${b}: ${M(`${b} × ${u} = ${b * u}`)}`]));
     const p1 = ri(10, 30), q1 = ri(2, 5), p2 = ri(10, 30), q2 = ri(2, 5); const u1 = p1 / q1, u2 = p2 / q2; if (Math.abs(u1 - u2) < 0.01) return this.gen(); const best = u1 < u2 ? "العرض أ" : "العرض ب";
     return choice(`أيهما أرخص؟ العرض أ: ${q1} علب بـ ${p1} ${CUR}. العرض ب: ${q2} علب بـ ${p2} ${CUR}.`, best, ["العرض أ", "العرض ب"], [`أ: ${M(`${p1} ÷ ${q1} ≈ ${u1.toFixed(2)}`)} للعلبة`, `ب: ${M(`${p2} ÷ ${q2} ≈ ${u2.toFixed(2)}`)} للعلبة`, `${best} أرخص للعلبة الواحدة`]); } },
 { id: "l4", t: "المتوسط الحسابي", learn: `المتوسط = مجموع القيم ÷ عددها. درجات 12، 15، 18 ← ${M("(12 + 15 + 18) ÷ 3 = 15")}.`,
   gen() { const k = ri(3, 5); let v = [...Array(k)].map(() => ri(5, 30)); const s = v.reduce((a, b) => a + b, 0), rem = s % k; v[0] += (k - rem) % k; const S = s + (k - rem) % k;
     return numProb(`ما المتوسط الحسابي للأعداد: ${M(v.join(" ، "))}؟`, S / k, [`المجموع: ${M(`${v.join(" + ")} = ${S}`)}`, `العدد: ${k}`, M(`${S} ÷ ${k} = ${S / k}`)]); } },
]);

function coordPlane(x, y) {
  const S = 22, O = 5 * S + 14; let b = "";
  for (let i = -5; i <= 5; i++) { b += `<line x1="${O + i * S}" y1="14" x2="${O + i * S}" y2="${O * 2 - 14}" stroke="var(--line)"/><line x1="14" y1="${O + i * S}" x2="${O * 2 - 14}" y2="${O + i * S}" stroke="var(--line)"/>`;
    if (i) b += `<text x="${O + i * S}" y="${O + 15}" font-size="10" text-anchor="middle" fill="var(--mute)">${i}</text><text x="${O - 8}" y="${O - i * S + 4}" font-size="10" text-anchor="end" fill="var(--mute)">${i}</text>`; }
  b += `<line x1="14" y1="${O}" x2="${O * 2 - 14}" y2="${O}" stroke="var(--ink)" stroke-width="2"/><line x1="${O}" y1="14" x2="${O}" y2="${O * 2 - 14}" stroke="var(--ink)" stroke-width="2"/>`;
  b += `<text x="${O * 2 - 12}" y="${O - 6}" font-size="13" fill="var(--ink)">x</text><text x="${O + 6}" y="20" font-size="13" fill="var(--ink)">y</text>`;
  b += `<circle cx="${O + x * S}" cy="${O - y * S}" r="7" fill="var(--bad)"/>`;
  return svg(O * 2, O * 2, b);
}
function triAngles(a, b) {
  return svg(300, 170, `<polygon points="30,150 270,150 120,25" fill="var(--a1)" fill-opacity=".15" stroke="var(--a1)" stroke-width="3"/>
   <text x="52" y="142" font-size="15" fill="var(--ink)">${a}°</text><text x="222" y="142" font-size="15" fill="var(--ink)">${b}°</text><text x="113" y="58" font-size="15" fill="var(--bad)">؟</text>`);
}
unit("z", "خطوة أبعد", "🚀", [
 { id: "z1", t: "تحويل الوحدات", learn: `1 كم = 1000 م، 1 م = 100 سم، 1 كغ = 1000 غ، 1 لتر = 1000 مل. من الوحدة الكبيرة إلى الصغيرة نضرب، ومن الصغيرة إلى الكبيرة نقسم.`,
   gen() { const U2 = [["كم", "م", 1000], ["م", "سم", 100], ["كغ", "غ", 1000], ["لتر", "مل", 1000], ["ساعة", "دقيقة", 60]]; const [big, small, k] = pick(U2);
     if (Math.random() < .5) { const v = pick([1, 2, 3, 5, 0.5, 1.5, 2.5, 4, 7]); return numProb(`${M(v)} ${big} = ؟ ${small}`, r2(v * k), [`1 ${big} = ${k} ${small}`, `من الكبيرة إلى الصغيرة ← نضرب: ${M(`${v} × ${k} = ${r2(v * k)}`)}`], { keys: ".", bugs: [[r2(v / k), "حوّلت في الاتجاه المعاكس: من الوحدة الكبيرة إلى الصغيرة نضرب."]] }); }
     const v = pick([1, 2, 3, 4, 5, 6, 8, 10, 15]) * k / pick([1, 2, 4]); return numProb(`${M(v)} ${small} = ؟ ${big}`, r2(v / k), [`1 ${big} = ${k} ${small}`, `من الصغيرة إلى الكبيرة ← نقسم: ${M(`${v} ÷ ${k} = ${r2(v / k)}`)}`], { keys: ".", bugs: [[v * k, "حوّلت في الاتجاه المعاكس: من الوحدة الصغيرة إلى الكبيرة نقسم."]] }); } },
 { id: "z2", t: "الزيادة والنقصان بالنسبة المئوية", learn: `زيادة 20% على 50: الزيادة ${M("50 × 20 ÷ 100 = 10")} ← الجديد 60. ولحساب نسبة التغير: (الفرق ÷ القيمة الأصلية) × 100.`,
   gen() { const base = pick([20, 40, 50, 80, 100, 120, 200, 250, 400, 500]), p = pick([10, 20, 25, 50, 5, 30]);
     if (Math.random() < .55) { const up = Math.random() < .5, ch = base * p / 100, nv = up ? base + ch : base - ch; return numProb(`${up ? "ارتفع" : "انخفض"} سعر من ${base} ${CUR} بنسبة ${M(p + "%")}. كم أصبح السعر؟`, nv, [`مقدار التغير: ${M(`${base} × ${p} ÷ 100 = ${ch}`)}`, `${up ? "نضيف" : "نطرح"}: ${M(`${base} ${up ? "+" : "−"} ${ch} = ${nv}`)}`], { keys: ".", bugs: [[ch, "هذا مقدار التغير فقط. أضفه إلى السعر الأصلي أو اطرحه منه."], [up ? base - ch : base + ch, "انتبه: هل السعر ارتفع أم انخفض؟"]] }); }
     const nv = base + base * p / 100; return numProb(`كان عدد الزوار ${base} وأصبح ${nv}. ما نسبة الزيادة (%)؟`, p, [`الفرق: ${M(`${nv} − ${base} = ${nv - base}`)}`, `النسبة: ${M(`${nv - base} ÷ ${base} × 100 = ${p}`)}%`], { keys: ".", bugs: [[nv - base, "هذا الفرق. النسبة = الفرق ÷ القيمة الأصلية × 100."]] }); } },
 { id: "z3", t: "معادلات بالمتغير في الطرفين", learn: `${M("5x + 2 = 2x + 11")}: نجمع حدود x في طرف (نطرح 2x) ← ${M("3x + 2 = 11")} ← ${M("3x = 9")} ← ${M("x = 3")}.`,
   gen() { const x = ri(-6, 10); let a = ri(2, 9), c = ri(1, 8); if (a === c) a++; const b = ri(-10, 15), d = a * x + b - c * x; const sg = v => v < 0 ? `− ${-v}` : `+ ${v}`;
     return numProb(`حل: ${M(`${a}x ${sg(b)} = ${c}x ${sg(d)}`)}`, x, [`نطرح ${c}x من الطرفين: ${M(`${a - c}x ${sg(b)} = ${d}`)}`, `${b >= 0 ? `نطرح ${b}` : `نضيف ${-b}`}: ${M(`${a - c}x = ${d - b}`)}`, `نقسم على ${a - c}: ${M(`x = ${x}`)}`], { keys: "-", bugs: [[(d - b) / (a + c), "عند نقل حد x إلى الطرف الآخر نطرحه، لا نجمعه."]] }); } },
 { id: "z4", t: "الاحتمالات", learn: `الاحتمال = عدد النتائج المطلوبة ÷ عدد كل النتائج. كيس فيه 3 كرات حمراء و5 زرقاء: احتمال سحب حمراء = ${F(3, 8)}.`,
   gen() { if (Math.random() < .6) { const r = ri(1, 9), bl = ri(1, 9), g = ri(0, 5), tot = r + bl + g; const want = pick([["حمراء", r], ["زرقاء", bl]]); return { q: `كيس فيه ${r} كرات حمراء 🔴 و${bl} زرقاء 🔵${g ? ` و${g} خضراء 🟢` : ""}. ما احتمال سحب كرة ${want[0]}؟`, type: "frac", a: { n: want[1], d: tot }, steps: [`عدد الكرات ${want[0]} = ${want[1]}`, `عدد كل الكرات = ${tot}`, `الاحتمال = ${F(want[1], tot)}`], bugs: [[want[1] / (tot - want[1]), "المقام هو عدد كل الكرات، وليس عدد الكرات الأخرى فقط."]] }; }
     const k = pick([[1, 6, "عدد زوجي", 3], [1, 6, "العدد 6", 1], [1, 6, "عدد أكبر من 4", 2], [1, 6, "عدد أصغر من 3", 2]]); return { q: `نرمي حجر نرد 🎲 (1 إلى 6). ما احتمال الحصول على ${k[2]}؟`, type: "frac", a: { n: k[3], d: 6 }, steps: [`النتائج الممكنة: 1، 2، 3، 4، 5، 6 (6 نتائج)`, `النتائج المطلوبة: ${k[3]}`, `الاحتمال = ${F(k[3], 6)}`] }; } },
 { id: "z5", t: "زوايا المثلث", learn: `مجموع زوايا أي مثلث = 180°. إذا عرفنا زاويتين: الثالثة = 180 − مجموعهما.`,
   gen() { const a = ri(25, 90), b = ri(20, 150 - a); return numProb("كم درجة الزاوية المجهولة؟", 180 - a - b, [`مجموع الزوايا = 180°`, M(`180 − ${a} − ${b} = ${180 - a - b}`) + "°"], { vis: triAngles(a, b), bugs: [[360 - a - b, "مجموع زوايا المثلث 180° وليس 360° (هذا مجموع زوايا الرباعي)."], [a + b, "هذا مجموع الزاويتين المعروفتين. اطرحه من 180."]] }); } },
 { id: "z6", t: "التقسيم بنسبة", learn: `قسّم 30 بنسبة 2:3 ← مجموع الأجزاء 5 ← الجزء الواحد ${M("30 ÷ 5 = 6")} ← النصيبان ${M("12")} و${M("18")}.`,
   gen() { const a = ri(1, 5), b = ri(1, 6), u = ri(2, 20), tot = (a + b) * u; return wp((n, n2) => numProb(`قسّم ${n} و${n2} مبلغ ${tot} ${CUR} بنسبة ${M(`${a} : ${b}`)}. كم نصيب ${n2}؟`, b * u, [`مجموع الأجزاء: ${M(`${a} + ${b} = ${a + b}`)}`, `الجزء الواحد: ${M(`${tot} ÷ ${a + b} = ${u}`)}`, `نصيب ${n2}: ${M(`${b} × ${u} = ${b * u}`)}`], { bugs: [[a * u, "هذا نصيب الشخص الأول."], [tot / b, "اقسم على مجموع الأجزاء أولا، لا على جزء واحد."]] })); } },
 { id: "z7", t: "القوى (الأسس)", learn: `${M("2⁴ = 2 × 2 × 2 × 2 = 16")}. عند ضرب قوى لنفس الأساس نجمع الأسس: ${M("2³ × 2² = 2⁵")}.`,
   gen() { const sup = n => String(n).split("").map(d => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join(""); if (Math.random() < .5) { const b = ri(2, 5), e = ri(2, b === 2 ? 6 : 3); return numProb(M(`${b}${sup(e)} = ?`), b ** e, [M(`${b}${sup(e)} = ${Array(e).fill(b).join(" × ")} = ${b ** e}`)], { bugs: [[b * e, `${M(b + sup(e))} لا تعني ${M(`${b} × ${e}`)}، بل ضرب ${b} في نفسه ${e} مرات.`]] }); }
     const b = ri(2, 9), m = ri(2, 7), n = ri(2, 7); return numProb(`${M(`${b}${sup(m)} × ${b}${sup(n)} = ${b}<sup>?</sup>`)} <br><small>اكتب الأس</small>`, m + n, [`نفس الأساس ← نجمع الأسس: ${M(`${m} + ${n} = ${m + n}`)}`], { bugs: [[m * n, "عند الضرب نجمع الأسس، لا نضربها."]] }); } },
 { id: "z8", t: "المستوى الإحداثي", learn: `كل نقطة لها إحداثيان ${M("(x, y)")}: أولا نتحرك أفقيا (x) ثم عموديا (y). النقطة (3, −2): 3 يمينا ثم 2 للأسفل.`, ex: () => coordPlane(3, -2),
   gen() { let x = ri(-5, 5), y = ri(-5, 5); if (x === y) y = -y || 2; const right = `(${x}, ${y})`; return choice("ما إحداثيات النقطة الحمراء؟", right, [right, `(${y}, ${x})`, `(${-x}, ${y})`, `(${x}, ${-y})`], [`أفقيا (x): ${x > 0 ? x + " يمينا" : x < 0 ? -x + " يسارا" : "على المحور"}`, `عموديا (y): ${y > 0 ? y + " للأعلى" : y < 0 ? -y + " للأسفل" : "على المحور"}`, `الإحداثيات ${M(right)}`], { vis: coordPlane(x, y), bugs: [[`(${y}, ${x})`, "عكست الترتيب: الإحداثي الأفقي x يُكتب أولا ثم y."]] }); } },
]);

window.UNITS = U;
window.MATHUTIL = { svg, tenFrame, fracBar, F, M, gcd, ri, pick, shuffle };
})();
