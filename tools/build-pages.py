"""يبني data/pages.json: أي رمز في خط كل صفحة يقابل أي كلمة، وأين يبدأ كل سطر، وبصمة ملف الخط.
الاستخدام: python3 tools/build-pages.py <hafs.json> <مجلد ملفات p1..p604.woff2>   (يحتاج fonttools و numpy)

خطوط QCF V2 (مصحف المدينة 1421هـ) لا تُنشر هنا: التطبيق يحمّلها من مؤسسة القرآن وقت القراءة.
في كل خط رمز لكل كلمة ولكل علامة وقف ولكل رقم آية، مرتبة من U+FC41. وكل سطر مطبوع عرضه 15.56em،
فتُستنتج بدايات السطور من عروض الرموز، ويُرفض البناء إن خالف عدد الرموز نص المصحف أو لم تكتمل الصفحة 15 سطرًا."""
import json, sys, hashlib, collections, pathlib
import numpy as np
from fontTools.ttLib import TTFont

src, fonts = sys.argv[1], pathlib.Path(sys.argv[2])
out = pathlib.Path(__file__).resolve().parent.parent / 'data/pages.json'
q = json.load(open(src)); W = len(q['words']); ay, ps, ls = q['ayah_starts'], q['page_starts'], q['line_starts']
EM, FIRST = 15.56, 0xfc41
ends = {(ay[i + 1] if i + 1 < len(ay) else W) - 1 for i in range(len(ay))}
sura_at = {ay[s['first_ayah']]: i for i, s in enumerate(q['surahs'])}
line_of = {w: i for i, l in enumerate(ls) for w in range(l, ls[i + 1] if i + 1 < len(ls) else W)}
before, after = collections.Counter(), collections.Counter()
for w, t in q['marks']: (before if q['mark_types'][t]['side'] == 'before' else after)[w] += 1
word = lambda s, a, n: ay[q['surahs'][s - 1]['first_ayah'] + a - 1] + n - 1
# مواضع تختلف فيها طبعة الخط عن طبعة النص: علامة وقف زائدة أو ناقصة، و«لو ما» كلمتان في الخط
glyphs = {w: 1 + before[w] + after[w] for w in range(W)}
glyphs[word(15, 7, 1)] += 1
glyphs[word(19, 38, 5)] += 1

pages = {}
for p in range(1, 605):
    f = fonts / f'p{p}.woff2'; t = TTFont(f); cm = t.getBestCmap(); hm = t['hmtx']
    words = range(ps[p - 1], ps[p] if p < 604 else W)
    if p == 60:  # علامة «صلى» بعد لفظ الجلالة ليست في هذه الطبعة
        w = next(w for w in words if after[w]); glyphs[w] -= 1
    tok = []  # (الكلمة، نوعه)
    for w in words:
        tok += [(w, 'm' if j < before[w] else 'w' if j == before[w] else 'm') for j in range(glyphs[w])]
        if w in ends: tok.append((w, 'e'))
    codes = sorted(c for c in cm if c >= FIRST); n = len(tok)  # بعد كلمات الصفحة زخارف في بعض الملفات
    assert codes[:n] == list(range(FIRST, FIRST + n)) and len(codes) >= n, (p, len(codes), n)
    adv = np.array([hm[cm[c]][0] / 2500 for c in codes])
    g = adv[:n]
    own = [j for j in range(n) if j == 0 or line_of[tok[j][0]] != line_of[tok[j - 1][0]]]
    heads = [j for j in range(n) if tok[j][0] in sura_at and (j == 0 or tok[j - 1][0] != tok[j][0])]
    pages[p] = dict(tok=tok, g=g, pre=np.concatenate([[0], np.cumsum(g)]), own=own, heads=heads, sha=hashlib.sha256(f.read_bytes()).hexdigest()[:16])

def solve(p, N, loose):
    d = pages[p]; tok, pre, n = d['tok'], d['pre'], len(d['tok']); own, heads = set(d['own']), d['heads']
    last = set(heads) | ({n} if tok[-1][0] + 1 in sura_at or tok[-1][0] == W - 1 else set())
    ok = [c for c in range(1, n) if tok[c][1] != 'm' or before[tok[c][0]] and tok[c - 1][0] != tok[c][0]] + [n]
    ok = [c for c in ok if not (c < n and tok[c][1] == 'w' and before[tok[c][0]])]
    cur = {0: (0, ())}
    for _ in range(N):
        nxt = {}
        for c in ok:
            best = None
            for b, (v, path) in cur.items():
                w = pre[c] - pre[b]
                if b >= c or w > 17.2 or any(b < h < c for h in heads): continue
                e = (w - EM) ** 2
                if c in last and w < EM: e = min(e, .25)
                if c < n and c not in own: e += .02 if tok[c][1] == 'e' or loose else .06
                if best is None or v + e < best[0]: best = (v + e, path + (b,))
            if best: nxt[c] = best
        cur = nxt
    return cur.get(n, (1e3, None))

got = {p: solve(p, len(pages[p]['own']), False) for p in range(3, 605)}; moved = []
for p in range(3, 604):  # اسم السورة في آخر الصفحة السابقة
    if pages[p + 1]['heads'][:1] != [0]: continue
    a, b = solve(p, len(pages[p]['own']) - 1, True), solve(p + 1, len(pages[p + 1]['own']) + 1, True)
    if a[0] + b[0] < got[p][0] + got[p + 1][0] - .5: got[p], got[p + 1] = a, b; moved.append(p + 1)
lines, widths = [], []
for p in range(1, 605):
    d = pages[p]; st = list(got[p][1]) if p > 2 else d['own']; e = st + [len(d['tok'])]
    if p > 2:
        rows = len(st) + sum(1 + (sura_at[d['tok'][h][0]] != 8) for h in d['heads']) - (p in moved) + (p + 1 in moved)
        assert rows == 15 and got[p][0] < 3, (p, rows, got[p][0])
    lines.append(st); widths.append([round(float(d['pre'][b] - d['pre'][a]) * 100) for a, b in zip(e, e[1:])])
json.dump({'marks': {w: n for w, n in glyphs.items() if n != 1}, 'lines': lines, 'widths': widths, 'moved': moved, 'sha': [pages[p]['sha'] for p in range(1, 605)]}, open(out, 'w'), separators=(',', ':'))
print('صفحات', len(lines), 'أسماء سور في آخر الصفحة السابقة', moved, 'أعلى كلفة', sorted(((round(v[0], 2), p) for p, v in got.items()), reverse=True)[:5])
