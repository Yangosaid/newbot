/* 🗣️ commentator.js: what the live voice of the maths game says (build 294)

   Until build 293 the voice drew ready-made sentences from a bag for each kind of moment. Here the sentence is made
   on the spot from what is happening in this live:
     1. the game tells it everything (each question, right and wrong answer, the ranking, the countries);
     2. it remembers: who answered when, who missed the last one, the fastest time so far, how often the lead changed,
        which mistakes this crowd makes, what it said itself and when;
     3. at each moment it lists what could be said now (an "observation": subject, interest, facts), prefers the most
        interesting one that it has not talked about lately, and may also stay silent;
     4. the words come from a small grammar; out of a dozen ways to say it, the one that repeats least of what was said in
        the last 400 lines (three words at a time) is used.
   It is a set of rules, not a language model: everything it says is a fact it was given or worked out, offline.
   It never says it is a person, never asks for gifts, likes or follows, and uses no "he" or "she" for viewers.
   No page, no sound here: text only, so it can be tested in Node (tools/math-tests/commentator.test.js). */
(function (root) {
"use strict";

/* ---------- numbers in words ----------
   The voice gets words, not digits: in the trials "1,250" was heard as 1050 and "3 × 2" lost its sign */
var E1 = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
var E10 = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
function en(n) {
  n = Math.round(n); if (n < 0) return "minus " + en(-n); if (n < 20) return E1[n];
  if (n < 100) return E10[n / 10 | 0] + (n % 10 ? "-" + E1[n % 10] : "");
  if (n < 1000) return E1[n / 100 | 0] + " hundred" + (n % 100 ? " and " + en(n % 100) : "");
  if (n < 1e6) return en(n / 1000 | 0) + " thousand" + (n % 1000 ? (n % 1000 < 100 ? " and " : " ") + en(n % 1000) : "");
  return en(n / 1e6 | 0) + " million" + (n % 1e6 ? " " + en(n % 1e6) : "");
}
var EO = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
function enO(n) { return en(n).replace(/([a-z]+)$/, function (w) { return EO[w] || (/y$/.test(w) ? w.slice(0, -1) + "ieth" : w + "th"); }); }
var S1 = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split(" ");
var S10 = ["", "", "", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"];
var S100 = ["", "ciento", "doscientos", "trescientos", "cuatrocientos", "quinientos", "seiscientos", "setecientos", "ochocientos", "novecientos"];
function es(n) {
  n = Math.round(n); if (n < 0) return "menos " + es(-n); if (n < 30) return S1[n];
  if (n < 100) return S10[n / 10 | 0] + (n % 10 ? " y " + S1[n % 10] : ""); if (n === 100) return "cien";
  if (n < 1000) return S100[n / 100 | 0] + (n % 100 ? " " + es(n % 100) : "");
  if (n < 1e6) return (n < 2000 ? "mil" : esN(n / 1000 | 0) + " mil") + (n % 1000 ? " " + es(n % 1000) : "");
  return (n < 2e6 ? "un millón" : esN(n / 1e6 | 0) + " millones") + (n % 1e6 ? " " + es(n % 1e6) : "");
}
/* before a noun: un punto, veintiún puntos, treinta y un puntos */
function esN(n) { return es(n).replace(/veintiuno$/, "veintiún").replace(/uno$/, "un"); }
var SO = ["", "primer", "segundo", "tercer", "cuarto", "quinto", "sexto", "séptimo", "octavo", "noveno", "décimo"];
function esO(n) { return SO[n] || "número " + es(n); }

/* seconds as a person would say them */
function secs(x, L, exact, R) {
  var w = L === "es" ? es : en, one = L === "es" ? "un segundo" : "one second", s = L === "es" ? " segundos" : " seconds";
  x = Math.max(.1, x); var i = Math.floor(x), f = Math.round((x - i) * 10); if (f === 10) { i++; f = 0; }
  if (x >= 9.95) return w(Math.round(x)) + s;
  if (x < 1) return L === "es" ? "menos de un segundo" : "under a second"; if (!f) return i === 1 ? one : w(i) + s;
  if (!exact && R() < .4) {
    if (f <= 3 && i >= 1) return (L === "es" ? "poco más de " : "just over ") + (i === 1 ? one : w(i) + s);
    if (f >= 7) return (L === "es" ? "menos de " : "under ") + w(i + 1) + s;
  }
  return w(i) + (L === "es" ? " coma " : " point ") + w(f) + s;
}

/* ---------- names a voice can read ----------
   One name in four was unreadable (2,964 names of the lives of 21 Dec – 1 Jan): letters from the mathematical alphabets
   (𝓛𝓾𝓬𝔂), small capitals, Cyrillic, Greek. They are turned into plain letters; a name that is only signs or digits stays unsaid,
   and so does "user" + digits (TikTok's own default name) and a rude one */
var CYR = { "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "yo", "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya", "і": "i", "ї": "yi", "є": "ye", "ґ": "g", "ў": "u", "ќ": "k", "ђ": "dj", "ј": "j", "љ": "lj", "њ": "nj", "ћ": "c", "џ": "dz", "қ": "k", "ғ": "g", "ң": "ng", "ө": "o", "ұ": "u", "ү": "u", "ә": "a", "һ": "h" };
var GRK = { "α": "a", "β": "v", "γ": "g", "δ": "d", "ε": "e", "ζ": "z", "η": "i", "θ": "th", "ι": "i", "κ": "k", "λ": "l", "μ": "m", "ν": "n", "ξ": "x", "ο": "o", "π": "p", "ρ": "r", "σ": "s", "ς": "s", "τ": "t", "υ": "y", "φ": "f", "χ": "h", "ψ": "ps", "ω": "o" };
var LAT = { "ı": "i", "ł": "l", "ø": "o", "đ": "d", "ð": "d", "þ": "th", "æ": "ae", "œ": "oe", "ß": "ss", "ħ": "h", "ŋ": "n", "ɑ": "a", "ɒ": "a", "ɐ": "a", "ʌ": "a", "ᴀ": "a", "ʙ": "b", "ɓ": "b", "ᴄ": "c", "ɔ": "o", "ᴅ": "d", "ɖ": "d", "ɗ": "d", "ᴇ": "e", "ǝ": "e", "ə": "e", "ɛ": "e", "ɜ": "e", "ꜰ": "f", "ɢ": "g", "ɠ": "g", "ʜ": "h", "ɦ": "h", "ɪ": "i", "ɨ": "i", "ᴊ": "j", "ʝ": "j", "ᴋ": "k", "ƙ": "k", "ʟ": "l", "ɭ": "l", "ᴍ": "m", "ɱ": "m", "ɴ": "n", "ɲ": "n", "ᴏ": "o", "ɵ": "o", "ᴘ": "p", "ƥ": "p", "ǫ": "q", "ʀ": "r", "ɾ": "r", "ɹ": "r", "ꜱ": "s", "ʂ": "s", "ᴛ": "t", "ʈ": "t", "ƭ": "t", "ᴜ": "u", "ʊ": "u", "ᴠ": "v", "ʋ": "v", "ᴡ": "w", "ʏ": "y", "ʎ": "y", "ᴢ": "z", "ʐ": "z", "ʑ": "z" };
/* the Arabic names met most often; another one in Arabic letters stays unsaid (the line is then made without a name) */
var ARN = { "محمد": "Mohamed", "احمد": "Ahmed", "محمود": "Mahmoud", "مصطفي": "Mustafa", "علي": "Ali", "عمر": "Omar", "عمرو": "Amr", "حسن": "Hassan", "حسين": "Hussein", "خالد": "Khaled", "يوسف": "Youssef", "ابراهيم": "Ibrahim", "اسماعيل": "Ismail", "عبدالله": "Abdullah", "عبد الله": "Abdullah", "كريم": "Karim", "سعيد": "Said", "ياسين": "Yassin", "حمزه": "Hamza", "ايمن": "Ayman", "امين": "Amin", "طارق": "Tarek", "زياد": "Ziad", "انس": "Anas", "بلال": "Bilal", "مريم": "Mariam", "فاطمه": "Fatima", "عايشه": "Aisha", "عائشه": "Aisha", "ساره": "Sara", "نور": "Nour", "سلمي": "Salma", "ليلي": "Leila", "هدي": "Huda", "زينب": "Zeinab", "خديجه": "Khadija", "اسماء": "Asmaa", "ايمان": "Iman", "رنا": "Rana", "دعاء": "Doaa", "سميره": "Samira", "رشيد": "Rachid", "مهدي": "Mehdi", "سامي": "Sami", "نبيل": "Nabil", "وليد": "Walid", "فيصل": "Faisal", "سلطان": "Sultan", "فهد": "Fahad", "ماجد": "Majed", "جمال": "Jamal", "كمال": "Kamal", "رضا": "Reda", "عادل": "Adel", "هشام": "Hisham", "هاني": "Hany", "رامي": "Rami", "مروان": "Marwan", "اياد": "Iyad", "سيف": "Saif", "اميره": "Amira", "ملك": "Malak", "جنا": "Jana", "هبه": "Heba", "منال": "Manal", "لينا": "Lina", "دينا": "Dina" };
var RUDE = /\b(put[ao]s?|pendej|mierd|culer|cabr[oó]n|vergas?|pijas?|polla|co[ñn]o|chinga|joto|maric[oó]n|zorra|fuck|shit|bitch|cunt|dick|cock|penis|porn|sex|slut|whore|nigg|fagg|rape|nazi|hitler|isis|kill|suicid|drog|cocain|merde|salope|caralho|buceta|viado)/i;
function spokenName(nick) {
  var s = String(nick || "").normalize("NFKC");
  var ar = s.replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[\u064B-\u0652\u0640]/g, "").replace(/[^\u0621-\u064A ]+/g, " ").replace(/\s+/g, " ").trim();
  if (ar) { var hit = ARN[ar] || ARN[ar.split(" ")[0]]; if (hit && !/[a-zA-Z]{3}/.test(s)) return hit; }
  var out = "", up;
  Array.from(s).forEach(function (c) {
    var l = c.toLowerCase(), m = CYR[l], b; if (m === undefined) m = GRK[l]; if (m === undefined) m = LAT[l];
    if (m === undefined && l > "\u0370" && l < "\u0530") { b = l.normalize("NFD").charAt(0); m = CYR[b] !== undefined ? CYR[b] : GRK[b]; } up = c !== l;
    if (m === undefined) out += c; else out += up && m ? m.charAt(0).toUpperCase() + m.slice(1) : m;
  });
  s = out.replace(/[\u0300-\u036f]+/g, "").replace(/[_.\-·•|/\\]+/g, " ").replace(/([a-zà-ÿ])([A-Z][a-zà-ÿ])/g, "$1 $2").replace(/[^A-Za-zÀ-ÖØ-öø-ÿĀ-ſ' ]+/g, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/(.)\1{2,}/g, "$1$1");                                                    /* "Sooooofia" */
  s = s.split(" ").filter(function (w, i) { return w.length > 1 && !(i && /^(mx|es|ar|co|pe|cl|ve|br|us|uk|fr|it|de|eg|ma|dz|tn|sa|ph|vn|th|id|ec|gt|hn|ni|pa|py|uy|bo|cr|sv|do|pr)$/i.test(w)) && !/^(the|el|la|los|im|i'm|not|its|yt|ttv|tv|official|oficial|fan|user|fp|og|xx+|lol)$/i.test(w); }).slice(0, 2).join(" ");
  if (s.length > 15) s = s.split(" ")[0]; if (s.length > 15) return "";
  if (!/[aeiouyáéíóúàèìòùâêîôûäëïöüãõå]/i.test(s) && s.length > 3) return "";              /* "xkrtz": nothing to pronounce */
  if (s === s.toUpperCase() && s.length > 3 || s === s.toLowerCase()) s = s.toLowerCase().replace(/(^| )(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
  return s.length >= 2 && !RUDE.test(s) ? s : "";
}

/* ---------- what somebody wrote, when it is not an answer ----------
   Two comments in a hundred are words. The voice may reply to the plain ones (a greeting, "easy", "how do I play?"), by name.
   Only the kind is recognised, in the languages met in the chats; the comment itself is never read aloud: what people write
   is not ours to broadcast */
var CHAT = [
  ["ai", /(^|[^\p{L}])(a\.?i\.?|ia|bot|robot|chatgpt|fake voice|real voice|is (this|it) real|es real|روبوت|ذكاء اصطناعي|بوت|робот|бот)([^\p{L}]|$)/iu, 34],
  ["how", /(how (to|do|can|does) |what (do|should) (i|we) do|how play|c[oó]mo (se )?(jueg|particip|funciona)|qu[eé] hay que hacer|كيف (العب|نلعب|اشارك|نشارك|ألعب)|comment (on )?jou|como (eu )?jog|как играть)/iu, 48],
  ["hi", /^(hi+|hello+|hey+|hallo|halo|hola+|holi|holis|buenas|buenos d[ií]as|buenas tardes|salut|bonjour|ciao|ol[aá]|oi+|merhaba|selam|salam|salaam|as+alam[ou]? ?al[ae]i?kum|namaste|hej|kumusta|xin ch[aà]o|привет|салам|здравствуйте|مرحبا|هلا|اهلا|أهلا|هاي|سلام|السلام عليكم|سلام عليكم|γεια|안녕(하세요)?|สวัสดี|こんにちは|你好)(?![\p{L}])/iu, 30],
  ["bye", /^(bye+|good ?bye|adi[oó]s|chao|chau|good ?night|au revoir|tchau|arrivederci|мне пора|пока|مع السلامة|باي|تصبحون على خير)(?![\p{L}])/iu, 30],
  ["thx", /^(thanks?|thank you|thx|ty|gracias|merci|obrigad[oa]|grazie|danke|شكرا|شكراً|спасибо)(?![\p{L}])/iu, 30],
  ["easy", /(^|[^\p{L}])(easy|ez|too easy|f[aá]cil(es)?|facile|einfach|سهل|سهله|سهلة|легко)([^\p{L}]|$)/iu, 26],
  ["hard", /(^|[^\p{L}])(hard|difficult|dif[ií]cil(es)?|difficile|schwer|صعب|صعبه|صعبة|сложно)([^\p{L}]|$)/iu, 26],
  ["wow", /(^|[^\p{L}])(wow+|gg|nice|cool|great|amazing|awesome|love (it|this)|good (game|live)|genial|incre[ií]ble|buen[ií]simo|me (gusta|encanta)|top|super|رائع|جميل|ممتاز|حلو|круто)([^\p{L}]|$)/iu, 30]
];
function chatKind(t) { t = String(t || "").trim(); if (!t || /\d/.test(t) || t.length > 48) return ""; for (var i = 0; i < CHAT.length; i++) if (t.length <= CHAT[i][2] && CHAT[i][1].test(t)) return CHAT[i][0]; return ""; }

/* ---------- what a question is, how it is said, worked out and got wrong ---------- */
function isHi(o) { return o === "×" || o === "÷"; }
function op(a, o, b) { return o === "+" ? a + b : o === "−" ? a - b : o === "×" ? a * b : b ? a / b : NaN; }
function parse(t) {
  t = String(t || "").replace(/\s+/g, " ").trim(); var m, N = function (i) { return +m[i]; };
  if ((m = /^(\d+) ([+−×÷]) (\d+) = \?$/.exec(t))) return { k: { "+": "add", "−": "sub", "×": "mul", "÷": "div" }[m[2]], A: N(1), o: m[2], B: N(3) };
  if ((m = /^\? ([+−×÷]) (\d+) = (\d+)$/.exec(t))) return { k: "miss", w: 1, o: m[1], B: N(2), C: N(3) };
  if ((m = /^(\d+) ([+−×÷]) \? = (\d+)$/.exec(t))) return { k: "miss", w: 2, A: N(1), o: m[2], C: N(3) };
  if ((m = /^(\d+) ([+−×÷]) (\d+) ([+−×÷]) (\d+) = \?$/.exec(t))) return { k: !isHi(m[2]) && isHi(m[4]) ? "order" : "two", A: N(1), o: m[2], B: N(3), p: m[4], C: N(5) };
  if ((m = /^\((\d+) ([+−×÷]) (\d+)\) ([+−×÷]) (\d+) = \?$/.exec(t))) return { k: "brk", A: N(1), o: m[2], B: N(3), p: m[4], C: N(5) };
  if ((m = /^(\d+)² = \?$/.exec(t))) return { k: "sq", A: N(1) };
  if ((m = /^(\d+)³ = \?$/.exec(t))) return { k: "cube", A: N(1) };
  if ((m = /^√(\d+) = \?$/.exec(t))) return { k: "root", A: N(1) };
  if ((m = /^(?:½|50%) × (\d+) = \?$/.exec(t))) return { k: "half", A: N(1) };
  if ((m = /^(25|10|20|75)% × (\d+) = \?$/.exec(t))) return { k: "pct", P: N(1), A: N(2) };
  /* the balance: 8 + 5 = ? + 4 (S: what the full side makes) */
  if ((m = /^(\d+) ([+−]) (\d+) = (?:\? \+ (\d+)|(\d+) \+ \?)$/.exec(t))) return { k: "bal", A: N(1), o: m[2], B: N(3), C: +(m[4] || m[5]), S: op(N(1), m[2], N(3)) };
  return { k: "other" };
}
/* the steps of a sum with two signs, in the right order: [[a, sign, b, result], …] */
function steps(q) {
  if (q.k === "order") { var x = op(q.B, q.p, q.C); return [[q.B, q.p, q.C, x], [q.A, q.o, x, op(q.A, q.o, x)]]; }
  if (q.k === "two" || q.k === "brk") { var y = op(q.A, q.o, q.B); return [[q.A, q.o, q.B, y], [y, q.p, q.C, op(y, q.p, q.C)]]; }
  return null;
}
/* why would someone answer x? The mistakes seen in the lives: from the right (10 − 6 + 4 → 0), signs in the order written
   (2 + 2 × 2 → 8), a ten too few (29 + 19 → 38), plus instead of times, one step off in a times table… */
function mistake(q, x, a) {
  if (x === a || !isFinite(x)) return "";
  if (q.k === "order" && op(op(q.A, q.o, q.B), q.p, q.C) === x) return "order";
  if (q.k === "two" && !(isHi(q.o) && !isHi(q.p)) && op(q.A, q.o, op(q.B, q.p, q.C)) === x) return "right";
  if (q.k === "two" && isHi(q.o) && op(q.A, q.o, op(q.B, q.p, q.C)) === x) return "order";
  if (q.k === "two" && q.p === "−" && op(q.A, q.o, q.B) + q.C === x) return "sign";
  if (q.k === "two" && q.p === "+" && op(q.A, q.o, q.B) - q.C === x) return "sign";
  if (q.k === "mul" && x === q.A + q.B) return "added";
  if (q.k === "mul" && (x === a + q.A || x === a - q.A || x === a + q.B || x === a - q.B)) return "table";
  if (q.k === "sub" && x === q.A + q.B) return "added";
  if (q.k === "sub") { var u = Math.abs(q.A % 10 - q.B % 10), T = (q.A / 10 | 0) - (q.B / 10 | 0); if (q.A % 10 < q.B % 10 && x === 10 * T + u) return "borrow"; }
  if (q.k === "sq" && x === 2 * q.A) return "twice";
  if (q.k === "miss" && q.w === 1 && q.o === "−" && x === Math.abs(q.C - q.B)) return "back";
  if (q.k === "miss" && (x === q.C + (q.B || q.A))) return "added";
  if (q.k === "bal" && x === q.S) return "left";
  if (q.k === "add" && x === a - 10 && (q.A % 10 + q.B % 10) >= 10) return "carry";
  if (Math.abs(x - a) === 10) return "ten"; if (Math.abs(x - a) === 1) return "one";
  if (a > 11 && String(x) === String(a).split("").reverse().join("")) return "swap";
  return "";
}
/* a quick way to do it in the head; also shown on the card (t) when several people got it wrong */
function tip(q, a) {
  var A = q.A, B = q.B, k = q.k, x, y;
  if (k === "add") {
    if (B % 10 === 9 && B < 100 || B % 10 === 8 && B < 100) { x = 10 - B % 10; return { k: "addup", t: A + " + " + (B + x) + " − " + x, A: A, R: B + x, x: x, B: B, y: A + B + x }; }
    if (A % 10 === 9 && A < 100 || A % 10 === 8 && A < 100) { x = 10 - A % 10; return { k: "addup", t: B + " + " + (A + x) + " − " + x, A: B, R: A + x, x: x, B: A, y: A + B + x }; }
    if (A > 10 && B > 10 && A < 100 && B < 100) { x = A - A % 10 + B - B % 10; y = A % 10 + B % 10; if (y) return { k: "tens", t: x + " + " + y, x: x, y: y }; }
  }
  if (k === "sub" && A < 200) {
    if (B % 10 === 9 && B > 9 || B % 10 === 8 && B > 9) { x = 10 - B % 10; return { k: "subup", t: A + " − " + (B + x) + " + " + x, R: B + x, x: x, B: B, y: A - B - x }; }
    if (A % 10 < B % 10 && B > 10) { x = 10 - B % 10; y = A - B - x; if (y > 0) return { k: "count", t: B + " + " + x + " + " + y + " = " + A, x: x, B: B, R: B + x, y: y, A: A }; }
  }
  if (k === "mul") {
    if (A === 11 || B === 11) { x = A === 11 ? B : A; if (x > 11 && x < 100 && (x / 10 | 0) + x % 10 < 10) return { k: "eleven", t: (x / 10 | 0) + " · " + ((x / 10 | 0) + x % 10) + " · " + x % 10, x: x / 10 | 0, y: x % 10, z: (x / 10 | 0) + x % 10 }; }
    if (A === 9 || B === 9) { x = A === 9 ? B : A; if (x > 2 && x !== 10) return { k: "nine", t: "10 × " + x + " − " + x, x: x, y: 10 * x }; }
    if (A === 5 || B === 5) { x = A === 5 ? B : A; if (x > 5 && x !== 10) return { k: "five", t: "10 × " + x + " ÷ 2", x: x, y: 10 * x }; }
    if (A === 4 || B === 4) { x = A === 4 ? B : A; if (x > 5 && x !== 10) return { k: "four", t: "2 × " + x + " × 2", x: x, y: 2 * x }; }
    if (Math.max(A, B) > 11 && Math.min(A, B) < 10) { x = Math.max(A, B); y = Math.min(A, B); return { k: "split", t: (x - x % 10) + " × " + y + " + " + x % 10 + " × " + y, x: x - x % 10, y: y, z: (x - x % 10) * y, u: x % 10, v: x % 10 * y }; }
  }
  if (k === "div") {
    if (B === 4 && A > 20) return { k: "quarter", t: A + " ÷ 2 ÷ 2", y: A / 2 };
    if (B === 5 && A > 25) return { k: "fifth", t: A + " × 2 ÷ 10", y: A * 2 };
    if (B > 2) return { k: "turn", t: B + " × " + a + " = " + A, B: B, A: A };
  }
  if (k === "bal") return { k: "bal", t: q.S + " − " + q.C, x: q.C, y: q.S };
  return null;
}

/* ---------- things worth knowing about a number (only plain facts) ---------- */
var FACT = {
  en: { 7: ["like the days of the week"], 8: ["a spider has that many legs", "the planets of our solar system", "an octopus has that many arms"], 9: ["the squares in a game of noughts and crosses"], 11: ["the players in a football team"], 12: ["the months of the year", "a dozen"], 14: ["the days in two weeks"], 15: ["the minutes in a quarter of an hour"], 16: ["the pieces each player has in chess"], 18: ["the holes on a golf course"], 21: ["all the dots on a dice"], 22: ["the players on a football pitch"], 23: ["the pairs of chromosomes in a human cell"], 24: ["the hours in a day", "two dozen"], 25: ["a quarter of a hundred"], 26: ["the letters of the English alphabet"], 27: ["three times three times three", "the bones in one human hand"], 28: ["the days of most Februaries", "the pieces in a set of dominoes"], 29: ["February in a leap year"], 30: ["the minutes in half an hour"], 31: ["the days of January"], 32: ["the teeth of an adult, wisdom teeth included", "where water freezes, in Fahrenheit"], 34: ["a Fibonacci number"], 35: ["the days in five weeks"], 36: ["the black keys of a piano", "three dozen"], 40: ["the only number in English with its letters in alphabetical order"], 42: ["the kilometres of a marathon, nearly"], 45: ["the minutes of half a football match"], 46: ["the chromosomes in a human cell"], 48: ["the hours in two days", "four dozen"], 49: ["seven sevens"], 50: ["half of a hundred", "the stars on the American flag"], 51: ["it looks prime, but it is three times seventeen"], 52: ["the weeks in a year"], 54: ["the coloured squares on a three by three cube"], 55: ["all the numbers from one to ten, added up", "a Fibonacci number"], 57: ["it looks prime, but it is three times nineteen"], 60: ["the minutes in an hour", "five dozen"], 64: ["the squares on a chessboard"], 72: ["six dozen", "the hours in three days"], 75: ["three quarters of a hundred"], 76: ["the years between two visits of Halley's comet, more or less"], 81: ["the squares in a sudoku"], 84: ["the days in twelve weeks", "seven dozen"], 88: ["the keys on a piano", "the constellations in the sky"], 89: ["a Fibonacci number"], 90: ["the minutes of a football match", "the degrees of a right angle"], 91: ["it looks prime, but it is seven times thirteen"], 97: ["the biggest prime under a hundred"], 99: ["one short of a hundred"], 100: ["a full hundred", "where water boils, in Celsius"], 118: ["the elements in the periodic table"], 120: ["the minutes in two hours"], 121: ["eleven elevens"], 144: ["a dozen dozens", "a Fibonacci number"], 180: ["the degrees inside a triangle"], 206: ["the bones of an adult"], 360: ["the degrees in a circle"], 365: ["the days in a year"] },
  es: { 7: ["como los días de la semana"], 8: ["las patas de una araña", "los planetas del sistema solar", "los brazos de un pulpo"], 9: ["las casillas del tres en raya"], 11: ["los jugadores de un equipo de fútbol"], 12: ["los meses del año", "una docena"], 14: ["los días de dos semanas"], 15: ["los minutos de un cuarto de hora"], 16: ["las piezas de cada jugador en el ajedrez"], 18: ["los hoyos de un campo de golf"], 21: ["todos los puntos de un dado"], 22: ["los jugadores que hay en un campo de fútbol"], 23: ["los pares de cromosomas de una célula humana"], 24: ["las horas del día", "dos docenas"], 25: ["un cuarto de cien"], 27: ["tres por tres por tres", "los huesos de una mano", "las letras del alfabeto español"], 28: ["los días de casi todos los febreros", "las fichas del dominó"], 29: ["febrero en año bisiesto"], 30: ["los minutos de media hora"], 31: ["los días de enero"], 32: ["los dientes de un adulto, con las muelas del juicio"], 34: ["un número de Fibonacci"], 35: ["los días de cinco semanas"], 36: ["las teclas negras de un piano", "tres docenas"], 42: ["los kilómetros de un maratón, casi"], 45: ["los minutos de medio partido de fútbol"], 46: ["los cromosomas de una célula humana"], 48: ["las horas de dos días", "cuatro docenas"], 49: ["siete por siete"], 50: ["la mitad de cien"], 51: ["parece primo, pero es tres por diecisiete"], 52: ["las semanas del año"], 54: ["los cuadros de color de un cubo de tres por tres"], 55: ["la suma de todos los números del uno al diez"], 57: ["parece primo, pero es tres por diecinueve"], 60: ["los minutos de una hora", "cinco docenas"], 64: ["las casillas del ajedrez"], 72: ["seis docenas", "las horas de tres días"], 75: ["tres cuartos de cien"], 76: ["los años que tarda en volver el cometa Halley, más o menos"], 81: ["las casillas de un sudoku"], 84: ["los días de doce semanas"], 88: ["las teclas de un piano", "las constelaciones del cielo"], 90: ["los minutos de un partido de fútbol", "los grados de un ángulo recto"], 91: ["parece primo, pero es siete por trece"], 97: ["el primo más grande antes del cien"], 99: ["a uno de cien"], 100: ["cien justos", "donde hierve el agua, en grados Celsius"], 118: ["los elementos de la tabla periódica"], 120: ["los minutos de dos horas"], 121: ["once por once"], 144: ["doce docenas"], 180: ["los grados de un triángulo"], 206: ["los huesos de un adulto"], 360: ["los grados de un círculo"], 365: ["los días de un año"] }
};
function isPrime(n) { if (n < 2) return false; for (var i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; }

/* ---------- the words ----------
   {n} a name or a country, {k} a number (written in words), {k^} its ordinal, {k*} twice, three times, {k#} a number before a noun (es: veintiún),
   {k?one:many} by number, [a|b|] one of these */
var EN = {
  /* a question appears: reading it */
  rd_add: ["What is {A} plus {B}?", "{A} plus {B}.", "{A} plus {B}. [Who has it?|Go.|Anyone?]", "Add {A} and {B}.", "{A}, and {B} more.", "Take {A} and add {B}.", "{A} plus {B}. [What do you get?|How much is that?|]", "How much is {A} plus {B}?", "[Here's an easy start|Nice and simple|A quick one]: {A} plus {B}."],
  rd_dbl: ["Double {A}.", "Twice {A}. How much?", "{A} and {A} again.", "What's two times {A}?"],
  rd_sub: ["What is {A} minus {B}?", "{A} minus {B}.", "{A}, take away {B}.", "Take {B} from {A}. What's left?", "From {A}, take {B}.", "{A} minus {B}. [What's left?|How many remain?|]", "You have {A}, you lose {B}."],
  rd_mul: ["What is {A} times {B}?", "{A} times {B}.", "How much is {A} times {B}?", "Multiply {A} by {B}.", "{A} times {B}. [Straight from memory.|Do you know this one by heart?|]", "[Times tables|A times table]: {A} times {B}.", "{A} groups of {B}. How many in all?"],
  rd_div: ["What is {A} divided by {B}?", "{A} divided by {B}.", "Split {A} into {B} equal parts.", "How many times does {B} fit into {A}?", "{A} shared between {B}.", "Divide {A} by {B}."],
  rd_hlv: ["Half of {A}?", "Cut {A} in half.", "What's half of {A}?", "{A} divided by two."],
  rd_miss_p1: ["What plus {B} makes {C}?", "Something plus {B} is {C}. [What is it?|]", "Which number plus {B} gives {C}?", "A missing number. Add {B} and you get {C}."],
  rd_miss_p2: ["{A} plus what makes {C}?", "How far is it from {A} to {C}?", "You have {A}, you need {C}. How many more?", "From {A} up to {C}. How many steps?", "{A} plus something is {C}."],
  rd_miss_m1: ["What minus {B} leaves {C}?", "Something minus {B} is {C}.", "Take {B} away and {C} is left. What was it before?"],
  rd_miss_m2: ["{A} minus what leaves {C}?", "You had {A}, now you have {C}. How many are gone?", "{A} minus something is {C}."],
  rd_miss_t1: ["What times {B} makes {C}?", "How many times {B} is {C}?", "Something times {B} is {C}."],
  rd_miss_t2: ["{A} times what makes {C}?", "{A} times something is {C}."],
  rd_miss_d1: ["What divided by {B} is {C}?", "Something split into {B} gives {C}."],
  rd_two: ["{A} {o} {B}, {p} {C}.", "What is {A} {o} {B}, {p} {C}?", "Start with {A}. {o+} {B}, then {p} {C}.", "{A} {o} {B} {p} {C}. [Two steps.|One step at a time.|]", "Two steps: {A} {o} {B}, {p} {C}."],
  rd_order: ["{A} {o} {B} {p} {C}.", "What is {A} {o} {B} {p} {C}?", "{A} {o} {B} {p} {C}. [Careful with the order.|Which part goes first?|Not as simple as it looks.|]"],
  rd_sq: ["{A} squared.", "{A} times itself.", "What's {A} squared?"],
  rd_root: ["The square root of {A}.", "Which number times itself makes {A}?"],
  rd_cube: ["{A} cubed.", "{A} times {A} times {A}."],
  rd_half: ["Half of {A}?", "What's half of {A}?", "Cut {A} in half."],
  rd_pct: ["What is {P} percent of {A}?", "{P} percent of {A}."],
  rd_chain: ["The last answer was {A}. Now {o} {B}.", "Keep that {A}. {o+} {B}.", "From {A}, {o} {B}.", "{A} again, and this time {o} {B}."],
  rd_chain2: ["From {A}: {o} {B}, then {p} {C}.", "Keep that {A}. {o+} {B}, then {p} {C}.", "The last answer was {A}. Now {o} {B}, {p} {C}."],
  rd_bal: ["{A} {o} {B} is the same as {C} plus what?", "{A} {o} {B} on one side. {C} and something on the other.", "Make both sides equal: {A} {o} {B}, and {C} plus what?", "{A} {o} {B} equals {C} plus a missing number."],
  /* the special rounds: what they are */
  a_guess: ["There's a secret number between {L} and {H}. Who finds it?", "Guess the number, from {L} to {H}. Every guess closes it in.", "A number is hiding between {L} and {H}. [Write your guess.|Any number helps.]", "No sum this time. Guess the number, between {L} and {H}.", "All of you against one number. It's between {L} and {H}.", "There's a secret number between {L} and {H}. Every few seconds the limits come closer.", "Somewhere between {L} and {H} there's a secret number. [Where would you look?|Start anywhere.]"],
  a_flash: ["Watch the numbers, then add them up.", "{k} numbers, one after the other. Add them all.", "A flash sum. [Keep your eyes on the card.|Don't blink.]", "The numbers come one by one, and then again. What's the sum?", "Quick eyes now. {k} numbers to add.", "This one moves. Catch the {k} numbers and add them."],
  a_bal: ["Both sides have to be equal.", "A balance. Something is missing on one side.", "Look at both sides of the equals sign.", "This one has to be in balance. [Which number does it?|]"],
  a_chain: ["A chain: {k} questions, and each one starts from the last answer.", "Remember the answers now. The next {k} questions hang together.", "Chain time. Every answer opens the next question, {k} in a row."],
  a_chainend: ["The last link of the chain.", "This one closes the chain.", "One more link, and the chain is done."],
  a_bonus: ["This is the bonus question you earned together. Double points.", "Your bonus: double points for everyone who gets it.", "The bonus question. Everything counts double."],
  a_goal: ["{d} more right answers and we reach the goal of {k}. Then one question counts double.", "All of you together: {j} right answers. The goal is {k}.", "The goal is {k} right answers from everybody, and you're at {j}."],
  a_goalnear: ["Only {d} to go for the goal you share.", "{d?One more right answer:{d} more right answers}, and a question counts double.", "So close to the goal. {d?One right answer is:{d} right answers are} missing.", "This question could do it. {d?One more right answer:{d} more right answers} for the goal."],
  o_goal: ["{k} right answers together! A question with double points is on its way.", "You did it. {k} right answers, and that's worth a double-points question for everyone.", "The goal is reached: {k} right answers from all of you. Double points are coming.", "{k} right answers. Nobody does that alone. Your bonus question is coming.", "You did it, all of you together! A question with double points is on its way."],
  o_goalset: ["Look at the goal up there. You fill it together, and then one question counts double.", "A goal for all of you: {k} right answers together. Then one question counts double.", "Can the whole chat reach {k} right answers? If you do, one question has double points.", "From now on, every right answer counts for everybody. At {k} you win a double-points question."],
  z_up: ["Higher than {x}.", "It's more than {x}.", "{x} is too low.", "Higher. {x} wasn't enough.", "Not {x}. Go up.", "Above {x}."],
  z_dn: ["Lower than {x}.", "It's less than {x}.", "{x} is too high.", "Lower. {x} was too much.", "Not {x}. Go down.", "Below {x}."],
  z_mid: ["Between {L} and {H} now.", "It's somewhere between {L} and {H}.", "More than {L}, less than {H}.", "It closes in: {L} to {H}."],
  z_few: ["Only {k} numbers left.", "{k} numbers to choose from.", "Very close now. {k} numbers left.", "It's one of {k} numbers."],
  z_bare: ["Only one number is left between them. Write it!", "Now everybody can see it. Write it!", "One number left. [It's yours if you type it.|Type it before the clock runs out.]", "There's only one number it can be now. Write it!", "That's it, no more guessing. Everybody, write the number!"],
  z_whoup: ["{n} moves it up to {L}.", "Thanks to {n} we know it's more than {L}."],
  z_whodn: ["{n} brings it down to {H}.", "Thanks to {n} we know it's less than {H}."],
  f_guess: ["{n} finds it! It took {k} guesses.", "{n} has the number, after {k} guesses.", "There it is. {n}, with guess number {k}.", "{k} guesses, and {n} gets it."],
  /* a question appears: something else to say */
  a_small: ["Next one.", "Here we go.", "[Okay|Right], another one.", "Ready?", "Let's see who's awake.", "And another.", "This one is for everybody.", "Fingers ready.", "On we go.", "A fresh one.", "Who wants this one?", "New question, new chance.", "Eyes on the card."],
  a_good: ["{K}. [You've been strong on these.|These go fast here.|You don't miss many of these.]", "{K} again. [Last time you were quick.|That's your home ground.]"],
  a_bad: ["{K}. [These have cost some points already.|They've been the hard ones so far.]", "Careful, {K2} have tripped a lot of you today."],
  a_kind1: ["The first {K1} of this live."],
  a_run: ["{n} has {k} in a row. [Who stops that?|Is this number {k1}?|Somebody get there first.]", "Can {n} make it {k1}?", "{n} hasn't missed one in {k} questions.", "Watch {n}. {k} in a row."],
  a_first: ["{n} was first [the last {k} times|{k*} in a row|{k*} running]. Who gets there before {n}?", "Beat {n} to it. First {k*} in a row.", "First {k*} running, {n}. Can somebody be quicker?"],
  a_duel: ["{d} {d?point:points} between {n} and {m}.", "{n} and {m}, {d} {d?point:points} apart at the top.", "{m} needs just one good answer to pass {n}.", "It's close: {n} on {p}, {m} on {r}.", "{n} can hear {m} coming. {d} {d?point:points}."],
  a_tie: ["{n} and {m} are level on {p}.", "All square at the top: {n} and {m}, {p} each."],
  a_third: ["{m} is {d} {d?point:points} from the top three.", "The third place is open: {d} {d?point:points} between {n} and {m}."],
  a_team: ["{n} leads {m} by {d}.", "{m}, you need {d} {d?point:points} to catch {n}.", "{n} against {m}: {d} {d?point:points}.", "Between {n} and {m} it's {d} {d?point:points}. Anyone can add to that."],
  a_teamtie: ["{n} and {m} are level on {p}. Which country moves first?"],
  a_clock: ["About {k} minutes left in this tournament, and {n} leads with {p}.", "{k} minutes to the end of the tournament. {n} is in front.", "{n} leads, with {k} minutes to go."],
  a_boss: ["Boss question. Everything counts double.", "This is the boss. Double points.", "Double points now. First place is worth {P}.", "The boss question. {P} points for the fastest."],
  a_bossgap: ["Boss question, double points. {m} can pass {n} with this one.", "Double points, and {n} is only {d} ahead of {m}."],
  a_final: ["The final question. Triple points.", "Last question of the tournament, and it counts three times.", "This is the last one. {P} points for the fastest."],
  a_finalk: ["The final question, triple points. {k} people can still win this.", "Triple points, and {k} of you can still take the tournament.", "Last question. {n} leads by {d}, and first place is worth {P}."],
  a_bosssoon: ["The boss question is two away.", "Two more, and then double points.", "The boss is getting closer. Two to go."],
  a_bossnext: ["After this one comes the boss, with double points.", "One more, then double points.", "The next question is the boss. Warm up with this one."],
  a_last: ["The last minute. {n} leads by {d}.", "One minute to go, and {m} needs {d} {d?point:points} to catch {n}.", "One more minute, then we have a champion. {n} is in front.", "Last minute of the tournament. {n} has {p}, {m} has {r}."],
  a_last1: ["The last minute of the tournament.", "One more minute, and then a champion.", "One minute left, and everything is still open."],
  a_how: ["If you just arrived: read the question, type the answer in the comments. That's all.", "New here? Type the number in the comments and you're playing.", "Anyone can play. Just write the number.", "Joining now? One number in the comments and you're in.", "You can start with this one. Type the answer in the comments.", "It's free and there's nothing to install. Just comment the number."],
  a_howflag: ["Write your country next to your answer and your points count for its team."],
  a_ai: ["I'm the A.I. voice of this quiz, and I'm counting every answer.", "By the way, I'm an A.I. voice. The answers are all yours."],
  a_rec: ["The time to beat is {s}, by {n}.", "Fastest answer so far: {n}, in {s}.", "Nobody has beaten {s} yet."],
  a_trap: ["Remember the last one like this? {k} people said {x}.", "One like this caught {k} of you earlier."],
  a_view: ["There are {k} of you here now."],
  a_round: ["Question {k} of this live."],
  a_missed: ["Most of you missed the last one. This is the answer to that.", "The last one was hard. Shake it off."],
  /* the first right answer */
  f_plain: ["{n} has it.", "[And it's|There's] {n}.", "{n} gets there first.", "First in, {n}.", "{n}, correct.", "Yes, {n}.", "{n} finds it.", "That's right, {n}.", "{n} was ready for that.", "{n} beats everyone to it.", "The first one is {n}.", "{n} answers first."],
  f_tail: ["Who's next?", "Still time for everyone else.", "The clock is still running.", "{t} seconds for the rest of you.", "It's still open.", "Everyone else, keep going.", "Your answer still counts."],
  f_noname: ["There's the first right answer.", "Somebody has it.", "We have a right answer.", "The first one is in."],
  f_fast: ["{n}, in {s}!", "{e}! {n} didn't even blink.", "{n} needed only {e}.", "That was quick. {n}, {s}."],
  f_rec: ["{s}! That's the fastest answer so far, {n}!", "New best time: {n}, {s}.", "{n} breaks the record. {s}!", "Nobody has been that fast today. {n}, {s}."],
  f_recown: ["{n} beats {n}'s own record. {s}!"],
  f_again: ["{n} again!", "{n}, twice in a row.", "And again, {n}.", "Same name on top. {n}."],
  f_again3: ["{n} is first for the {k^} time in a row.", "{k} in a row for {n}. Can anyone stop this?", "{n}, {n}, and {n} again. That's {k}."],
  f_redeem: ["{n} missed the last one. Not this one.", "From wrong to first. Nice answer, {n}.", "{n} said {x} a minute ago. This time it's right."],
  f_second: ["{n} gets it on the second try.", "{n} tries again, and that's it.", "Wrong, then right. Well done, {n}."],
  f_new: ["{n}'s first right answer, and it's the fastest.", "A new name: {n}, straight to first place."],
  f_back: ["{n} is back, and already first.", "{n} from an earlier live, and still quick."],
  f_lead: ["The leader again. {n}.", "{n} leads, and keeps going.", "No rest for {n}, still first."],
  f_take: ["{n} is first, and that could be the lead.", "If this holds, {n} goes to the top.", "{n} first, and the top spot is in reach.", "That could put {n} in front.", "{m} should look behind. {n} is first.", "First is {n}, and {m}'s lead is in danger.", "{n} goes for the top spot with this one."],
  f_slow: ["There it is. {n}, after {s}.", "{s}, and then {n} finds it.", "That one took a while. {n} has it."],
  f_team: ["{n} gets it for {c}.", "{c} answers first, thanks to {n}.", "{n}, points for {c}."],
  f_after: ["After {k} wrong ones, {n} gets it right.", "{k} people missed it, {n} didn't."],
  /* more right answers, wrong ones, the clock */
  c_num: ["That's {k} right answers.", "{k} of you have it.", "{k} of you already.", "{k} right answers so far.", "{k} of you have it, and {t} seconds left.", "{k} have it, {w} missed it.", "{k} people [have it now|got it so far].", "We're at {k} right answers.", "Right answer number {k} [is in|just came in].", "{k} of you, and counting."],
  c_fast: ["{k} right answers in {s}.", "{k} of you already. That was fast.", "{k} right answers in {s}. You're quick today.", "Look at that, {k} right answers already.", "{k} of you, in no time.", "This one goes fast. {k} right answers already.", "{s}, and {k} of you have it."],
  w_right: ["I see a lot of {x}. Start from the left.", "{x} keeps coming. Go from left to right.", "Not {x}. First the left part, then the rest."],
  w_order: ["I see {x} again and again. Times comes before plus.", "{x}? Look at the signs. Which one goes first?", "Many of you say {x}. Check the order."],
  w_ten: ["{x} is close. Check the tens.", "Almost. Look at the tens again."],
  w_one: ["{x}? So close. Count once more.", "{x} is one off. Try again."],
  w_plain: ["I see a lot of {x}. That's not it.", "{x} is not it. Look again.", "Many of you say {x}. Look once more.", "Not {x}. You can answer again."],
  w_left: ["{x} is only the left side. Look at what's already on the right.", "I see a lot of {x}. That's one side alone. The other side has {C} already."],
  w_none: ["{k} answers, and none of them is right yet.", "Nobody has it yet. Take your time.", "Lots of answers, no right one yet. You can try again."],
  h_none: ["Half the time is gone, and it's still open.", "Nobody yet. Half the time left.", "Halfway, and no right answer.", "{t} seconds left, and first place is free.", "Still nobody. All {P} points are waiting.", "No right answer yet. It could be yours."],
  h_some: ["Half the time left.", "Halfway. {k?One person has:{k} of you have} it.", "{t} seconds left, plenty of time.", "{k} right so far, and half the time to go.", "{t} seconds to go, no rush.", "Half the clock is gone, and it's not too late.", "There's still time, {t} seconds.", "{t} seconds, and your answer still counts.", "{k} of you in, and room for more.", "That was the first half.", "Haven't answered yet? {t} seconds.", "{k} right so far. Are you one of them?", "Half the time for the rest of you."],
  t_ten: ["Ten seconds.", "Ten seconds left.", "Ten more seconds.", "Ten seconds. {k?One person is:{k} of you are} in.", "Ten seconds. [Still thinking?|Who else?|Anyone else?]", "Ten seconds, [don't leave it empty|take your best shot|go with your first idea].", "Only ten seconds now.", "Ten seconds. {k} right so far.", "The last ten seconds."],
  t_tennone: ["Ten seconds, and nobody has it.", "Ten seconds. Anyone?", "Still nobody. Ten seconds.", "Ten seconds, and first place is still free.", "No right answer yet, ten seconds.", "Ten seconds. One right answer takes it all."],
  t_lead: ["Ten seconds, and {n} hasn't answered yet.", "The leader is still missing. {n}, ten seconds.", "No answer from {n} yet. Ten seconds.", "Where is {n}? Ten seconds.", "Ten seconds, {n}. The first place needs you."],
  t_team: ["Ten seconds for {n} to answer back.", "{n}, ten seconds to close the gap.", "{n} is still behind. Ten seconds.", "Ten seconds left, and {n} needs points.", "Anyone from {n}? Ten seconds.", "Ten seconds. {m} leads, {n} is waiting for a hero."],
  t_five: ["Five seconds.", "Last chance.", "Last call.", "Type it now.", "Closing in five.", "Quick now.", "Almost over.", "Now or never.", "The last seconds.", "[Any answer is better than none|A guess costs nothing|A wrong answer is still a try].", "Five more.", "Nearly time."],
  /* the answer */
  r_ans: ["{a}.", "It's {a}.", "The answer is {a}.", "{a}, that's the answer.", "That makes {a}.", "{a} it is.", "And the answer is {a}.", "{a} was right.", "We were looking for {a}."],
  r_all: ["Everyone who answered got it right.", "Not one wrong answer.", "A perfect round, all of you.", "{k} answers, {k} right."],
  r_many: ["{k} out of {w} had it.", "Nearly all of you had it.", "{k} of you got it.", "{k} right answers. That one was yours."],
  r_mid: ["{k} out of {w} got it right.", "{k} of you had it.", "{k} right, {b} wrong.", "{k} right answers."],
  r_few: ["Only {k} of you had it.", "{k} out of {w}. That one was harder than it looked.", "Just {k} {k?person:people} found it.", "Most of you missed that one. Only {k} got it."],
  r_none: ["Nobody had it.", "Not one right answer.", "That one beat all of you.", "No winners this time."],
  r_guess: ["{k} guesses to find it.", "You needed {k} guesses together.", "{k} guesses, and it couldn't hide any longer.", "It held out for {k} guesses."],
  r_gnone: ["The number wins this time.", "Nobody found it this time.", "It stayed hidden to the end."],
  r_one: ["Only {n} had it.", "{n}, and nobody else.", "One right answer, from {n}."],
  r_nobody1: ["{x} was the favourite wrong answer.", "{k} of you said {x}."],
  m_right: ["{x} is what you get starting from the right. Left to right it's {a}.", "{k} of you said {x}. That's the right half first. Go from the left.", "Not {x}. {S}"],
  m_order: ["{x} is what you get with plus before times. It's the other way round.", "{x} comes from adding first. Times goes before plus.", "{k} of you said {x}. {S}", "Times and divided go first. {S}"],
  m_carry: ["{x} is a ten short. Don't forget to carry the one.", "{k} of you forgot the extra ten. Not {x}."],
  m_borrow: ["{x} is the units the wrong way round.", "{k} of you said {x}. Watch the units."],
  m_added: ["{x} is what you get if you add.", "{k} of you added instead. That gives {x}."],
  m_table: ["{x} is the next door neighbour in the times table.", "{x} is one step off in the table."],
  m_twice: ["{x} is twice {A}. Squared means times itself."],
  m_back: ["{x} goes the wrong way. You have to add it back."],
  m_sign: ["{x} has one sign turned around."],
  m_ten: ["{x} was so close. Just a ten away.", "{k} of you were exactly ten off."],
  m_one: ["{x} was one away.", "{k} of you missed it by one."],
  m_swap: ["{x}: right digits, wrong order."],
  m_left: ["{x} is the left side alone. The right side already had {C}.", "{k} of you said {x}. That's only one side of it."],
  m_plain: ["{k} of you said {x}.", "{x} was the most common mistake."],
  p_steps: ["{S}", "Step by step: {S}"],
  p_addup: ["A quick way: add {R}, then take {x} off.", "Adding {B} is adding {R} and giving {x} back."],
  p_tens: ["A quick way: the tens make {x}, the units {y}.", "{x} and {y} more."],
  p_subup: ["A quick way: take {R}, then give {x} back.", "Taking {B} is taking {R} and adding {x}."],
  p_count: ["A quick way: count up. {x} to {R}, then {y} more.", "From {B} up to {R} is {x}, and {y} more to {A}."],
  p_eleven: ["Times eleven, the trick: {x}, {y}, and their sum in the middle.", "{x} and {y}, with {z} in between. That's how times eleven works."],
  p_nine: ["Times nine is times ten, minus one of them. {y} minus {x}.", "A quick way: {y}, take away {x}."],
  p_five: ["Times five is half of times ten. Half of {y}.", "A quick way: {y}, cut in half."],
  p_four: ["Times four is double and double again. {y}, then {a}.", "Double {x} is {y}, and double that."],
  p_split: ["Split it: {x} times {y} is {z}, {u} times {y} is {v}.", "{z} and {v}. Split the big number and it's easy."],
  p_quarter: ["Half is {y}, and half again.", "Divided by four is half of the half."],
  p_fifth: ["Divided by five: double it, {y}, and drop the zero."],
  p_turn: ["Turn it around: {B} times {a} is {A}.", "Because {a} times {B} is {A}."],
  p_bal: ["The full side makes {y}. {y} minus {x} is {a}.", "First the side you know: {y}. Then take {x} away."],
  n_fact: ["{a}, {F}.", "{a}: {F}.", "{a}. {F}."],
  n_prime: ["{a}, a prime number.", "{a}. Nothing divides it, it's prime."],
  n_sq: ["{a} is {x} times {x}.", "{a}, a perfect square."],
  n_pow: ["{a}, a power of two."],
  n_same: ["{a}, the same digit twice."],
  n_big: ["{a}, the biggest answer so far."],
  n_next: ["{a}, one more than the last answer.", "{a}. The last one was {x}, right next door."],
  n_dbl: ["{a}, exactly double the last answer.", "{a}, half of the last one."],
  n_round: ["A nice round {a}."],
  s_lead: ["{n} takes the lead.", "New leader: {n}.", "{n} goes past {m}.", "{n} moves to the top with {p}.", "{m} loses the top spot to {n}."],
  s_leadback: ["{n} is back on top.", "{n} takes the lead back from {m}."],
  s_leadswap: ["{n} and {m} keep swapping the lead. That's {k} times now.", "The lead changes hands for the {k^} time. {n}."],
  s_gap: ["{n} is pulling away, {d} points ahead.", "{n} leads by {d}. Who can catch up?"],
  s_gapsmall: ["{m} is now only {d} {d?point:points} behind {n}.", "{n}'s lead is down to {d}."],
  s_run: ["{n} has {k} in a row.", "{k} in a row for {n}.", "{n}, {k} out of {k}.", "That's {k} straight for {n}."],
  s_runend: ["{n}'s run ends at {k}.", "{k} in a row, and now it's over for {n}.", "No answer from {n} this time. The run stops at {k}."],
  s_climb: ["{n} jumps from {q^} to {r^}.", "{n} climbs {k} places.", "Look at {n}: {q^} a minute ago, {r^} now."],
  s_top3: ["{n} moves into the top three.", "{n} is on the podium now.", "Welcome to the top three, {n}."],
  s_new: ["{n} scores for the first time.", "First points for {n}.", "And {n} is on the board."],
  s_back: ["{n} is back from an earlier live. [Good to have you.|]", "{n} came back for more."],
  s_lives: ["{n} has played {k} lives in a row.", "{k} lives in a row for {n}. Thank you for coming back."],
  s_level: ["{n} reaches level {k}.", "Level {k} for {n}."],
  s_rank: ["{n} is now a {T}. Level {k}.", "Level {k}. {n} earns the title {T}."],
  s_redeem: ["{n} turned it around. Wrong last time, first this time."],
  s_team: ["{n} takes the lead from {m}.", "{n} passes {m} in the battle of the countries.", "New leading country: {n}."],
  s_teamgap: ["{m} is catching up. {d} {d?point:points} behind {n}.", "Only {d} {d?point:points} between {n} and {m} now."],
  s_teamk: ["{k} of the first {j} came from {n}.", "{n} everywhere: {k} of the first {j}."],
  s_boss: ["The boss is beaten.", "Double points for {k} of you.", "You beat the boss."],
  s_bosslost: ["The boss wins this one.", "Nobody beats the boss this time."],
  s_most: ["{k} right answers, the most so far.", "That's the best round yet: {k} of you."],
  s_total: ["That was right answer number {k} of this live.", "{k} right answers in this live. All yours."],
  s_speed: ["Half of you had it within {s}.", "Most of you needed less than {s}."],
  s_photo: ["{n} and {m}, {s} apart.", "{m} was {s} behind {n}."],
  /* the champion, the next tournament */
  e_champ: ["{n} wins the tournament with {p} points!", "The champion is {n}, {p} points!", "{n} takes it! {p} points.", "It's {n}! {p} points and the star."],
  e_champ0: ["We have a champion, with {p} points!", "That's the tournament. {p} points for the winner!"],
  e_close: ["{n} wins by just {d} {d?point:points}!", "{d} {d?point:points} decided it. {n} wins!"],
  e_again: ["{n} wins again! Title number {k}.", "Champion for the {k^} time: {n}."],
  e_late: ["{n} wins it with the last question!", "{n} came from behind and wins it!"],
  e_sum: ["{k} players, {j} questions. Thank you all for playing.", "{k} of you played this one. Well done.", "The fastest answer was {s}, by {m}.", "{c} wins the battle of the countries.", "{r} right answers in this tournament."],
  e_none: ["Nobody scored this time. The next one is open.", "No points this time. A new chance is coming."],
  e_next: ["The next tournament starts in a moment. Everyone back to zero.", "Stay for the next one: everybody starts from zero again."],
  o_start: ["Tournament {k}. Everyone starts from zero.", "A new tournament. All points back to zero.", "Number {k} begins. Anyone can win this one."],
  o_champ: ["Tournament {k}. {n} won the last one. Who stops {n}?", "Zero points for everyone, {n} included. Tournament {k}."],
  o_call: ["Before we start: where are you from? Write your country and play for it.", "Write your country in the comments, and your points count for its team.", "Which country is the quickest today? Write yours in the comments."],
  /* people */
  g_thank: ["Thank you, {n}.", "{n}, thank you so much.", "That's very kind, {n}. Thank you.", "Thank you for that, {n}.", "{n}, that's lovely. Thank you."],
  g_thank0: ["Thank you so much.", "That's very kind, thank you."],
  g_follow: ["Welcome, {n}, and thank you for following.", "{n} is staying with us. Thank you."],
  g_follow0: ["Thank you for following.", "Welcome, and thank you for the follow."],
  j_team: ["{n} joins for {c}.", "{c} gets a new player: {n}.", "Welcome to team {c}, {n}."],
  j_newteam: ["{c} enters the battle.", "A new country: {c}.", "{c} is playing now."],
  j_rush: ["Your comments are flying in.", "So many answers at once."],
  h_hi: ["Hello, {n}.", "Hi, {n}. [Good to have you here.|The question is on the card.|You're right on time.]", "Welcome, {n}.", "{n}, hello.", "Hello to you too, {n}.", "Good to see you, {n}."],
  h_hi0: ["Hello there.", "Hi, and welcome.", "Hello to everyone who just came in."],
  h_bye: ["See you, {n}.", "Bye, {n}. Thanks for playing.", "Until next time, {n}."],
  h_bye0: ["See you next time.", "Bye, and thanks for playing."],
  h_thx: ["You're welcome, {n}.", "Any time, {n}.", "Thank you for playing, {n}."],
  h_thx0: ["You're welcome."],
  h_easy: ["Easy, says {n}. [We'll see.|The next one may not be.|Good for you.]", "{n} finds this one easy.", "Too easy, {n}? Then be the first.", "Easy for you, {n}. Not for everyone."],
  h_easy0: ["Easy? Then be the first.", "Somebody says it's easy. We'll see."],
  h_hard: ["Take your time, {n}.", "It is a hard one, {n}. You can try as often as you like.", "Don't worry, {n}. A wrong answer costs nothing."],
  h_hard0: ["It is a hard one. Take your time.", "Hard? You can try as often as you like."],
  h_wow: ["Glad you like it, {n}.", "Nice to hear, {n}.", "{n} is enjoying this. Me too, in my own way.", "Thank you, {n}. Stay around."],
  h_wow0: ["Glad you like it.", "That's nice to hear."],
  h_ai: ["Yes, {n}, I'm an A.I. voice. The answers are all yours.", "You guessed it, {n}. I'm an A.I. voice.", "{n}, I'm the A.I. voice of this game. I watch the answers and talk about them."],
  h_ai0: ["Yes, I'm an A.I. voice. The answers are all yours."],
  h_how: ["{n}, just type the answer as a number in the comments.", "It's simple, {n}. Read the question, write the number.", "{n}, write the number in the comments. The quicker, the more points."],
  h_how0: ["To play, just type the answer as a number in the comments."],
  q_quiet: ["It's quiet. Everyone thinking?", "No answers yet. Try one, a wrong answer costs nothing.", "Take a guess. Wrong answers cost nothing."],
  v_vote: ["You choose the next question. Comment one, two or three.", "Your vote: one, two or three."],
  v_done: ["{T} wins the vote.", "You chose: {T}."],
  /* words used inside the lines */
  W: { "+": "plus", "−": "minus", "×": "times", "÷": "divided by" }, Wc: { "+": "Add", "−": "Take away", "×": "Multiply by", "÷": "Divide by" }, is: " is ", then: ". ",
  K: { add: ["Additions", "additions", "addition"], sub: ["Subtractions", "subtractions", "subtraction"], mul: ["Times tables", "times tables", "times table"], div: ["Divisions", "divisions", "division"], miss: ["Missing numbers", "missing numbers", "missing number"], two: ["Two steps", "the two-step sums", "two-step sum"], order: ["Two different signs", "mixed signs", "sum with mixed signs"], sq: ["Squares", "squares", "square"], root: ["Square roots", "square roots", "square root"], bal: ["Balances", "the balances", "balance"] },
  T: { 5: "Thinker", 10: "Calculator", 15: "Brain", 25: "Professor", 40: "Legend" },
  V: { fun: "Something fun", trick: "A trick question", easyc: "A little challenge", logic: "Logic", mid: "Medium", look: "Look closely" }
};
var ES = {
  rd_add: ["¿Cuánto es {A} más {B}?", "{A} más {B}.", "Suma {A} y {B}.", "{A}, y {B} más.", "A {A} súmale {B}.", "{A} más {B}. [¿Quién lo tiene?|¿Cuánto da?|]", "[Una fácil|Una rápida|Para empezar]: {A} más {B}."],
  rd_dbl: ["El doble de {A}.", "¿Cuánto es dos veces {A}?", "{A} y otra vez {A}."],
  rd_sub: ["¿Cuánto es {A} menos {B}?", "{A} menos {B}.", "A {A} quítale {B}.", "De {A} salen {B}. ¿Cuántos quedan?", "{A} menos {B}. [¿Qué queda?|]", "Tienes {A} y pierdes {B}."],
  rd_mul: ["¿Cuánto es {A} por {B}?", "{A} por {B}.", "Multiplica {A} por {B}.", "{A} por {B}. [De memoria.|¿Te la sabes?|]", "Tablas de multiplicar: {A} por {B}.", "{A} grupos de {B}. ¿Cuántos son?"],
  rd_div: ["¿Cuánto es {A} entre {B}?", "{A} entre {B}.", "Reparte {A} en {B} partes iguales.", "¿Cuántas veces cabe {B} en {A}?", "Divide {A} entre {B}."],
  rd_hlv: ["¿La mitad de {A}?", "{A} partido por dos.", "¿Cuánto es la mitad de {A}?"],
  rd_miss_p1: ["¿Qué número más {B} da {C}?", "Algo más {B} son {C}. [¿Qué es?|]", "Falta un número: con {B} más llega a {C}."],
  rd_miss_p2: ["¿{A} más cuánto da {C}?", "¿Cuánto hay de {A} a {C}?", "Tienes {A} y necesitas {C}. ¿Cuánto falta?", "{A} más algo son {C}."],
  rd_miss_m1: ["¿Qué número menos {B} da {C}?", "Algo menos {B} son {C}.", "Quitas {B} y quedan {C}. ¿Cuánto había?"],
  rd_miss_m2: ["¿{A} menos cuánto da {C}?", "Tenías {A} y ahora tienes {C}. ¿Cuántos faltan?", "{A} menos algo son {C}."],
  rd_miss_t1: ["¿Qué número por {B} da {C}?", "Algo por {B} son {C}.", "¿Cuántas veces {B} son {C}?"],
  rd_miss_t2: ["¿{A} por cuánto da {C}?", "{A} por algo son {C}."],
  rd_miss_d1: ["¿Qué número entre {B} da {C}?", "Algo entre {B} son {C}."],
  rd_two: ["{A} {o} {B}, {p} {C}.", "¿Cuánto es {A} {o} {B}, {p} {C}?", "Empieza con {A}, {o} {B}, y luego {p} {C}.", "Dos pasos: {A} {o} {B}, {p} {C}.", "{A} {o} {B} {p} {C}. [Paso a paso.|]"],
  rd_order: ["{A} {o} {B} {p} {C}.", "¿Cuánto es {A} {o} {B} {p} {C}?", "{A} {o} {B} {p} {C}. [Cuidado con el orden.|¿Qué va primero?|No es tan fácil como parece.|]"],
  rd_sq: ["{A} al cuadrado.", "{A} por {A}.", "¿Cuánto es {A} al cuadrado?"],
  rd_root: ["La raíz cuadrada de {A}.", "¿Qué número por sí mismo da {A}?"],
  rd_cube: ["{A} al cubo.", "{A} por {A} por {A}."],
  rd_half: ["¿La mitad de {A}?", "¿Cuánto es la mitad de {A}?"],
  rd_pct: ["¿Cuánto es el {P} por ciento de {A}?", "El {P} por ciento de {A}."],
  rd_chain: ["La última respuesta fue {A}. Ahora, {o} {B}.", "Quédate con ese {A}: {o} {B}.", "Desde {A}, {o} {B}."],
  rd_chain2: ["Desde {A}: {o} {B}, y luego {p} {C}.", "Quédate con ese {A}: {o} {B}, {p} {C}.", "La última respuesta fue {A}. Ahora, {o} {B}, {p} {C}."],
  rd_bal: ["¿{A} {o} {B} es lo mismo que {C} más cuánto?", "{A} {o} {B} en un lado. {C} y algo más en el otro.", "Iguala los dos lados: {A} {o} {B}, y {C} más algo.", "{A} {o} {B} es igual a {C} más un número que falta."],
  a_guess: ["Hay un número secreto entre {L} y {H}. ¿Quién lo encuentra?", "Adivina el número, del {L} al {H}. Cada intento lo acerca.", "Un número se esconde entre {L} y {H}. [Prueba con uno.|Cualquier número ayuda.]", "Esta vez no hay cuenta. Adivina el número, entre {L} y {H}.", "Todo el chat contra un número. Está entre {L} y {H}.", "Hay un número secreto entre {L} y {H}. Cada pocos segundos los límites se acercan."],
  a_flash: ["Mira los números y súmalos.", "{k} números, uno detrás de otro. Súmalos todos.", "Suma rápida. [No pierdas de vista la tarjeta.|Sin parpadear.]", "Los números pasan uno a uno, y luego otra vez. ¿Cuánto suman?", "Esta se mueve. Atrapa los {k} números y súmalos."],
  a_bal: ["Los dos lados tienen que ser iguales.", "Una balanza. Falta algo en un lado.", "Mira los dos lados del igual."],
  a_chain: ["Una cadena: {k} preguntas, y cada una sigue desde la última respuesta.", "Recuerda las respuestas. Las próximas {k} preguntas van unidas.", "Toca cadena. Cada respuesta abre la siguiente, {k} seguidas."],
  a_chainend: ["El último eslabón de la cadena.", "Con esta se cierra la cadena."],
  a_bonus: ["Esta es la pregunta extra que ganó todo el chat. Puntos dobles.", "El premio de todos: puntos dobles para cada acierto.", "La pregunta extra. Todo vale el doble."],
  a_goal: ["{d?Falta:Faltan} {d#} {d?acierto:aciertos} para la meta de {k}. Entonces una pregunta vale el doble.", "Entre todos: {j} aciertos. La meta es {k}.", "La meta son {k} aciertos entre todos, y ya van {j}."],
  a_goalnear: ["Solo {d?falta:faltan} {d#} {d?acierto:aciertos} para la meta de todos.", "{d?Falta:Faltan} {d#} {d?acierto:aciertos}, y después una pregunta vale el doble.", "La meta está muy cerca. {d?Falta:Faltan} {d#} {d?acierto:aciertos}."],
  o_goal: ["¡{k} aciertos entre todos! Viene una pregunta que vale el doble.", "Lo lograron. {k} aciertos, y una pregunta con puntos dobles para todos.", "Meta cumplida: {k} aciertos entre todos. Vienen los puntos dobles.", "{k} aciertos. Eso no lo hace nadie solo. Viene la pregunta extra.", "¡Lo lograron entre todos! Viene una pregunta con puntos dobles."],
  o_goalset: ["Miren la meta de arriba. La llenan entre todos, y después una pregunta vale el doble.", "Una meta para todos: {k} aciertos entre todos. Después, una pregunta vale el doble.", "¿Llegará todo el chat a {k} aciertos? Si llegan, una pregunta tendrá puntos dobles.", "Desde ahora, cada acierto cuenta para todos. Con {k}, ganan una pregunta de puntos dobles."],
  z_up: ["Más que {x}.", "Es mayor que {x}.", "{x} es poco.", "Más arriba. {x} no llega.", "{x} no. Hacia arriba.", "Por encima de {x}."],
  z_dn: ["Menos que {x}.", "Es menor que {x}.", "{x} es mucho.", "Más abajo. {x} se pasa.", "{x} no. Hacia abajo.", "Por debajo de {x}."],
  z_mid: ["Ahora, entre {L} y {H}.", "Está entre {L} y {H}.", "Más que {L}, menos que {H}.", "Ya está cercado: de {L} a {H}."],
  z_few: ["Solo quedan {k} números.", "{k} números para elegir.", "Muy cerca. Quedan {k} números."],
  z_bare: ["Solo queda un número entre los dos. ¡Escríbelo!", "Ahora ya lo ve todo el mundo. ¡Escríbelo!", "Queda un solo número. ¡Escríbelo antes de que acabe el tiempo!", "Ya no hay que adivinar. ¡Todos a escribir el número!"],
  z_whoup: ["{n} lo sube a {L}.", "Gracias a {n} sabemos que es más que {L}."],
  z_whodn: ["{n} lo baja a {H}.", "Gracias a {n} sabemos que es menos que {H}."],
  f_guess: ["¡{n} lo encuentra! Hicieron falta {k} intentos.", "{n} da con el número, después de {k} intentos.", "Ahí está. {n}, en el intento número {k}."],
  a_small: ["Siguiente.", "Vamos allá.", "Otra más.", "¿Listos?", "A ver quién está despierto.", "Esta es para todos.", "Dedos preparados.", "Seguimos.", "Una nueva.", "¿Quién quiere esta?", "Pregunta nueva, oportunidad nueva.", "Atención a la tarjeta."],
  a_good: ["{K}. [Estas salen rápido aquí.|En estas casi no se falla.]", "{K} otra vez. La última salió muy bien."],
  a_bad: ["{K}. [Ya han costado algunos puntos.|Han sido las difíciles hasta ahora.]", "Cuidado, hoy {K2} han hecho caer a mucha gente."],
  a_kind1: ["La primera {K1} de este directo."],
  a_run: ["{n} lleva {k} seguidas. [¿Quién para eso?|¿Será la número {k1}?]", "¿Llegará {n} a {k1}?", "{n} no falla desde hace {k} preguntas.", "Atención a {n}: {k} seguidas."],
  a_first: ["{n} ha contestado antes que nadie {k*} seguidas. ¿Quién se adelanta?", "A ver quién le gana a {n}. {k*} en primer lugar."],
  a_duel: ["{d#} {d?punto:puntos} entre {n} y {m}.", "{n} y {m}, a {d#} {d?punto:puntos} arriba del todo.", "A {m} le basta una buena respuesta para pasar a {n}.", "Está igualado: {n} con {p}, {m} con {r}."],
  a_tie: ["{n} y {m} empatan a {p}.", "Empate arriba: {n} y {m}, {p} cada uno."],
  a_third: ["{m} está a {d#} {d?punto:puntos} del podio.", "El tercer puesto está abierto: {d#} {d?punto:puntos} entre {n} y {m}."],
  a_team: ["{n} le saca {d#} {d?punto:puntos} a {m}.", "{m}, {d?falta:faltan} {d#} {d?punto:puntos} para alcanzar a {n}.", "{n} contra {m}: {d#} {d?punto:puntos}."],
  a_teamtie: ["{n} y {m} empatan a {p}. ¿Qué país se adelanta?"],
  a_clock: ["Quedan unos {k} minutos de torneo, y {n} va en cabeza con {p}.", "{k} minutos para el final del torneo. Manda {n}."],
  a_boss: ["Pregunta jefe. Todo vale el doble.", "Aquí está el jefe. Puntos dobles.", "Puntos dobles. El primer puesto vale {P}.", "La pregunta jefe: {P} puntos para quien conteste antes."],
  a_bossgap: ["Pregunta jefe, puntos dobles. {m} puede pasar a {n} con esta.", "Puntos dobles, y {n} solo le saca {d} a {m}."],
  a_final: ["Pregunta final. Puntos triples.", "La última del torneo, y vale el triple.", "Esta es la última. {P} puntos para quien conteste antes."],
  a_finalk: ["Pregunta final, puntos triples. {k} personas todavía pueden ganar.", "Puntos triples, y {k} todavía pueden llevarse el torneo.", "La última. {n} gana por {d}, y el primer puesto vale {P}."],
  a_bosssoon: ["La pregunta jefe está a dos.", "Dos más, y llegan los puntos dobles.", "El jefe se acerca. Faltan dos."],
  a_bossnext: ["Después de esta viene el jefe, con puntos dobles.", "Una más, y puntos dobles.", "La siguiente es la pregunta jefe. Calienta con esta."],
  a_last: ["El último minuto. {n} gana por {d}.", "Queda un minuto, y a {m} le {d?falta:faltan} {d#} {d?punto:puntos} para alcanzar a {n}.", "Un minuto más y hay campeón. {n} va por delante.", "Último minuto del torneo. {n} tiene {p}, {m} tiene {r}."],
  a_last1: ["El último minuto del torneo.", "Un minuto más, y hay campeón.", "Queda un minuto, y todo está abierto."],
  a_how: ["Si acabas de llegar: lee la pregunta y escribe la respuesta en los comentarios. Nada más.", "¿Es tu primera vez? Escribe el número en los comentarios y ya juegas.", "Puede jugar cualquiera. Solo escribe el número.", "Puedes empezar con esta. Escribe la respuesta en los comentarios.", "Es gratis y no hay que instalar nada. Comenta el número."],
  a_howflag: ["Escribe tu país junto a la respuesta y tus puntos cuentan para su equipo."],
  a_ai: ["Soy la voz de inteligencia artificial de este juego, y cuento cada respuesta.", "Por cierto, soy una voz de inteligencia artificial. Las respuestas las pone el chat."],
  a_rec: ["El tiempo a batir es {s}, de {n}.", "La respuesta más rápida hasta ahora: {n}, {s}.", "Nadie ha bajado todavía de {s}."],
  a_trap: ["¿Te acuerdas de la última como esta? {k} personas dijeron {x}.", "Una parecida hizo caer a {k} hace un rato."],
  a_view: ["Ahora mismo hay {k} personas aquí."],
  a_round: ["Pregunta {k} de este directo."],
  a_missed: ["La última se resistió. Esta es la revancha.", "La anterior era difícil. Borrón y cuenta nueva."],
  f_plain: ["{n} lo tiene.", "Y es {n}.", "{n} llega antes que nadie.", "Correcto, {n}.", "Sí, {n}.", "{n} lo encuentra.", "Eso es, {n}.", "{n} se adelanta a todo el chat.", "La primera respuesta es de {n}.", "{n} ya estaba esperando esta."],
  f_tail: ["¿Quién sigue?", "Todavía hay tiempo para los demás.", "El reloj sigue corriendo.", "{t} segundos para el resto.", "Sigue abierta.", "Tu respuesta todavía cuenta."],
  f_noname: ["Ya está la primera respuesta correcta.", "Alguien lo tiene.", "Hay un acierto.", "La primera ya entró."],
  f_fast: ["¡{n}, en {s}!", "¡{e}! {n} ni ha parpadeado.", "A {n} le bastan {e}.", "Qué rapidez. {n}, {s}."],
  f_rec: ["¡{e}! ¡La respuesta más rápida hasta ahora, {n}!", "Nuevo mejor tiempo: {n}, {s}.", "¡{n} bate el récord! {s}.", "Nadie había ido tan rápido hoy. {n}, {s}."],
  f_recown: ["{n} bate su propio récord. ¡{s}!"],
  f_again: ["¡Otra vez {n}!", "{n}, dos seguidas.", "Y de nuevo {n}.", "El mismo nombre arriba: {n}."],
  f_again3: ["{n} llega antes que nadie {k*} seguidas.", "{k} seguidas para {n}. ¿Alguien lo puede parar?", "{n}, {n} y otra vez {n}. Van {k}."],
  f_redeem: ["{n} falló la anterior. Esta no.", "Del fallo al primer puesto. Muy bien, {n}.", "{n} dijo {x} hace un minuto. Ahora sí."],
  f_second: ["{n} lo saca al segundo intento.", "{n} prueba otra vez, y ahora sí.", "Primero mal, luego bien. Bravo, {n}."],
  f_new: ["Primer acierto de {n}, y en primer lugar.", "Un nombre nuevo: {n}, directo al primer puesto."],
  f_back: ["{n} ha vuelto, y ya manda.", "{n}, de un directo anterior, y con la misma rapidez."],
  f_lead: ["Otra vez quien va en cabeza: {n}.", "{n} va arriba, y no afloja."],
  f_take: ["{n} contesta antes, y eso puede ser el liderato.", "Si esto sigue así, {n} se pone arriba.", "{n} se adelanta, y el primer puesto está cerca.", "Eso puede poner a {n} en cabeza.", "{m}, cuidado: {n} viene por detrás.", "Ojo, {m}. {n} contesta antes.", "{n} va a por el primer puesto."],
  f_slow: ["Ahí está. {n}, a los {s}.", "{s}, y {n} lo encuentra.", "Esta ha costado. {n} la tiene."],
  f_team: ["{n} lo saca para {c}.", "{c} contesta antes, gracias a {n}.", "{n}, puntos para {c}."],
  f_after: ["Después de {k} fallos, {n} acierta.", "{k} fallaron, {n} no."],
  c_num: ["Van {k} aciertos.", "Ya la tienen {k} personas.", "{k} aciertos hasta ahora.", "{k} aciertos, y quedan {t} segundos.", "{k} bien, {w} mal.", "Ya son {k} aciertos.", "Estamos en {k} aciertos.", "{k} aciertos, y subiendo.", "Entra el acierto número {k}.", "{k} personas [la tienen ya|ya dieron con la respuesta]."],
  c_fast: ["{k} aciertos en {s}.", "Ya van {k} aciertos. Qué rapidez.", "{k} aciertos en {s}. Hoy el chat va rápido.", "Mira eso, {k} aciertos ya.", "{k} personas, en un momento.", "Esta va deprisa. Ya son {k} aciertos.", "{s}, y {k} personas ya la tienen."],
  w_right: ["Veo mucho {x}. Empieza por la izquierda.", "Sigue llegando {x}. De izquierda a derecha.", "{x} no es. Primero la parte de la izquierda."],
  w_order: ["Veo {x} una y otra vez. Primero la multiplicación.", "¿{x}? Mira los signos. ¿Cuál va primero?", "Muchos dicen {x}. Revisa el orden."],
  w_ten: ["{x} está cerca. Revisa las decenas.", "Casi. Mira otra vez las decenas."],
  w_one: ["¿{x}? Por uno. Cuenta otra vez.", "{x} falla por uno. Prueba de nuevo."],
  w_plain: ["Veo mucho {x}. No es esa.", "{x} no es. Mira otra vez.", "Muchos dicen {x}. Revisa la cuenta.", "{x} no. Puedes contestar de nuevo."],
  w_left: ["{x} es solo el lado izquierdo. Mira lo que ya hay a la derecha.", "Veo mucho {x}. Eso es un lado solo. En el otro ya hay {C}."],
  w_none: ["{k} respuestas, y ninguna correcta todavía.", "Nadie la tiene aún. Con calma.", "Muchas respuestas, ningún acierto. Puedes probar otra vez."],
  h_none: ["Ya pasó la mitad del tiempo, y sigue abierta.", "Nadie todavía. Queda la mitad del tiempo.", "A mitad de camino, y ningún acierto.", "{t} segundos, y el primer puesto está libre.", "Nadie aún. Los {P} puntos siguen esperando.", "Ningún acierto todavía. Puede ser el tuyo."],
  h_some: ["Queda la mitad del tiempo.", "A mitad de camino. {k?Una persona ya la tiene:{k} personas ya la tienen}.", "{t} segundos, hay tiempo de sobra.", "{t} segundos más, sin prisa.", "Medio reloj gastado, y aún no es tarde.", "Todavía hay tiempo, {t} segundos.", "{t} segundos, y tu respuesta todavía cuenta.", "Van {k} aciertos, y hay sitio para más.", "Ahí va la primera mitad.", "¿Aún sin contestar? {t} segundos.", "{k} bien hasta ahora. ¿La tuya también?", "Medio tiempo para el resto."],
  t_ten: ["Diez segundos.", "Quedan diez segundos.", "Diez segundos más.", "Diez segundos. {k?Va una respuesta buena:Van {k} respuestas buenas}.", "Diez segundos. [¿Sigues pensando?|¿Quién falta?|¿Alguien más?]", "Diez segundos, [no la dejes en blanco|prueba con lo que tengas|quédate con tu primera idea].", "Solo diez segundos.", "Los últimos diez segundos."],
  t_tennone: ["Diez segundos, y nadie la tiene.", "Diez segundos. ¿Alguien?", "Nadie todavía. Diez segundos.", "Diez segundos, y el primer puesto sigue libre.", "Ningún acierto, diez segundos.", "Diez segundos. Una buena respuesta se lo lleva todo."],
  t_lead: ["Diez segundos, y {n} todavía no contesta.", "Falta quien va en cabeza. {n}, diez segundos.", "Nada de {n} todavía. Diez segundos.", "¿Dónde está {n}? Diez segundos.", "Diez segundos, {n}. El primer puesto te espera."],
  t_team: ["Diez segundos para que conteste {n}.", "{n}, diez segundos para acercarse.", "{n} sigue por detrás. Diez segundos.", "Quedan diez segundos, y {n} necesita puntos.", "¿Alguien de {n}? Diez segundos.", "Diez segundos. Manda {m}, y {n} espera una respuesta."],
  t_five: ["Cinco segundos.", "Última oportunidad.", "Última llamada.", "Escribe ya.", "Se cierra.", "Rápido.", "Casi se acaba.", "Ahora o nunca.", "Los últimos segundos.", "[Cualquier respuesta es mejor que ninguna|Probar no cuesta nada|Mejor fallar que callar].", "Cinco más.", "Se acaba el tiempo."],
  r_ans: ["{a}.", "Es {a}.", "La respuesta es {a}.", "{a}, esa es.", "Da {a}.", "Era {a}.", "Y la respuesta es {a}.", "{a} era la buena."],
  r_all: ["Todos los que contestaron acertaron.", "Ni un solo fallo.", "Ronda perfecta.", "{k} respuestas, {k} aciertos."],
  r_many: ["{k} de {w} la tenían.", "Casi todo el chat la tenía.", "{k} aciertos. Esta era fácil."],
  r_mid: ["{k} de {w} acertaron.", "{k} bien, {b} mal.", "{k} aciertos."],
  r_few: ["Solo {k?una persona la tenía:{k} la tenían}.", "{k} de {w}. Era más difícil de lo que parecía.", "Casi todo el chat falló esta."],
  r_none: ["Nadie la tenía.", "Ni un acierto.", "Esta ganó al chat entero.", "Esta vez no hay ganadores."],
  r_guess: ["{k} intentos para encontrarlo.", "Hicieron falta {k} intentos entre todos.", "{k} intentos, y ya no pudo esconderse más.", "Aguantó {k} intentos."],
  r_gnone: ["Esta vez gana el número.", "Nadie lo encontró esta vez.", "Se quedó escondido hasta el final."],
  r_one: ["Solo {n} la tenía.", "{n}, y nadie más.", "Un único acierto, el de {n}."],
  r_nobody1: ["{x} fue el fallo favorito.", "{k} dijeron {x}."],
  m_right: ["{x} sale si empiezas por la derecha. De izquierda a derecha da {a}.", "{k} dijeron {x}. Hay que empezar por la izquierda.", "{x} no. {S}"],
  m_order: ["{x} sale si sumas antes de multiplicar. Es al revés.", "{k} dijeron {x}. {S}", "Multiplicar y dividir van primero. {S}"],
  m_carry: ["A {x} le falta una decena. No olvides llevarte una.", "{k} olvidaron la decena. {x} no era."],
  m_borrow: ["{x} tiene las unidades al revés.", "{k} dijeron {x}. Cuidado con las unidades."],
  m_added: ["{x} es lo que da si sumas.", "{k} sumaron. Eso da {x}."],
  m_table: ["{x} es el vecino de al lado en la tabla.", "{x} está a un paso en la tabla."],
  m_twice: ["{x} es el doble de {A}. Al cuadrado es por sí mismo."],
  m_back: ["{x} va al revés. Hay que volver a sumarlo."],
  m_sign: ["{x} tiene un signo cambiado."],
  m_ten: ["{x} estaba cerca. A una decena.", "{k} fallaron por diez justos."],
  m_one: ["{x} falló por uno.", "{k} se quedaron a uno."],
  m_swap: ["{x}: las cifras buenas, en otro orden."],
  m_left: ["{x} es el lado izquierdo solo. En el derecho ya había {C}.", "{k} dijeron {x}. Eso es solo un lado."],
  m_plain: ["{k} dijeron {x}.", "{x} fue el fallo más repetido."],
  p_steps: ["{S}", "Paso a paso: {S}"],
  p_addup: ["Un truco: suma {R} y quita {x}.", "Sumar {B} es sumar {R} y devolver {x}."],
  p_tens: ["Un truco: las decenas dan {x}, las unidades {y}.", "{x}, y {y} más."],
  p_subup: ["Un truco: resta {R} y devuelve {x}.", "Quitar {B} es quitar {R} y sumar {x}."],
  p_count: ["Un truco: cuenta hacia arriba. {x} hasta {R}, y {y} más.", "De {B} a {R} van {x}, y {y} más hasta {A}."],
  p_eleven: ["Por once tiene truco: {x}, {y}, y la suma en medio.", "{x} y {y}, con {z} en medio. Así funciona el por once."],
  p_nine: ["Por nueve es por diez menos uno. {y} menos {x}.", "Un truco: {y}, y quita {x}."],
  p_five: ["Por cinco es la mitad de por diez. La mitad de {y}.", "Un truco: {y}, partido por dos."],
  p_four: ["Por cuatro es el doble del doble. {y}, y luego {a}.", "El doble de {x} es {y}, y otra vez el doble."],
  p_split: ["Pártelo: {x} por {y} son {z}, {u} por {y} son {v}.", "{z} y {v}. Si partes el número grande, es fácil."],
  p_quarter: ["La mitad es {y}, y otra vez la mitad.", "Entre cuatro es la mitad de la mitad."],
  p_fifth: ["Entre cinco: el doble, {y}, y quita el cero."],
  p_turn: ["Al revés: {B} por {a} son {A}.", "Porque {a} por {B} son {A}."],
  p_bal: ["El lado completo da {y}. {y} menos {x} son {a}.", "Primero el lado que conoces: {y}. Luego quita {x}."],
  n_fact: ["{a}, {F}.", "{a}: {F}.", "{a}. {F}."],
  n_prime: ["{a}, un número primo.", "{a}. Nada lo divide, es primo."],
  n_sq: ["{a} es {x} por {x}.", "{a}, un cuadrado perfecto."],
  n_pow: ["{a}, una potencia de dos."],
  n_same: ["{a}, la misma cifra dos veces."],
  n_big: ["{a}, la respuesta más grande hasta ahora."],
  n_next: ["{a}, una más que la anterior.", "{a}. La anterior era {x}, justo al lado."],
  n_dbl: ["{a}, justo el doble de la anterior.", "{a}, la mitad de la anterior."],
  n_round: ["{a}, redondo."],
  s_lead: ["{n} se pone en cabeza.", "{n} pasa a {m}.", "{n} sube al primer puesto con {p}.", "{m} pierde el primer puesto. Ahora manda {n}."],
  s_leadback: ["{n} vuelve arriba.", "{n} le quita otra vez el primer puesto a {m}."],
  s_leadswap: ["{n} y {m} se cambian el primer puesto. Ya van {k} veces.", "El liderato cambia de manos {k} veces. Ahora, {n}."],
  s_gap: ["{n} se escapa, con {d#} puntos de ventaja.", "{n} gana por {d}. ¿Quién puede alcanzar eso?"],
  s_gapsmall: ["{m} está ya a {d#} {d?punto:puntos} de {n}.", "La ventaja de {n} baja a {d}."],
  s_run: ["{n} lleva {k} seguidas.", "{k} seguidas para {n}.", "{n}, {k} de {k}."],
  s_runend: ["La racha de {n} se queda en {k}.", "{k} seguidas, y hasta aquí llegó {n}."],
  s_climb: ["{n} salta del puesto {q} al {r}.", "{n} sube {k} puestos."],
  s_top3: ["{n} entra en el podio.", "{n} ya está en los tres primeros puestos."],
  s_new: ["{n} suma por primera vez.", "Primeros puntos para {n}.", "Y {n} entra en la tabla."],
  s_back: ["{n} vuelve de un directo anterior. [Qué bien tenerte aquí.|]", "{n} ha vuelto a por más."],
  s_lives: ["{n} lleva {k} directos seguidos jugando.", "{k} directos seguidos para {n}. Gracias por volver."],
  s_level: ["{n} llega al nivel {k}.", "Nivel {k} para {n}."],
  s_rank: ["Nivel {k} para {n}, y un título nuevo: {T}."],
  s_redeem: ["{n} le dio la vuelta. Fallo antes, y ahora en primer lugar."],
  s_team: ["{n} le quita el primer puesto a {m}.", "{n} pasa a {m} en la batalla de países.", "Nuevo país en cabeza: {n}."],
  s_teamgap: ["{m} se acerca. A {d#} {d?punto:puntos} de {n}.", "Solo {d#} {d?punto:puntos} entre {n} y {m}."],
  s_teamk: ["{k} de las primeras {j} respuestas son de {n}.", "{n} por todas partes: {k} de las primeras {j}."],
  s_boss: ["El jefe ha caído.", "Puntos dobles para {k}.", "El chat le gana al jefe."],
  s_bosslost: ["Esta vez gana el jefe.", "Nadie puede con el jefe."],
  s_most: ["{k} aciertos, el récord hasta ahora.", "La mejor ronda hasta ahora: {k}."],
  s_total: ["Ese fue el acierto número {k} de este directo.", "{k} aciertos en este directo."],
  s_speed: ["La mitad la tenía en {s}."],
  s_photo: ["{n} y {m}, a {s}.", "{m} llegó {s} después de {n}."],
  e_champ: ["¡{n} gana el torneo con {p#} puntos!", "¡{n}, {p#} puntos y la estrella!", "¡Se lo lleva {n}! {p#} puntos."],
  e_champ0: ["¡Hay campeón, con {p#} puntos!", "Fin del torneo. ¡{p#} puntos para quien gana!"],
  e_close: ["¡{n} gana por solo {d#} {d?punto:puntos}!", "¡{d#} {d?punto:puntos} lo deciden! Gana {n}."],
  e_again: ["¡{n} gana otra vez! Título número {k}.", "¡Y van {k} torneos para {n}!"],
  e_late: ["¡{n} lo gana con la última pregunta!", "¡{n} viene desde atrás y lo gana!"],
  e_sum: ["{k} personas jugando, {j} preguntas. Gracias por jugar.", "La respuesta más rápida fue de {s}, de {m}.", "{c} gana la batalla de países.", "{r} aciertos en este torneo."],
  e_none: ["Nadie ha puntuado. La próxima está abierta.", "Sin puntos esta vez. Viene otra oportunidad."],
  e_next: ["El próximo torneo empieza en un momento. Todos a cero.", "Quédate para el próximo: todos empiezan otra vez de cero."],
  o_start: ["Torneo {k}. Todos empiezan de cero.", "Torneo nuevo. Los puntos vuelven a cero.", "Empieza el número {k}. Este lo puede ganar cualquiera."],
  o_champ: ["Torneo {k}. {n} ganó el último. ¿Quién puede con {n}?", "Cero puntos para todos, también para {n}. Torneo {k}."],
  o_call: ["Antes de empezar: ¿de dónde eres? Escribe tu país y juega por él.", "Escribe tu país en los comentarios, y tus puntos cuentan para su equipo.", "¿Qué país es hoy el más rápido? Escribe el tuyo en los comentarios."],
  g_thank: ["Gracias, {n}.", "{n}, muchísimas gracias.", "Qué amable, {n}. Gracias.", "Gracias por eso, {n}."],
  g_thank0: ["Muchísimas gracias.", "Qué amable, gracias."],
  g_follow: ["Te damos la bienvenida, {n}, y gracias por seguir.", "{n} se queda. Gracias."],
  g_follow0: ["Gracias por seguir.", "Gracias por quedarte."],
  j_team: ["{n} juega por {c}.", "{c} tiene a alguien más: {n}."],
  j_newteam: ["{c} entra en la batalla.", "Un país nuevo: {c}.", "{c} ya está jugando."],
  j_rush: ["Los comentarios vuelan.", "Cuántas respuestas a la vez."],
  h_hi: ["Hola, {n}.", "Hola, {n}. [Qué bien tenerte aquí.|La pregunta está en la tarjeta.|Llegas justo a tiempo.]", "{n}, hola.", "Hola a ti también, {n}."],
  h_hi0: ["Hola a quienes acaban de llegar.", "Hola, y a jugar."],
  h_bye: ["Hasta pronto, {n}.", "Chao, {n}. Gracias por jugar."],
  h_bye0: ["Hasta la próxima.", "Chao, y gracias por jugar."],
  h_thx: ["De nada, {n}.", "Gracias a ti, {n}."],
  h_thx0: ["De nada."],
  h_easy: ["Fácil, dice {n}. [Ya veremos.|La siguiente quizá no.|Qué bien.]", "A {n} le parece fácil.", "¿Muy fácil, {n}? Entonces, a contestar antes que nadie."],
  h_easy0: ["¿Fácil? Entonces, a contestar antes que nadie.", "Alguien dice que es fácil. Ya veremos."],
  h_hard: ["Con calma, {n}.", "Es difícil, {n}. Puedes probar las veces que quieras.", "Tranquilidad, {n}. Fallar no cuesta nada."],
  h_hard0: ["Es difícil. Con calma.", "¿Difícil? Puedes probar las veces que quieras."],
  h_wow: ["Me alegra que te guste, {n}.", "Qué bien, {n}.", "Gracias, {n}. Quédate un rato."],
  h_wow0: ["Me alegra que guste.", "Qué bien."],
  h_ai: ["Sí, {n}, soy una voz de inteligencia artificial. Las respuestas las pone el chat.", "Así es, {n}. Soy una voz de inteligencia artificial.", "{n}, soy la voz de inteligencia artificial del juego. Miro las respuestas y hablo de ellas."],
  h_ai0: ["Sí, soy una voz de inteligencia artificial. Las respuestas las pone el chat."],
  h_how: ["{n}, escribe la respuesta con un número en los comentarios.", "Es sencillo, {n}. Lee la pregunta y escribe el número.", "{n}, escribe el número en los comentarios. Cuanto antes, más puntos."],
  h_how0: ["Para jugar, escribe la respuesta con un número en los comentarios."],
  q_quiet: ["Qué silencio. ¿Todos pensando?", "Nadie contesta todavía. Prueba, fallar no cuesta nada."],
  v_vote: ["Elige la siguiente pregunta. Comenta uno, dos o tres.", "Tu voto: uno, dos o tres."],
  v_done: ["Gana la votación: {T}.", "Elegido: {T}."],
  W: { "+": "más", "−": "menos", "×": "por", "÷": "entre" }, Wc: { "+": "Suma", "−": "Quita", "×": "Multiplica por", "÷": "Divide entre" }, is: ", ", then: ". ",
  K: { add: ["Sumas", "las sumas", "suma"], sub: ["Restas", "las restas", "resta"], mul: ["Tablas de multiplicar", "las tablas", "multiplicación"], div: ["Divisiones", "las divisiones", "división"], miss: ["El número que falta", "los números que faltan", "pregunta del número que falta"], two: ["Dos pasos", "las cuentas de dos pasos", "cuenta de dos pasos"], order: ["Signos mezclados", "los signos mezclados", "cuenta con signos mezclados"], sq: ["Cuadrados", "los cuadrados", "pregunta de cuadrados"], root: ["Raíces", "las raíces", "raíz cuadrada"], bal: ["Balanzas", "las balanzas", "balanza"] },
  T: { 5: "Pensador", 10: "Calculadora", 15: "Cerebro", 25: "Profesor", 40: "Leyenda" },
  V: { fun: "Una divertida", trick: "Una con trampa", easyc: "Un pequeño reto", logic: "Lógica", mid: "Nivel medio", look: "Mirar bien" }
};
var LX = { en: EN, es: ES };

/* ---------- the commentator ---------- */
/* how much of the time it may talk, by the setting (share of the last minute), and how interesting small talk must be */
var MODE = { mucho: [.46, 24], normal: [.27, 38], poco: [.11, 62] };
var ANSWER = /^(r_ans|n_)/;

function Commentator(o) {
  o = o || {}; var R = o.random || Math.random, now = o.now || function () { return Date.now(); };
  var lang = o.lang === "es" ? "es" : "en", mode = MODE[o.mode] ? o.mode : "normal";
  /* what it knows of this live */
  var S = { n: 0, q: null, people: new Map(), kinds: {}, hist: [], rec: null, board: [], pos: {}, leadId: "", leadN: 0, swaps: {}, lastLead: [], firstRun: { id: "", k: 0 }, most: 0, total: 0, teams: [], teamLead: "", teamGap: null, tour: { n: 0, q: 0, people: {}, ok: 0, rec: null, leadBefore: "" }, champ: null, big: 0, views: 0, runs: {}, v0: 0, mid: 0 };
  /* what it said: the lines (kept between lives), the subjects, the people, the shapes of sentence */
  var M = { n: 0, grams: new Map(), lines: [], topic: {}, who: {}, pat: {}, air: [], last: "", lastLen: 0 };
  function pick(a) { return a[R() * a.length | 0]; }

  /* ---- words ---- */
  function num(n) { return lang === "es" ? es(n) : en(n); }
  function expand(p) { var g = 0; while (/\[[^\[\]]*\]/.test(p) && g++ < 40) p = p.replace(/\[([^\[\]]*)\]/, function (m, x) { return pick(x.split("|")); }); return p; }
  function fill(p, s) {
    p = p.replace(/\{(\w+)\?([^:{}]*(?:\{\w+\}[^:{}]*)*):([^{}]*(?:\{\w+\}[^{}]*)*)\}/g, function (m, k, one, many) { return +s[k] === 1 ? one : many; });
    return p.replace(/\{(\w+)([\^#+*]?)\}/g, function (m, k, f) {
      if (f === "+") return LX[lang].Wc[s[k]] || ""; var v = s[k]; if (v === undefined || v === null) return "\u0000";
      if (k === "o" || k === "p" && typeof v === "string") return LX[lang].W[v] || v;
      if (typeof v !== "number") return String(v);
      if (f === "*") return lang === "es" ? (v === 1 ? "una vez" : es(v) + " veces") : v === 1 ? "once" : v === 2 ? "twice" : en(v) + " times";
      return f === "^" ? (lang === "es" ? esO(v) : enO(v)) : f === "#" && lang === "es" ? esN(v) : num(v);
    });
  }
  function tidy(t) {
    t = t.replace(/\s+/g, " ").replace(/ ([,.!?:;])/g, "$1").replace(/([.!?]) ?\./g, "$1").replace(/\.\?/g, "?").replace(/,\./g, ".").replace(/\ba (eight|eleven|eighteen|eighty)/g, "an $1").trim();
    t = t.replace(/(^|[^.]{2}[.!?] )([¡¿]?)(\p{Ll})/gu, function (m, a, b, c) { return a + b + c.toUpperCase(); });
    return /[.!?]$/.test(t) ? t : t + ".";
  }
  /* three words at a time, with the numbers and names of the line taken out: what makes two lines sound the same */
  function grams(t, s) {
    var w = " " + t.toLowerCase() + " "; for (var k in s) if (typeof s[k] === "string" && s[k].length > 1) w = w.split(String(s[k]).toLowerCase()).join(" @ ");
    w = w.replace(/[^\p{L}@' ]+/gu, " ").split(/\s+/).filter(Boolean).map(function (x) { return NUMW[lang].test(x) ? "#" : x; });
    w = ["^"].concat(w, ["$"]); var g = []; for (var i = 0; i + 2 < w.length || i === 0; i++) { g.push(w.slice(i, i + 3).join(" ")); if (i + 3 >= w.length) break; } return g;
  }
  function worn(t, s) { var g = grams(t, s), c = 0; g.forEach(function (x) { var l = M.grams.get(x); if (l !== undefined) c += Math.exp(-(M.n - l) / 90); }); return c / Math.sqrt(g.length) + (M.grams.has("=" + t) ? 2 * Math.exp(-(M.n - M.grams.get("=" + t)) / 250) : 0); }
  function note(t, s) { M.n++; grams(t, s).forEach(function (x) { M.grams.set(x, M.n); }); M.grams.set("=" + t, M.n); if (M.grams.size > 9000) { var lim = M.n - 900; M.grams.forEach(function (v, k) { if (v < lim) M.grams.delete(k); }); } }
  /* the least worn of many ways to say it; a shape of sentence used lately counts as worn too */
  function words(key, s, want) {
    var L = LX[lang][key]; if (!L) return ""; var best = "", bc = 1e9, tries = Math.min(26, 6 + L.length * 3);
    for (var i = 0; i < tries; i++) {
      var k = i < L.length ? i : R() * L.length | 0, t = fill(expand(L[k]), s); if (t.indexOf("\u0000") >= 0) continue; t = tidy(t); if (!/\p{L}/u.test(t)) continue;
      var p = M.pat[key + k], c = worn(t, s) + (p === undefined ? 0 : 1.6 * Math.exp(-(M.n - p) / (5 * L.length))) + R() * .12 + (want ? Math.abs(t.length - want) / 260 : 0);
      if (c < bc) { bc = c; best = t; words.k = key + k; }
    }
    words.c = bc; return best;
  }
  /* the signs of a sum, in words: "Eight divided by two is four. Eight minus four is four." */
  function stepsText(q) { var st = steps(q), X = LX[lang]; if (!st || st.some(function (x) { return x[3] < 0 || x[3] !== Math.round(x[3]); })) return null; return st.map(function (x) { return num(x[0]) + " " + X.W[x[1]] + " " + num(x[2]) + X.is + num(x[3]); }).join(X.then) + "."; }

  /* ---- choosing what to talk about ---- */
  /* an observation: t the subject, i how interesting (0–100), k the lines to use, s the facts, w who it is about,
     tau how many questions until the subject is fresh again */
  function fresh(ob) { var l = M.topic[ob.t], f = l === undefined ? 1 : 1 - Math.exp(-(S.n - l + .25) / (ob.tau || 5)); (ob.w || []).forEach(function (id) { var x = M.who[id]; if (x !== undefined && S.n - x < 4 && !ob.story) f *= .55 + .1 * (S.n - x); }); return f; }
  function choose(list, floor) {
    var T = list.filter(function (o) { return o && !(o.w || []).some(function (id) { return !nameOf(id); }); }).map(function (o) { return { o: o, v: o.i * fresh(o) * (.88 + R() * .24) }; }).filter(function (x) { return x.v >= floor; }).sort(function (a, b) { return b.v - a.v; });
    if (!T.length) return null; var top = T.filter(function (x) { return x.v >= T[0].v * .78; }).slice(0, 4), sum = 0; top.forEach(function (x) { sum += x.v * x.v; }); var r = R() * sum; for (var i = 0; i < top.length; i++) { r -= top[i].v * top[i].v; if (r <= 0) return top[i].o; } return top[0].o;
  }
  function used(ob) { M.topic[ob.t] = S.n; (ob.also || []).forEach(function (t) { M.topic[t] = S.n; }); (ob.w || []).forEach(function (id) { M.who[id] = S.n; }); }
  function nameOf(id) { var p = S.people.get(id); if (!p) return ""; if (p.name === undefined) p.name = spokenName(p.nick); return p.name; }
  function person(p) { var x = S.people.get(p.id); if (!x) { x = { id: p.id, name: undefined, nick: p.nick, ok: 0, miss: 0, firsts: 0, n0: S.n, run: 0, missN: -9, missX: null, lastN: -9, best: 99, cc: "" }; S.people.set(p.id, x); } else if (p.nick && p.nick !== x.nick) { x.nick = p.nick; x.name = undefined; } return x; }
  /* the share of the last minute it has been talking; over its share it says less, under it a little more */
  function budget() { var t = now(), s = 0; M.air = M.air.filter(function (a) { return t - a[0] < 60000; }); M.air.forEach(function (a) { s += a[1]; }); return s / 60000 / MODE[mode][0]; }
  function wants(p, min) { return R() < Math.max(min || .1, p * Math.min(1.25, 1.55 - budget())); }

  /* ---- told by the game ---- */
  this.lang = function (l) { if (l === "en" || l === "es") lang = l; return lang; };
  this.mode = function (m) { if (MODE[m]) mode = m; return mode; };
  this.question = function (q) {
    /* sp: a special round (guess, flash, bal, chain); hi: the upper limit of the secret number; parts: how many numbers flash by;
       chain, chainOf: which link of how many; bonus: the question everybody earned together; goal: {k: right answers wanted, j: reached} */
    S.n = q.n; S.q = { n: q.n, t: q.t, a: q.a, p: parse(q.t), sp: q.sp || "", boss: !!q.boss, final: !!q.final, bonus: !!q.bonus, dur: q.dur, chain: q.chain || 0, chainOf: q.chainOf || 0, g: q.sp === "guess" ? { lo: 1, hi: q.hi, n: 0, up: false, by: "", said: "" } : null, parts: q.parts || 0, hits: [], firstSaid: false, wrong: {}, top: null, topN: 0, wrongN: 0, tried: new Set(), wrongSaid: 0, got: new Set(), countSaid: 0 };
    S.q.kind = S.q.sp === "guess" || S.q.sp === "flash" ? S.q.sp : S.q.p.k; S.goal = q.goal || null;
    S.v0 = q.viewers || 0; S.left = q.left; S.bossIn = q.bossIn; S.tour.q++; return S.q;
  };
  this.right = function (p, at) {
    if (!S.q) return; var x = person(p); S.q.got.add(p.id); if (S.q.g && !S.q.hits.length) S.q.g.at = ++S.q.g.n; if (!S.tour.people[p.id]) S.tour.people[p.id] = 1;
    S.q.hits.push({ id: p.id, at: at, second: S.q.tried.has(p.id), redeem: x.missN === S.q.n - 1 ? x.missX : null }); if (at < x.best) x.best = at; if (p.cc) x.cc = p.cc;
  };
  this.wrong = function (p, n) {
    if (!S.q) return; var x = person(p), q = S.q; x.miss++; x.missN = q.n; x.missX = n; q.tried.add(p.id); q.wrongN++; if (!S.tour.people[p.id]) S.tour.people[p.id] = 1;
    if (isFinite(n)) { var c = q.wrong[n] = (q.wrong[n] || 0) + 1; if (c > q.topN) { q.topN = c; q.top = +n; } }
  };
  /* a guess at the secret number (not a mistake: every guess helps). Called with the limits after it */
  this.guess = function (p, x, lo, hi) { var g = S.q && S.q.g; if (!g) return; person(p); g.n++; if (!S.tour.people[p.id]) S.tour.people[p.id] = 1; if (lo !== g.lo || hi !== g.hi) { g.up = lo !== g.lo; g.by = p.id; g.lo = lo; g.hi = hi; } };
  /* the limits moved by themselves, nobody's guess did it */
  this.limits = function (lo, hi) { var g = S.q && S.q.g; if (!g || lo === g.lo && hi === g.hi) return; g.up = lo !== g.lo && (hi === g.hi || R() < .5); g.by = ""; g.lo = lo; g.hi = hi; };
  this.teams = function (list) { S.teams = (list || []).slice(0, 6); };
  this.viewers = function (v) { S.viewers = v; };
  /* the result of a question: the ranking after it, and everything that changed with it */
  this.result = function (r) {
    var q = S.q; if (!q) return; var hits = q.hits, f = hits[0], K = S.kinds[q.kind] || (S.kinds[q.kind] = { n: 0, who: 0, ok: 0, t: 0, tn: 0 }), ev = { lead: null, climb: null, top3: null, runEnd: null, rec: false, recOwn: false, most: false, total: 0, team: null };
    q.who = r.who; q.ok = hits.length; q.over = true; K.n++; K.who += r.who; K.ok += hits.length; if (f) { K.t += f.at; K.tn++; }
    if (f) { var fp = S.people.get(f.id); fp.firsts++; S.firstRun = S.firstRun.id === f.id ? { id: f.id, k: S.firstRun.k + 1 } : { id: f.id, k: 1 }; } else S.firstRun = { id: "", k: 0 };
    var oldTot = S.total; S.total += hits.length; S.tour.ok += hits.length; [100, 250, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000].forEach(function (m) { if (oldTot < m && S.total >= m) ev.total = m; });
    if (hits.length > S.most) { ev.most = S.most >= 6 && S.n > 4; S.most = hits.length; }
    hits.forEach(function (h) { var x = S.people.get(h.id); x.ok++; x.lastN = q.n; });
    /* the ranking: places gained, the podium, the lead */
    var B = r.board || [], pos = {}, old = S.pos, L = B[0]; B.slice(0, 60).forEach(function (p, i) { pos[p.id] = i + 1; person(p); });
    if (S.tour.q > 1) B.slice(0, 12).forEach(function (p, i) { var o = old[p.id]; if (!q.got.has(p.id)) return; var g = (o || Math.min(60, B.length + 1)) - (i + 1); if (i < 3 && (!o || o > 3) && B.length >= 5) ev.top3 = ev.top3 || { id: p.id, r: i + 1 }; if (o && g >= 3 && (!ev.climb || g > ev.climb.k)) ev.climb = { id: p.id, k: g, q: o, r: i + 1 }; });
    if (L && L.pts > 0 && !(B[1] && B[1].pts === L.pts)) { if (S.leadId && S.leadId !== L.id) { var key = [S.leadId, L.id].sort().join("|"); S.swaps[key] = (S.swaps[key] || 0) + 1; ev.lead = { id: L.id, old: S.leadId, back: S.lastLead.indexOf(L.id) >= 0, k: S.swaps[key], p: L.pts }; } if (S.leadId !== L.id) { S.lastLead.push(L.id); S.leadN = q.n; } S.leadId = L.id; }
    S.gap0 = S.gap; S.gap = L && B[1] ? L.pts - B[1].pts : null; S.board = B.slice(0, 12).map(function (p) { return { id: p.id, pts: p.pts, run: p.run || 0, ok: p.ok }; }); S.near = B.filter(function (p) { return L && L.pts - p.pts < 30; }).length; S.pos = pos; S.players = B.length;
    /* runs of right answers: who still has one, whose ended now */
    var runs = {}; B.slice(0, 60).forEach(function (p) { if (p.run >= 3 && q.got.has(p.id)) runs[p.id] = p.run; }); if (q.sp === "guess") { for (var ig in S.runs) if (!runs[ig]) runs[ig] = S.runs[ig]; } else for (var id in S.runs) if (!runs[id] && !q.got.has(id) && S.runs[id] >= 4 && (!ev.runEnd || S.runs[id] > ev.runEnd.k)) ev.runEnd = { id: id, k: S.runs[id] }; S.runs = runs;   /* a secret number is luck: no run ends with it */
    /* the fastest first answer of the live (from the 5th question on it is worth a word) */
    if (f && f.at >= 1 && q.sp !== "guess") { if (!S.rec || f.at < S.rec.s - .049) { ev.rec = S.n > 4; ev.recOwn = !!S.rec && S.rec.id === f.id; S.rec = { s: f.at, id: f.id, n: q.n }; } if (!S.tour.rec || f.at < S.tour.rec.s) S.tour.rec = { s: f.at, id: f.id }; }
    var T = S.teams; if (T.length > 1 && T[0].pts > T[1].pts) { if (S.teamLead && S.teamLead !== T[0].cc) ev.team = { a: T[0], b: T[1] }; S.teamLead = T[0].cc; } S.teamGap0 = S.teamGap; S.teamGap = T.length > 1 ? T[0].pts - T[1].pts : null;
    S.hist.push({ n: q.n, a: q.a, t: q.t, k: q.kind, sp: q.sp, who: r.who, ok: hits.length, top: q.top, topN: q.topN, m: q.top === null ? "" : mistake(q.p, q.top, q.a) }); if (S.hist.length > 60) S.hist.shift();
    if (q.a > S.big) { ev.big = S.n > 8 && S.big > 0; S.big = q.a; } S.ev = ev; S.res = r; return ev;
  };
  this.tournament = function (t) { S.tour = { n: t, q: 0, people: {}, ok: 0, rec: null, leadBefore: "" }; S.board = []; S.pos = {}; S.leadId = ""; S.lastLead = []; S.swaps = {}; S.runs = {}; S.gap = S.gap0 = null; S.teamLead = ""; S.teamGap = S.teamGap0 = null; };

  /* ---- what could be said, moment by moment ---- */
  var OB = {};
  function readKey(q) {
    var k = q.k, sp = S.q ? S.q.sp : ""; if (sp === "guess" || sp === "flash") return ""; if (sp === "chain" && k !== "miss") return k === "two" || k === "order" ? "rd_chain2" : "rd_chain"; if (k === "add" && q.A === q.B) return "rd_dbl"; if (k === "div" && q.B === 2) return "rd_hlv";
    if (k === "miss") return "rd_miss_" + { "+": "p", "−": "m", "×": "t", "÷": "d" }[q.o] + q.w; return LX[lang]["rd_" + k] ? "rd_" + k : "";
  }
  OB.ask = function () {
    var q = S.q, p = q.p, L = [], B = S.board, a = B[0], b = B[1], last = S.hist[S.hist.length - 1], rk = readKey(p), P = q.final ? 30 : q.boss ? 20 : 10;
    if (q.final) {
      L.push({ t: "final", i: 96, tau: .1, k: "a_final", s: { P: P } }); if (S.near > 1 && S.near < 40) L.push({ t: "final", i: 108, tau: .1, k: "a_finalk", s: { k: S.near, n: a && nameOf(a.id), d: S.gap || undefined, P: P } });
      return L;
    }
    if (q.boss) { L.push({ t: "boss", i: 90, tau: .1, k: "a_boss", s: { P: P } }); if (a && b && S.gap > 0 && S.gap < 20) L.push({ t: "boss", i: 100, tau: .1, k: "a_bossgap", s: { n: nameOf(a.id), m: nameOf(b.id), d: S.gap }, w: [a.id, b.id] }); return L; }
    if (q.bonus) { L.push({ t: "bonus", i: 92, tau: .1, k: "a_bonus", s: {} }); return L; }
    /* a special round: first of all what it is */
    if (q.sp === "guess") return [{ t: "sguess", i: 90, tau: .1, k: "a_guess", s: { L: q.g.lo, H: q.g.hi } }];
    if (q.sp === "flash") return [{ t: "sflash", i: 90, tau: .1, k: "a_flash", s: { k: q.parts === q.a ? undefined : q.parts } }];
    if (q.sp === "bal") return [{ t: "sbal", i: 72, tau: .1, k: "a_bal", s: {} }, { t: "read", i: 74, tau: .1, k: "rd_bal", s: p }];
    if (q.sp === "chain" && q.chain === 1) return [{ t: "schain", i: 92, tau: .1, k: "a_chain", s: { k: q.chainOf === q.a ? undefined : q.chainOf } }];
    if (q.sp === "chain" && q.chain === q.chainOf) L.push({ t: "schain", i: 62, tau: .1, k: "a_chainend", s: {} });
    if (rk) L.push({ t: "read", i: 54, tau: .8, k: rk, s: p });
    var go = S.goal; if (go && go.k > go.j && go.j >= go.k * .4) { var gd = go.k - go.j; L.push({ t: "goal", i: 50 + Math.max(0, 30 - gd), tau: gd <= 30 ? 2.5 : 5, k: gd <= 30 ? "a_goalnear" : "a_goal", s: { d: gd === q.a ? undefined : gd, k: go.k === q.a ? undefined : go.k, j: go.j === q.a ? undefined : go.j } }); }
    L.push({ t: "small", i: 27, tau: 4, k: "a_small", s: {} });
    L.push({ t: "how", i: 50, tau: 9, k: "a_how", s: {} }); if (S.teams.length) L.push({ t: "how", i: 44, tau: 12, k: "a_howflag", s: {} });
    if (S.n > 2) L.push({ t: "ai", i: 47, tau: 26, k: "a_ai", s: {} });
    var K = S.kinds[q.kind], X = LX[lang].K[q.kind];
    if (X) { var ks = { K: X[0], K2: X[1], K1: X[2] }; if (K && K.n >= 3 && K.who >= 15) { var sh = K.ok / K.who; if (sh >= .93) L.push({ t: "kind", i: 42, tau: 8, k: "a_good", s: ks }); if (sh < .8) L.push({ t: "kind", i: 52, tau: 8, k: "a_bad", s: ks }); } else if (!K && S.n > 5) L.push({ t: "kind", i: 40, tau: 8, k: "a_kind1", s: ks }); }
    var tr = S.hist.filter(function (h) { return h.k === q.kind && h.topN >= 4 && h.topN >= h.who * .15 && (h.m === "right" || h.m === "order" || h.m === "carry"); }).pop();
    if (tr && S.n - tr.n > 2 && tr.top !== q.a && tr.topN !== q.a) L.push({ t: "trap", i: 58, tau: 9, k: "a_trap", s: { k: tr.topN, x: tr.top } });
    /* the people: runs, first places in a row, the top two, the third place */
    if (S.firstRun.k >= 2) L.push({ t: "frun", i: 60 + 6 * Math.min(4, S.firstRun.k), tau: 3, k: "a_first", s: { n: nameOf(S.firstRun.id), k: S.firstRun.k }, w: [S.firstRun.id], story: 1 });
    var rn = B.filter(function (x) { return x.run >= 4 && S.runs[x.id]; }).sort(function (x, y) { return y.run - x.run; })[0]; if (rn) L.push({ t: "run", i: 48 + Math.min(20, 2 * rn.run), tau: 4, k: "a_run", s: { n: nameOf(rn.id), k: rn.run, k1: rn.run + 1 }, w: [rn.id] });
    if (a && b && S.tour.q > 3) {
      if (S.gap === 0) L.push({ t: "duel", i: 66, tau: 4, k: "a_tie", s: { n: nameOf(a.id), m: nameOf(b.id), p: a.pts }, w: [a.id, b.id] });
      else if (S.gap <= 10) L.push({ t: "duel", i: 64 - S.gap, tau: 4, k: "a_duel", s: { n: nameOf(a.id), m: nameOf(b.id), d: S.gap, p: a.pts, r: b.pts }, w: [a.id, b.id] });
      if (B[3] && B[2].pts - B[3].pts <= 8 && B[2].pts > B[3].pts) L.push({ t: "third", i: 46, tau: 7, k: "a_third", s: { n: nameOf(B[2].id), m: nameOf(B[3].id), d: B[2].pts - B[3].pts }, w: [B[2].id, B[3].id] });
    }
    var T = S.teams; if (T.length > 1 && T[0].pts > 0) { var g = T[0].pts - T[1].pts; L.push(g ? { t: "team", i: 56 - Math.min(14, g / 6), tau: 5, k: "a_team", s: { n: T[0].name, m: T[1].name, d: g } } : { t: "team", i: 58, tau: 5, k: "a_teamtie", s: { n: T[0].name, m: T[1].name, p: T[0].pts } }); }
    var mn = Math.round((S.left || 0) / 60000); if (a && mn >= 2 && mn <= 8 && S.tour.q > 3) L.push({ t: "clock", i: 44 + (mn <= 3 ? 10 : 0), tau: 6, k: "a_clock", s: { k: mn, n: nameOf(a.id), p: a.pts }, w: [a.id] });
    if (S.bossIn === 1 || S.bossIn === 2) L.push({ t: "bsoon", i: 44, tau: 5, k: S.bossIn === 2 ? "a_bosssoon" : "a_bossnext", s: {} });
    if (S.rec && S.n > 5) L.push({ t: "rec", i: 46, tau: 9, k: "a_rec", s: { s: secs(S.rec.s, lang, true, R), n: nameOf(S.rec.id) }, w: [S.rec.id] });
    if (last && last.sp !== "guess" && last.who >= 6 && last.ok < last.who * .35) L.push({ t: "missed", i: 52, tau: 6, k: "a_missed", s: {} });
    var v = S.viewers || 0, step = v >= 1000 ? 500 : v >= 300 ? 100 : 50; if (v >= 50 && Math.floor(v / step) > Math.floor(S.views / step)) L.push({ t: "view", i: 60, tau: 10, k: "a_view", s: { k: v }, done: function () { S.views = v; } });
    if (S.n % 50 === 0) L.push({ t: "round", i: 62, tau: 10, k: "a_round", s: { k: S.n } });
    return L;
  };
  OB.first = function (c) {
    var q = S.q, h = q.hits[0], L = []; if (!h) return L; var x = S.people.get(h.id), n = nameOf(h.id), s = { n: n, s: secs(h.at, lang, false, R), e: secs(h.at, lang, true, R), t: c.left }, w = [h.id], lead = S.board[0] && S.board[0].id === h.id, fr = S.firstRun.id === h.id ? S.firstRun.k + 1 : 1;
    if (!n) return [{ t: "fplain", i: 50, tau: .2, k: "f_noname", s: s }];
    L.push({ t: "fplain", i: 46, tau: .2, k: "f_plain", s: s, w: w, story: 1 });
    /* a secret number is found by luck: how many guesses it took, not how fast */
    if (q.g && q.g.n >= 3 && q.g.n !== q.a) L.push({ t: "fguess", i: 84, tau: .2, k: "f_guess", s: { n: n, k: q.g.n }, w: w, story: 1, e: 1 });
    if (q.g) { } else if (S.n > 4 && S.rec && h.at < S.rec.s - .049 && h.at >= 1) { s.s = s.e; L.push({ t: "frec", i: 98, tau: .1, k: S.rec.id === h.id ? "f_recown" : "f_rec", s: s, w: w, story: 1, e: 2 }); }
    else if (h.at >= 1 && h.at < 4) L.push({ t: "ffast", i: 66, tau: 3, k: "f_fast", s: s, w: w, e: 2 });
    if (fr === 2) L.push({ t: "fagain", i: 76, tau: 1, k: "f_again", s: s, w: w, story: 1, e: 1 }); if (fr > 2) L.push({ t: "fagain", i: 90, tau: .6, k: "f_again3", s: { n: n, k: fr }, w: w, story: 1, e: 2 });
    if (h.redeem !== null && h.redeem !== undefined) L.push({ t: "fredeem", i: 74, tau: 4, k: "f_redeem", s: { n: n, x: +h.redeem }, w: w, story: 1 });
    if (h.second) L.push({ t: "fsecond", i: 72, tau: 4, k: "f_second", s: s, w: w, story: 1 });
    if (c.isNew && x.ok === 0) L.push({ t: "fnew", i: 68, tau: 3, k: "f_new", s: s, w: w }); if (c.back && x.ok === 0) L.push({ t: "fback", i: 72, tau: 3, k: "f_back", s: s, w: w });
    if (lead && fr === 1) L.push({ t: "flead", i: 60, tau: 4, k: "f_lead", s: s, w: w });
    var me = S.board.filter(function (b) { return b.id === h.id; })[0]; if (me && !lead && S.board[0] && me.pts + 10 * c.mult > S.board[0].pts) L.push({ t: "ftake", i: 78, tau: 2.5, k: "f_take", s: { n: n, m: nameOf(S.board[0].id) || undefined }, w: w, story: 1, e: 1 });
    if (h.at > 11 && !q.g) L.push({ t: "fslow", i: 62, tau: 3, k: "f_slow", s: s, w: w });
    if (c.team && S.teams.length > 1) L.push({ t: "fteam", i: 58, tau: 3.5, k: "f_team", s: { n: n, c: c.team }, w: w });
    if (q.wrongN >= 3) L.push({ t: "fafter", i: 62, tau: 3, k: "f_after", s: { n: n, k: q.wrongN }, w: w });
    return L;
  };
  OB.count = function (c) { var q = S.q, k = q.hits.length; if (k === q.a || q.wrongN === q.a || c.left === q.a) return []; var s = { k: k, t: c.left, w: q.wrongN || undefined, s: secs(c.at, lang, false, R) }; var L = [{ t: "count", i: 40 + Math.min(20, k / 3), tau: 1.6, k: "c_num", s: s }]; if (k >= 8 && c.at < 9) L.push({ t: "count", i: 60, tau: 2, k: "c_fast", s: s }); return L; };
  /* many people send the same wrong number while the question is open: they may answer again, so a word now helps */
  OB.wrong = function (c) { var q = S.q, x = q.top, L = []; if (x !== null && q.topN >= c.min && q.topN >= q.wrongN * .4) { var m = mistake(q.p, x, q.a), k = { right: "w_right", order: "w_order", ten: "w_ten", carry: "w_ten", one: "w_one", left: "w_left" }[m] || "w_plain"; if (q.p.k === "order" && q.p.p === "÷" && k === "w_order") k = "w_plain"; L.push({ t: "wrong", i: 80, tau: 2.2, k: k, s: { x: x, C: q.p.C === q.a ? undefined : q.p.C } }); } else if (!q.hits.length && q.wrongN >= 6) L.push({ t: "wrong", i: 56, tau: 3, k: "w_none", s: { k: q.wrongN } }); return L; };
  OB.half = function (c) { var q = S.q, s = { k: q.hits.length && q.hits.length !== q.a ? q.hits.length : undefined, t: c.left === q.a ? undefined : c.left, P: q.final ? 30 : q.boss || q.bonus ? 20 : 10 }; return [{ t: "half", i: q.hits.length ? 34 : 52, tau: 2.5, k: q.hits.length ? "h_some" : "h_none", s: s }]; };
  OB.ten = function () {
    var q = S.q, L = [], a = S.board[0]; if (!q.hits.length) L.push({ t: "ten", i: 58, tau: 1, k: "t_tennone", s: {} }); else L.push({ t: "ten", i: 38, tau: 1.6, k: "t_ten", s: { k: q.hits.length === q.a ? undefined : q.hits.length } });
    if (a && !q.got.has(a.id) && S.tour.q > 4 && q.hits.length) L.push({ t: "tlead", i: 72, tau: 4, k: "t_lead", s: { n: nameOf(a.id) }, w: [a.id] });
    var T = S.teams; if (T.length > 1 && T[0].pts > T[1].pts && T[0].pts - T[1].pts <= 20) L.push({ t: "tteam", i: 46, tau: 7, k: "t_team", s: { n: T[1].name, m: T[0].name } }); return L;
  };
  OB.five = function () { return [{ t: "five", i: 40, tau: 1.2, k: "t_five", s: {} }]; };
  /* the secret number: where it can still be. Never the number itself: neither as a limit nor as «k numbers left» */
  OB.narrow = function () {
    var q = S.q, g = q && q.g, L = []; if (!g || q.hits.length) return L; var k = g.hi - g.lo - 1, n = nameOf(g.by), key = g.lo + "-" + g.hi; if (key === g.said || k < 2) return L;
    var d = function () { g.said = key; };
    L.push({ t: "zside", i: 52, tau: .25, k: g.up ? "z_up" : "z_dn", s: { x: g.up ? g.lo : g.hi }, done: d }); L.push({ t: "zmid", i: 50, tau: .5, k: "z_mid", s: { L: g.lo, H: g.hi }, done: d });
    if (n) L.push({ t: "zwho", i: 54, tau: .8, k: g.up ? "z_whoup" : "z_whodn", s: { n: n, L: g.lo, H: g.hi }, w: [g.by], done: d });
    if (k <= 9 && k !== q.a) L.push({ t: "zfew", i: 74, tau: .4, k: "z_few", s: { k: k }, e: 1, done: d }); return L;
  };
  /* build 297: the limits moved by themselves until only the number is left between them: everybody can write it now */
  OB.bare = function () { return S.q && S.q.g ? [{ t: "zbare", i: 90, tau: .1, k: "z_bare", s: {}, e: 1 }] : []; };
  /* the goal everybody shares: set, or reached. Its number is left out when it is also the answer of the open question */
  OB.goal = function (c) { return [{ t: c.set ? "goalset" : "goalok", i: 95, tau: .1, k: c.set ? "o_goalset" : "o_goal", s: { k: S.q && !S.q.over && c.k === S.q.a ? undefined : c.k }, e: c.set ? 0 : 1 }]; };
  OB.quiet = function () { return [{ t: "quiet", i: 60, tau: 3, k: "q_quiet", s: {} }]; };
  OB.rush = function () { return [{ t: "rush", i: 42, tau: 4, k: "j_rush", s: {} }]; };
  OB.welcome = function () { return [{ t: "how", i: 52, tau: 5, k: "a_how", s: {} }]; };
  OB.gift = function (c) { var n = spokenName(c.nick); return [{ t: "gift", i: 90, tau: .1, k: n ? "g_thank" : "g_thank0", s: { n: n } }]; };
  OB.follow = function (c) { var n = spokenName(c.nick); return [{ t: "follow", i: 56, tau: 1, k: n ? "g_follow" : "g_follow0", s: { n: n } }]; };
  OB.join = function (c) { var n = spokenName(c.nick); return [c.first ? { t: "join", i: 62, tau: 1, k: "j_newteam", s: { c: c.team } } : { t: "join", i: n ? 48 : 0, tau: 2, k: "j_team", s: { n: n, c: c.team } }]; };
  /* a reply to a comment in words: each person once in a while, and not about everything at once */
  OB.chat = function (c) { var n = spokenName(c.nick), k = "h_" + c.kind; if (!LX[lang][k]) return []; return [{ t: "chat-" + c.kind, i: { ai: 92, how: 90, hi: 70, hard: 66, easy: 62, thx: 54, wow: 56, bye: 54 }[c.kind] - (n ? 0 : 22), tau: { ai: 3, how: 2 }[c.kind] || 3.5, k: n ? k : k + "0", s: { n: n } }]; };
  OB.vote = function () { return [{ t: "vote", i: 90, tau: .1, k: "v_vote", s: {} }]; };
  OB.voted = function (c) { var T = LX[lang].V[c.kind]; return T ? [{ t: "vote", i: 90, tau: .1, k: "v_done", s: { T: T } }] : []; };
  OB.call = function () { return [{ t: "call", i: 90, tau: .1, k: "o_call", s: {} }]; };
  OB.close = function () { var B = S.board, a = B[0], b = B[1], L = [{ t: "last", i: 60, tau: .1, k: "a_last1", s: {} }]; if (a && b) L.push(S.gap ? { t: "last", i: 90, tau: .1, k: "a_last", s: { n: nameOf(a.id), m: nameOf(b.id), d: S.gap, p: a.pts, r: b.pts }, w: [a.id, b.id], story: 1 } : { t: "last", i: 92, tau: .1, k: "a_tie", s: { n: nameOf(a.id), m: nameOf(b.id), p: a.pts }, w: [a.id, b.id], story: 1 }); return L; };
  OB.tour = function (c) { var L = [{ t: "tour", i: 80, tau: .1, k: "o_start", s: { k: c.n } }]; if (c.champ) { var n = spokenName(c.champ); if (n) L.push({ t: "tour", i: 92, tau: .1, k: "o_champ", s: { k: c.n, n: n } }); } return L; };
  OB.champ = function (c) {
    if (!c.id) return [{ t: "champ", i: 90, tau: .1, k: "e_none", s: {} }]; var n = spokenName(c.nick), L = [{ t: "champ", i: 84, tau: .1, k: n ? "e_champ" : "e_champ0", s: { n: n, p: c.pts } }]; if (!n) return L;
    if (c.gap > 0 && c.gap <= 10) L.push({ t: "champ", i: 96, tau: .1, k: "e_close", s: { n: n, d: c.gap } }); if (c.titles > 1) L.push({ t: "champ", i: 98, tau: .1, k: "e_again", s: { n: n, k: c.titles } });
    if (S.ev && S.ev.lead && S.ev.lead.id === c.id && S.tour.q > 3) L.push({ t: "champ", i: 104, tau: .1, k: "e_late", s: { n: n } }); return L;
  };
  OB.sum = function (c) { var t = S.tour, s = { k: Object.keys(t.people).length, j: t.q, r: t.ok || undefined }; if (t.rec && nameOf(t.rec.id)) { s.s = secs(t.rec.s, lang, true, R); s.m = nameOf(t.rec.id); } if (S.teams.length > 1 && S.teams[0].pts > S.teams[1].pts) s.c = S.teams[0].name; if (s.k < 3) s.k = undefined; if (!c.ten) s.r = undefined; return [{ t: "sum", i: 74, tau: .1, k: "e_sum", s: s }, { t: "sum", i: 60, tau: .4, k: "e_next", s: {} }]; };
  /* the end of a question. Two parts: the answer (or a word on the number), then the most interesting thing that happened */
  OB.result = function () {
    var q = S.q, p = q.p, ev = S.ev, r = S.res, hits = q.hits, k = hits.length, w = r.who, L = [], B = S.board, a = B[0], b = B[1], N = function (id) { return nameOf(id); };
    var sh = w ? k / w : 0, last = S.hist[S.hist.length - 2], m = q.top === null ? "" : mistake(p, q.top, q.a);
    /* no connection to the live: nobody's answer is known, so only the quick way or the steps */
    if (r.solo) { var qt = tip(p, q.a), qz = {}, qs = stepsText(p); if (qt) { for (var y0 in qt) if (typeof qt[y0] === "number") qz[y0] = qt[y0]; qz.a = q.a; L.push({ t: "tip", i: 60, tau: 1.5, k: "p_" + qt.k, s: qz }); } else if (qs) L.push({ t: "mist", i: 60, tau: 1.5, k: "p_steps", s: { S: qs } }); return L; }
    if (q.g) { if (!k) L.push({ t: "share", i: 74, tau: .2, k: "r_gnone", s: {} }); else if (q.g.at > 2) L.push({ t: "share", i: 64, tau: .5, k: "r_guess", s: { k: q.g.at } }); }
    else if (!k) L.push({ t: "share", i: 74, tau: .2, k: q.boss ? "s_bosslost" : "r_none", s: {} });
    else if (k === 1 && w >= 4) L.push({ t: "share", i: 82, tau: .5, k: "r_one", s: { n: N(hits[0].id) }, w: [hits[0].id], story: 1 });
    else if (w >= 8 && sh === 1) L.push({ t: "share", i: 72, tau: 3, k: "r_all", s: { k: k } });
    else if (w >= 8 && sh >= .9) L.push({ t: "share", i: 44, tau: 2.2, k: "r_many", s: { k: k, w: w } });
    else if (w >= 6 && sh <= .45) L.push({ t: "share", i: 66, tau: 2, k: "r_few", s: { k: k, w: w } });
    else if (w >= 5) L.push({ t: "share", i: 38, tau: 2.2, k: "r_mid", s: { k: k, w: w, b: w - k || undefined } });
    /* the mistake many made, and a quicker way */
    if (q.top !== null && q.topN >= 3 && q.topN >= w * .1) { var S0 = stepsText(p); L.push({ t: "mist", i: 58 + Math.min(26, 90 * q.topN / Math.max(1, w)), tau: 2, k: m && LX[lang]["m_" + m] ? "m_" + m : "m_plain", s: { x: q.top, k: q.topN, a: q.a, A: p.A, C: p.C, S: S0 || undefined }, ans: m === "right" }); }
    var tp = tip(p, q.a); if (tp && w >= 5 && (sh < .93 || R() < .25)) { var ts = {}; for (var z in tp) if (typeof tp[z] === "number") ts[z] = tp[z]; ts.a = q.a; L.push({ t: "tip", i: 50 + 30 * (1 - sh), tau: 3.2, k: "p_" + tp.k, s: ts }); }
    if (!tp && sh < .8 && w >= 5) { var st = stepsText(p); if (st) L.push({ t: "mist", i: 60, tau: 2.5, k: "p_steps", s: { S: st } }); }
    /* the ranking */
    if (ev.lead) L.push(ev.lead.k >= 3 ? { t: "lead", i: 97, tau: .5, k: "s_leadswap", s: { n: N(ev.lead.id), m: N(ev.lead.old), k: ev.lead.k }, w: [ev.lead.id, ev.lead.old], story: 1, e: 1 } : { t: "lead", i: 94, tau: .5, k: ev.lead.back ? "s_leadback" : "s_lead", s: { n: N(ev.lead.id), m: N(ev.lead.old) || undefined, p: ev.lead.p }, w: [ev.lead.id], story: 1, e: 1 });
    if (ev.top3 && !(ev.lead && ev.lead.id === ev.top3.id)) L.push({ t: "top3", i: 70, tau: 3, k: "s_top3", s: { n: N(ev.top3.id) }, w: [ev.top3.id] });
    if (ev.climb && !(ev.lead && ev.lead.id === ev.climb.id)) L.push({ t: "climb", i: 62 + Math.min(20, 2 * ev.climb.k), tau: 3, k: "s_climb", s: { n: N(ev.climb.id), k: ev.climb.k, q: ev.climb.q, r: ev.climb.r }, w: [ev.climb.id] });
    if (ev.runEnd) L.push({ t: "runend", i: 60 + Math.min(24, 3 * ev.runEnd.k), tau: 3, k: "s_runend", s: { n: N(ev.runEnd.id), k: ev.runEnd.k }, w: [ev.runEnd.id] });
    var run = B.filter(function (x) { return S.runs[x.id] && (x.run === 3 || x.run === 5 || x.run === 7 || x.run % 5 === 0); }).sort(function (x, y) { return y.run - x.run; })[0]; if (run) L.push({ t: "run", i: 56 + Math.min(28, 3 * run.run), tau: 2, k: "s_run", s: { n: N(run.id), k: run.run }, w: [run.id] });
    if (a && b && S.gap !== null) { if (S.gap >= 30 && S.tour.q > 5) L.push({ t: "gap", i: 48, tau: 6, k: "s_gap", s: { n: N(a.id), d: S.gap }, w: [a.id] }); if (S.gap0 !== null && S.gap0 !== undefined && S.gap > 0 && S.gap <= 8 && S.gap0 - S.gap >= 5 && !ev.lead) L.push({ t: "gap", i: 68, tau: 3, k: "s_gapsmall", s: { n: N(a.id), m: N(b.id), d: S.gap }, w: [a.id, b.id] }); }
    /* the people: new ones, people back, levels */
    (r.people || []).forEach(function (x) {
      var y = { name: nameOf(x.id) }; if (!y.name) return;
      if (x.rank) L.push({ t: "level", i: 76, tau: 2.5, k: "s_rank", s: { n: y.name, k: x.level, T: LX[lang].T[x.level] }, w: [x.id] }); else if (x.level) L.push({ t: "level", i: 42 + x.level, tau: 4, k: "s_level", s: { n: y.name, k: x.level }, w: [x.id] });
      if (x.lives >= 3) L.push({ t: "back", i: 64 + Math.min(16, x.lives), tau: 3, k: "s_lives", s: { n: y.name, k: x.lives }, w: [x.id] }); else if (x.back) L.push({ t: "back", i: 54, tau: 3.5, k: "s_back", s: { n: y.name }, w: [x.id] });
      else if (x.isNew && hits[0].id !== x.id) L.push({ t: "new", i: 46, tau: 3, k: "s_new", s: { n: y.name }, w: [x.id] });
    });
    if (k >= 2 && hits[1].at - hits[0].at < .6 && N(hits[0].id) && N(hits[1].id)) L.push({ t: "photo", i: 60, tau: 5, k: "s_photo", s: { n: N(hits[0].id), m: N(hits[1].id), s: lang === "es" ? "menos de un segundo" : "less than a second" }, w: [hits[0].id, hits[1].id] });
    if (k >= 10 && !q.g) { var md = hits[k >> 1].at; L.push({ t: "speed", i: md < 7 ? 52 : 34, tau: 5, k: "s_speed", s: { s: secs(Math.ceil(md), lang, true, R) } }); }
    if (ev.most && k >= 8) L.push({ t: "most", i: 74, tau: 2, k: "s_most", s: { k: k } }); if (ev.total) L.push({ t: "total", i: 88, tau: .1, k: "s_total", s: { k: ev.total } });
    /* the countries */
    if (ev.team) L.push({ t: "team", i: 90, tau: .6, k: "s_team", s: { n: ev.team.a.name, m: ev.team.b.name }, e: 1 }); else if (S.teams.length > 1 && S.teamGap0 !== null && S.teamGap > 0 && S.teamGap < S.teamGap0 && S.teamGap <= Math.max(6, S.teams[0].pts * .15)) L.push({ t: "team", i: 64, tau: 4, k: "s_teamgap", s: { n: S.teams[0].name, m: S.teams[1].name, d: S.teamGap } });
    if (r.firstTeams && r.firstTeams.length >= 3) { var c = {}, bst = null; r.firstTeams.forEach(function (x) { if (x) { c[x] = (c[x] || 0) + 1; if (!bst || c[x] > c[bst]) bst = x; } }); if (bst && c[bst] >= 3) L.push({ t: "teamk", i: 62, tau: 6, k: "s_teamk", s: { n: bst, k: c[bst], j: r.firstTeams.length } }); }
    if (q.boss && k) L.push({ t: "boss", i: 66, tau: .1, k: "s_boss", s: { k: k } });
    return L;
  };
  /* the answer itself: the plain number, or something about it */
  function answerObs() {
    var q = S.q, x = q.a, L = [{ t: "ans", i: 50, tau: .15, k: "r_ans", s: { a: x } }], F = FACT[lang][x], last = S.hist[S.hist.length - 2], r = Math.round(Math.sqrt(x));
    if (F) { var fk = "fact" + x; L.push({ t: fk, also: ["fact"], i: M.topic.fact !== undefined && S.n - M.topic.fact < 2 ? 30 : 66, tau: 60, k: "n_fact", s: { a: x, F: pick(F) } }); }
    if (x > 10 && isPrime(x)) L.push({ t: "prime", i: 52, tau: 9, k: "n_prime", s: { a: x } }); if (x > 8 && r * r === x && !(q.p.k === "mul" && q.p.A === q.p.B) && q.p.k !== "sq") L.push({ t: "square", i: 52, tau: 9, k: "n_sq", s: { a: x, x: r } });
    if (x >= 16 && (x & x - 1) === 0) L.push({ t: "pow", i: 52, tau: 12, k: "n_pow", s: { a: x } }); if (x > 21 && x < 100 && x % 11 === 0) L.push({ t: "same", i: 50, tau: 12, k: "n_same", s: { a: x } }); if (x >= 20 && x % 10 === 0) L.push({ t: "nround", i: 48, tau: 12, k: "n_round", s: { a: x } });
    if (S.ev.big) L.push({ t: "nbig", i: 60, tau: 8, k: "n_big", s: { a: x } }); if (last) { if (x === last.a + 1) L.push({ t: "nnext", i: 62, tau: 8, k: "n_next", s: { a: x, x: last.a } }); if (x === 2 * last.a && last.a > 2) L.push({ t: "ndbl", i: 62, tau: 8, k: "n_dblA", s: { a: x } }); if (2 * x === last.a && x > 2) L.push({ t: "ndbl", i: 62, tau: 8, k: "n_dblB", s: { a: x } }); }
    return L;
  }
  Object.keys(LX).forEach(function (l) { LX[l].n_dblA = [LX[l].n_dbl[0]]; LX[l].n_dblB = [LX[l].n_dbl[1]]; });

  /* how much it wants to speak at each moment (the important ones always) and how interesting it must be */
  var WANT = { ask: .86, first: 1, count: .5, wrong: .9, half: .4, ten: .55, five: .4, quiet: .8, narrow: .85, bare: 1, goal: 1, rush: .6, welcome: .5, gift: 1, follow: .8, join: .8, chat: .95, vote: 1, voted: 1, call: 1, close: 1, tour: 1, champ: 1, sum: 1, result: 1 };
  var KEEP = { result: .93, first: .72, ask: .3, wrong: .5, chat: .6, close: .8, sum: .7 };
  var MUST = { bare: 1, gift: 1, vote: 1, voted: 1, call: 1, tour: 1, champ: 1, goal: 1 };
  function est(t) { return 350 + t.length * 62; }
  /* → {t: the line, k: its subject, e: 0 calm · 1 lively · 2 excited, ms: about how long, a: the answer part} or null for silence */
  this.say = function (moment, c) {
    c = c || {}; if (!OB[moment]) return null; var sq = S.q, must = MUST[moment] || moment === "ask" && sq && (sq.final || sq.boss || sq.bonus || sq.sp === "guess" || sq.sp === "flash" || sq.sp === "chain" && sq.chain === 1), floor = must ? 0 : MODE[mode][1];
    if (!must && !wants(WANT[moment], KEEP[moment])) return null;
    var ob = choose(OB[moment](c), floor), want = M.lastLen > 60 ? 24 : 0, line = "", e = 0, parts = [];
    if (moment === "result") {
      /* the answer first (said with the card, prepared before the time was up when the game asked for it), then the story */
      var A = c.answer ? null : choose(answerObs(), 0), at = c.answer || (A ? words(A.k, A.s) : ""); if (A) { used(A); M.pat[words.k] = M.n; }
      if (ob && R() < .1 && !c.answer && ob.i > 70) at = "";                                   /* now and then the news alone */
      if (at) parts.push(at); if (ob) { var t2 = words(ob.k, ob.s, at.length > 34 ? 26 : 0); if (t2) { used(ob); M.pat[words.k] = M.n; e = ob.e || (ob.i > 90 ? 1 : 0); parts.push(t2); } }
      line = parts.join(" "); if (!line) return null; var allS = {}; for (var z in (ob && ob.s) || {}) allS[z] = ob.s[z]; note(line, allS); return out(line, ob ? ob.t : "ans", e, at);
    }
    if (!ob) return null; line = words(ob.k, ob.s, want); if (!line) return null; used(ob); M.pat[words.k] = M.n; if (ob.done) ob.done();
    /* a second short sentence now and then: a tail for the first answer, the sum itself after a word on something else */
    if (moment === "first" && ob.i < 70 && R() < .34) { var tl = words("f_tail", { t: c.left > 6 ? c.left : undefined }); if (tl) line += " " + tl; }
    if (moment === "ask" && ob.t !== "read" && line.length < 46 && R() < .42) { var rk = readKey(S.q.p); if (rk) { var rl = words(rk, S.q.p, 22); if (rl) { line += " " + rl; M.topic.read = S.n; } } }
    note(line, ob.s); return out(line, ob.t, ob.e || 0, "");
  };
  function out(t, k, e, a) { var ms = est(t); M.lastLen = t.length; M.last = t; M.lines.push(t); if (M.lines.length > 400) M.lines.shift(); return { t: t, k: k, e: e, ms: ms, a: a }; }
  /* the answer part alone, just before the time is up, so that the voice can have it ready */
  this.answer = function () { var A = S.q && choose(answerObs0(), 0); if (!A) return ""; var t = words(A.k, A.s); used(A); M.pat[words.k] = M.n; return t; };
  function answerObs0() { var ev = S.ev; S.ev = { big: S.n > 8 && S.q.a > S.big && S.big > 0 }; S.hist.push({ a: S.q.a }); var L = answerObs(); S.hist.pop(); S.ev = ev; return L; }
  /* it was really said, for that long (the budget counts only what was heard) */
  this.spoken = function (ms) { M.air.push([now(), ms]); };
  this.memory = function () { return M.lines.slice(-400); };
  this.remember = function (L) { (L || []).forEach(function (t) { if (typeof t === "string") note(t, {}); }); M.lines = (L || []).slice(-400); };
  this.state = S; this.said = M;
}
var NUMW = { en: new RegExp("^(" + E1.concat(E10, ["hundred", "thousand", "million", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"]).join("|") + ")$"), es: new RegExp("^(" + S1.concat(S10.slice(3), S100.slice(1), ["cien", "mil", "un", "veintiún"]).join("|") + ")$") };

var API = { Commentator: Commentator, chatKind: chatKind, spokenName: spokenName, en: en, enO: enO, es: es, esN: esN, parse: parse, steps: steps, mistake: mistake, tip: tip, secs: secs, LX: LX, FACT: FACT };
root.Commentary = API; if (typeof module !== "undefined" && module.exports) module.exports = API;
})(typeof window !== "undefined" ? window : this);
