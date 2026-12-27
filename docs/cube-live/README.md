# Cube Solver LIVE: الوثائق

آخر تحديث: 2026-12-27. هذه الوثائق خارج `app/src/main/assets` عمداً، لأن مجلد assets مشترك بين كل نسخ التطبيق (tiktok وyoutube وmath وprinter وmathyt وcube).

| الملف | المحتوى |
|---|---|
| [architecture.md](architecture.md) | بنية التطبيق على هاتف أندرويد واحد يلعب ويبث في الوقت نفسه، ومسار الهدية من تيك توك حتى ظهور الصورة على المكعب |
| [tiktok-live.md](tiktok-live.md) | بحث الربط مع TikTok LIVE، وحالة الربط الحالي، والخيارات المتاحة، ومراجعة سياسات LIVE Gaming وLIVE Monetization |
| [verification.md](verification.md) | ما تحقّق منه فعلاً وكيف، وما بقي افتراضاً حتى يُختبر على الهاتف |
| [roadmap.md](roadmap.md) | خارطة الطريق مرتبة حسب الأولوية، والفرص المكتشفة، والمخاطر |

## الأجزاء الجديدة في هذه الجولة

| الجزء | الملف | الاختبار |
|---|---|---|
| مدير الأحداث: طابور أولوية للهدايا والتكبيس والتعليقات | `app/src/main/assets/lib/live-events.js` | `tools/cube-tests/events.test.js` (20 اختباراً + اختبار طفرات) |
| محرك المكعب الرياضي: الحالة والتحقق والخلط والحل والتحقق النهائي | `app/src/main/assets/lib/cube-engine.js` | `tools/cube-tests/engine.test.js` (11 اختباراً) |
| ربط المحرك باللعبة: كل حركة تمر على المحرك قبل رسمها، وتُفحص الصورة قبل عرضها | `app/src/main/assets/cube.html` | اختبار الواقعية في المتصفح (verification.md) |
| معرّفات الأحداث وقيمة الهدية الحقيقية ونهاية سلسلة الكومبو | `app/src/main/java/com/busbattle/app/TikTokLive.java` | يُبنى في CI؛ يحتاج تجربة على بث حقيقي |
| حرارة الهاتف والبطارية والذاكرة للعبة (`BusApp.device()`) | `app/src/main/java/com/busbattle/app/MainActivity.java` | يُبنى في CI؛ «🧪 Device test» في الإعدادات يقرؤه على الهاتف |
| إعادة بناء الشاشة إذا ماتت عملية الرسم في WebView (لكل التطبيقات)، وإعادة التحميل بعد فقدان سياق WebGL | `MainActivity.java`، `cube.html` | يُبنى في CI؛ لم يُختبر على هاتف |
| قبضة اليدين لكل حجم مكعب (موضع اليد ونقطة لمس كل إصبع)، والمكعب مستوٍ على الحصيرة، والمؤقت على الحصيرة | `cube.html` (`HCN` و`SHN`) | `tools/cube-tests/grip-check.browser.js` و`realism.browser.js` |
| لوحة الستريمر في الإعدادات | `cube.html` | Chromium (verification.md) |
| اللقطة القريبة: الصورة تُؤطَّر في المساحة الحرة بين البطاقة وتعليقات تيك توك، ولا يُرسم فوقها شيء | `cube.html` (`fitCloseUp` و`closeUp`) | `realism.browser.js` (فحص العناصر فوق الصورة) |

## تشغيل الاختبارات

```bash
cd tools && npm run test:cube        # أو كل ملف وحده:
node tools/cube-tests/events.test.js
node tools/cube-tests/engine.test.js
```

لا يحتاجان أي مكتبة خارجية (Node 18 أو أحدث). مكتبة CFOP تُحمَّل من `app/src/main/assets/lib/cfop.js` نفسها التي يستعملها التطبيق.

اختبارات الصفحة الحقيقية (تحتاج Playwright مع Chromium، وهو مثبّت في بيئة التطوير وليس جزءاً من المشروع):

```bash
(cd app/src/main/assets && python3 -m http.server 8765 --bind 127.0.0.1) &
node tools/cube-tests/grip-check.browser.js                 # قبضة اليدين لكل الأحجام عند خمسة ارتفاعات: دقيقتان تقريباً
OUT=/tmp/realism node tools/cube-tests/realism.browser.js   # ثلاثة تحديات حقيقية بثلاث صور: نحو 5 دقائق (ONLY=2 أو 3 أو 4 لتحدٍّ واحد)
```

على الهاتف: الإعدادات ← «🧪 Prueba del teléfono · Device test» ← «▶ Run». تقيس ترتيب الهدايا، ومحرك المكعب، وعدد الإطارات، والحرارة، والذاكرة على الهاتف نفسه، وتعطي تقريراً قابلاً للمشاركة.

## نقاط الاستعادة (backup)

| النقطة | كيف تعود إليها |
|---|---|
| قبل كل تعديلات هذه الجولة | commit `8b987b0` («Cube Solver: nothing covers the cube…»): `git checkout 8b987b0 -- app/src/main/assets/cube.html` |
| `TikTokLive.java` قبل إضافة المعرّفات | `git show 8b987b0:app/src/main/java/com/busbattle/app/TikTokLive.java` |

لم يُحذف أي ملف موجود. الملفات الجديدة كلها إضافات.

## المهارات المثبّتة لـ Claude Code

في `.claude/skills/` داخل المشروع، فتبقى لكل جلسة قادمة على هذا المستودع.

| المهارة | لماذا هذه |
|---|---|
| `threejs-performance` | قياس كلفة الإطار، وكلفة الظلال وكثافة البكسلات، وتوقف تجميع الشيدر عند أول ظهور: كلها مهمة للهاتف |
| `threejs-fundamentals` | إعداد الرسام والألوان والتنظيف (تحرير الذاكرة في البث الطويل) |
| `threejs-materials` و`threejs-lighting` و`threejs-textures` | واقعية البلاستيك والجلد والإضاءة، ومساحات الألوان لصور الداعمين |
| `threejs-shaders` | إذا احتجنا شيدر خاصاً لاحقاً |

- **المصدر:** `github.com/cloudai-x/threejs-skills`، commit `9dd1234` (2026-12-23). الترخيص MIT، ونسخة منه في مجلد كل مهارة.
- **قبل التثبيت:** قرأتُ الملفات الستة كاملة، وفحصتُ الملفات الثمانية عشر آلياً: لا أوامر تنزيل أو تشغيل، ولا تعليمات خارج three.js، ولا روابط غير CDN الخاص بـ three.js.
- **ما عدّلته:** سطر واحد في كل مهارة. هذه المهارات مكتوبة لـ three.js r188، والتطبيق يستعمل r159. فأضفتُ تنبيهاً بما ليس موجوداً في r159 (مثل `Timer` و`HDRLoader`)، وبما هو صحيح في r159 رغم أن المهارة تعدّه خطأ (مثل `PCFSoftShadowMap` و`Clock`). تحققتُ من كل اسم في الملف `lib/three-bundle.js` نفسه.
- **لم أثبّت:** الفيزياء (Rapier مكتبة إضافية لا نحتاجها، فالمكعب له رياضياته الخاصة)، وReact، وWebXR، والتصدير، وغيرها مما لا يخص هذا التطبيق.
- **التحقق:** صيغة كل ملف صحيحة (الاسم يطابق المجلد، والوصف موجود). Claude Code يقرأ المهارات عند بدء الجلسة، فتظهر في الجلسة القادمة، لا في هذه.

## الأدوات والإصدارات

| الأداة | الإصدار | الترخيص | الاستعمال |
|---|---|---|---|
| three.js | r159 (`lib/three-bundle.js`) | MIT | الرسم ثلاثي الأبعاد داخل WebView |
| حلّال CFOP | داخلي (`lib/cfop.js`، مبني على cube.js وrubiks-cube-solver، تراخيصهما في `lib/LICENSE-*.txt`) | MIT | حل 3×3 كما يحله إنسان |
| محرك المكعب | داخلي (`lib/cube-engine.js`) | جزء من المشروع | الحالة الرياضية لكل الأحجام 2×2 حتى 7×7، وحلّال 2×2 الأمثل |
| مدير الأحداث | داخلي (`lib/live-events.js`) | جزء من المشروع | طابور الأولوية وحفظه واسترجاعه |
| Node.js | 22.23 (يكفي 18+) | MIT | تشغيل الاختبارات |
| Playwright + Chromium | 1.63 (مثبّت مسبقاً في بيئة التطوير، ليس جزءاً من المشروع) | Apache-2.0 | اختبار الصفحة بحجم شاشة الهاتف |
| أصول Poly Haven وMPFB2 | كما في `docs/DEV-ENVIRONMENT.md` | CC0 | الغرفة والإضاءة والذراعان |

لم تُضف أي مكتبة جديدة إلى التطبيق. المحرك ومدير الأحداث مكتوبان بلا اعتماديات.
