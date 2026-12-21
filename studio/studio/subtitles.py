"""Animated word-by-word captions (ASS, rendered by libass inside FFmpeg) + plain SRT/VTT exports.

Each caption chunk (1–3 words) pops in; the word being spoken is highlighted; important words
(numbers, strong wording, long content words) get an accent colour and a slight scale-up."""
import re
from .director import EMPHASIS, _norm_word


def ass_color(rgb):
    r, g, b = rgb
    return f"&H00{b:02X}{g:02X}{r:02X}"


def fmt_ass(t):
    t = max(0, t)
    h, m, s = int(t // 3600), int(t % 3600 // 60), t % 60
    return f"{h}:{m:02d}:{s:05.2f}"


def fmt_srt(t):
    t = max(0, t)
    ms = int(round(t * 1000))
    return f"{ms // 3600000:02d}:{ms % 3600000 // 60000:02d}:{ms % 60000 // 1000:02d},{ms % 1000:03d}"


def chunks(words, max_words=3, max_chars=18, gap=.3):
    out, cur = [], []
    for w in words:
        if cur and (len(cur) >= max_words or len(" ".join(x["w"] for x in cur + [w])) > max_chars
                    or w["s"] - cur[-1]["e"] > gap):
            out.append(cur); cur = []
        cur.append(w)
        if re.search(r"[.,!?;:…]$", w["w"]):
            out.append(cur); cur = []
    if cur:
        out.append(cur)
    return out


def is_key(w, long_cut):
    n = _norm_word(w["w"])
    return n in EMPHASIS or bool(re.search(r"\d", n)) or len(n) >= long_cut


def build_ass(words, style, W=1080, H=1920, keywords_overlay=None, headline=None, duration=0):
    font = style.get("font", "Poppins ExtraBold")
    size = style.get("size", 84)
    y = style.get("y", 1270)
    upper = style.get("uppercase", True)
    base, act, key = ass_color(style.get("color", (255, 255, 255))), ass_color(style.get("active", (255, 222, 40))), ass_color(style.get("key", (80, 255, 140)))
    outline = style.get("outline", 7)
    lens = sorted(len(_norm_word(w["w"])) for w in words) or [8]
    long_cut = max(8, lens[int(len(lens) * .9)])
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{font},{size},{base},{base},&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,{outline},3,5,60,60,60,1
Style: Head,{style.get('card_font', 'Anton')},102,&H00FFFFFF,&H00FFFFFF,&H00101010,&H00000000,0,0,0,0,100,100,1,0,1,6,2,8,70,70,90,1
Style: Card,{style.get('card_font', 'Anton')},{int(size * 1.25)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,1,0,3,18,0,5,60,60,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    if headline and duration > 0:
        lines, cur = [], ""
        for wd in headline.upper().replace("{", "(").replace("}", ")").split():
            if cur and len(cur) + 1 + len(wd) > 20:
                lines.append(cur); cur = wd
            else:
                cur = (cur + " " + wd).strip()
        lines.append(cur)
        ev.append(f"Dialogue: 2,{fmt_ass(0)},{fmt_ass(duration)},Head,,0,0,0,,{{\\fad(250,0)}}" + "\\N".join(lines[:4]))
    for ch in chunks(words):
        tx = [(w["w"].upper() if upper else w["w"]) for w in ch]
        keys = [is_key(w, long_cut) for w in ch]
        c_start = ch[0]["s"]
        for i, w in enumerate(ch):
            s = w["s"] if i else c_start
            e = ch[i + 1]["s"] if i + 1 < len(ch) else max(w["e"] + .12, w["s"] + .25)
            parts = []
            for j, t in enumerate(tx):
                t = t.replace("{", "(").replace("}", ")")
                if j == i:
                    col = key if keys[j] else act
                    parts.append(f"{{\\c{col}\\fscx112\\fscy112\\t(0,90,\\fscx{106 if not keys[j] else 118}\\fscy{106 if not keys[j] else 118})}}{t}{{\\r}}")
                elif keys[j]:
                    parts.append(f"{{\\c{key}}}{t}{{\\r}}")
                else:
                    parts.append(t)
            pop = "\\fscx80\\fscy80\\t(0,80,\\fscx100\\fscy100)" if i == 0 else ""
            ev.append(f"Dialogue: 0,{fmt_ass(s)},{fmt_ass(e)},Cap,,0,0,0,,{{\\an5\\pos({W // 2},{y}){pop}}}" + " ".join(parts))
    for kw in keywords_overlay or []:   # motion-graphic keyword cards (B-roll style emphasis)
        s, e, text = kw["s"], kw["e"], kw["text"].upper()
        ev.append(f"Dialogue: 1,{fmt_ass(s)},{fmt_ass(e)},Card,,0,0,0,,{{\\an5\\pos({W // 2},{int(H * .23)})\\3c&H0028DEFF&\\fscx60\\fscy60\\t(0,140,\\fscx100\\fscy100)\\fad(80,120)}}{text}")
    return head + "\n".join(ev) + "\n"


def build_srt(words, max_chars=42):
    lines, cur = [], []
    for w in words:
        if cur and (len(" ".join(x["w"] for x in cur + [w])) > max_chars or w["s"] - cur[-1]["e"] > .6):
            lines.append(cur); cur = []
        cur.append(w)
        if re.search(r"[.!?…]$", w["w"]):
            lines.append(cur); cur = []
    if cur:
        lines.append(cur)
    out = []
    for i, ln in enumerate(lines, 1):
        out.append(f"{i}\n{fmt_srt(ln[0]['s'])} --> {fmt_srt(ln[-1]['e'] + .1)}\n{' '.join(w['w'] for w in ln)}\n")
    return "\n".join(out)


def srt_to_vtt(srt):
    return "WEBVTT\n\n" + re.sub(r"(\d\d:\d\d:\d\d),(\d\d\d)", r"\1.\2", srt)


def parse_srt(text):
    """Read an SRT (e.g. a translated one) back into timed lines."""
    items = []
    for block in re.split(r"\n\s*\n", text.strip()):
        ls = block.strip().splitlines()
        if len(ls) < 3:
            continue
        m = re.match(r"(\d+):(\d+):(\d+),(\d+)\s*-->\s*(\d+):(\d+):(\d+),(\d+)", ls[1])
        if not m:
            continue
        g = list(map(int, m.groups()))
        s = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000
        e = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000
        items.append({"s": s, "e": e, "text": " ".join(ls[2:])})
    return items


def words_from_lines(lines):
    """Spread each translated line's words across its time span (for animated captions in another language)."""
    out = []
    for ln in lines:
        ws = ln["text"].split()
        if not ws:
            continue
        span = (ln["e"] - ln["s"]) / len(ws)
        for k, w in enumerate(ws):
            out.append({"w": w, "s": ln["s"] + k * span, "e": ln["s"] + (k + 1) * span - .02, "p": 1.0})
    return out
