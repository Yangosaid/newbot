# بيئة التطوير: تقييم الأدوات وخط الإنتاج

آخر تحديث: 2026-12-26. كل أداة مكتوب أمامها «مثبّتة ومختبَرة» اختُبرت فعلاً بأمر موجود في `tools/`.

## 1. نقطة البداية: ما هو المشروع فعلاً

- ألعاب أندرويد (Bus Battle وMath Battle وCube Solver…) مبنية كـ **WebView + three.js**، وتعمل على هاتف الستريمر أثناء بث تيك توك ويوتيوب.
- الـ APK يُبنى تلقائياً في GitHub Actions مع كل push.
- **القيد الأهم:** اللعبة تعمل على الهاتف نفسه الذي يبث، فالأداء على أندرويد يسبق كل شيء.
- **آلة التطوير هنا:** حاوية سحابية مؤقتة (4 أنوية، 15 GB ذاكرة، **بلا GPU**، 59 GB مساحة) تُحذف بعد الجلسة. تثبيت محرك ضخم فيها لا يفيد الهاتف ولا يبقى.

## 2. المحركات: المقارنة والقرار

| المحرك | الترخيص والتكلفة | الواقعية | أندرويد | الحجم والمتطلبات | مناسب لنا؟ |
|---|---|---|---|---|---|
| **three.js (الحالي)** | MIT، مجاني | جيدة جداً مع PBR وHDRI وpost-processing | ممتاز: APK صغير، يعمل في WebView | خفيف، لا يحتاج GPU للتطوير | **نعم، لألعاب البث الحالية** |
| [Godot 4](https://github.com/godotengine/godot) | MIT، مجاني بالكامل | جيدة (Forward+، SDFGI، Volumetric fog)؛ على الهاتف renderer «Mobile» | **الأفضل بين المفتوحة**: تصدير APK مباشر | المحرر ~100 MB، يعمل على أجهزة عادية | **نعم، لأي لعبة 3D مستقلة مستقبلاً** |
| [Open 3D Engine](https://github.com/o3de/o3de) | Apache-2.0 / MIT، مجاني | عالية (Atom renderer) | ضعيف/تجريبي | ثقيل جداً (بناء من المصدر عشرات GB، GPU قوي) | لا |
| [Bevy](https://github.com/bevyengine/bevy) | MIT / Apache-2.0، مجاني | جيدة ومتطورة بسرعة | تجريبي | Rust، بلا محرر مرئي بعد | لا حالياً (للتجارب فقط) |
| Unreal Engine 5 | **ليس مفتوح المصدر** (الكود متاح بحساب Epic)؛ مجاني حتى مليون دولار إيرادات ثم 5% | الأعلى (Nanite وLumen) | Lumen وNanite **غير متاحة كاملة على الهاتف**؛ APK كبير (100 MB+) | يحتاج GPU قوي و100 GB+ | لا لهذه الألعاب |

**القرار:**
1. **ألعاب البث تبقى على three.js.** إعادة كتابتها بمحرك آخر تكلّف كثيراً ولا تضيف واقعية ظاهرة على شاشة هاتف داخل بث مضغوط.
2. **Godot 4 هو المحرك المختار لأي لعبة 3D مستقلة جديدة**: مفتوح بالكامل (MIT)، أفضل تصدير لأندرويد بين المفتوحة، ويعمل على أجهزة عادية.
3. **UE5** فقط إذا صار الهدف لعبة PC أو Console بجهاز فيه GPU قوي.

لم أثبّت أي محرك في هذه الحاوية، للأسباب أعلاه: لا GPU، الحاوية تُحذف، ولا فائدة للهاتف.

## 3. الأدوات المثبّتة فعلاً والمختبَرة

كلها في `tools/` وتُثبَّت بأمر `npm install` واحد.

| الأداة | الترخيص | الاستعمال | الاختبار |
|---|---|---|---|
| [glTF-Transform](https://github.com/donmccurdy/glTF-Transform) 4.5 (cli وcore وfunctions وextensions) | MIT | تحسين نماذج GLB: dedup وweld وprune وquantize | `npm run models`: اليد 94 KB → 55 KB، و`painter.glb` 3.3 MB → 2.9 MB. حُمِّلت النسخ المحسّنة في three.js بنفس عدد الرؤوس والعظام، والأصل لم يُلمس (الناتج في `tools/out/`) |
| [Rapier](https://github.com/dimforge/rapier) 0.21 (`@dimforge/rapier3d-compat`) | Apache-2.0 | فيزياء الأجسام الصلبة والجاذبية والتصادم، تعمل داخل WebView (WASM) | `npm run test:physics`: مكعب 5.6 cm يسقط من 2 m ويستقر على ارتفاع 0.128 m (المتوقع 0.128) |
| [Poly Haven](https://polyhaven.com/) API | CC0 (ملكية عامة) | HDRI وخامات PBR مجانية للاستعمال التجاري | `npm run hdri -- studio_small_09 1k`: تم تحميل HDR وJPG مع ملف الترخيص |
| Playwright + Chromium | Apache-2.0 | اختبار الألعاب ولقطات شاشة تلقائية | مستخدم في كل اختبارات Cube وMath |
| [Blender](https://github.com/blender/blender) 4.2.23 LTS (headless) | GPL-3.0، مجاني؛ ما تصنعه به ملكك تجارياً | نمذجة وتركيب عظام وتصدير GLB بسكربتات Python | `npm run blender:test`: صنع مكعباً بحواف مدورة وخامة، صدّره GLB (22 KB)، وحمّله three.js بنجاح (600 رأس). الحاوية مؤقتة، فيُعاد تثبيته بـ `npm run blender:install` |
| `tools/check-env.mjs` | نحن | يتحقق من كل أداة ويطبع ما ينقص | `npm test` |

## 4. أدوات لم أثبّتها، والسبب

| الأداة | الترخيص والتكلفة | السبب |
|---|---|---|
| Mixamo | مجاني بحساب Adobe؛ **ليس مفتوح المصدر**؛ الاستعمال التجاري مسموح | يحتاج تسجيل دخول يدوي في المتصفح. أنت ترفع النموذج وتنزّل الحركات |
| [Mesh2Motion](https://mesh2motion.org/) | مفتوح المصدر | أداة ويب (تركيب عظام تلقائي وحركات)، تُستعمل من المتصفح ولا تحتاج تثبيتاً |
| [AnimStudio](https://github.com/Sheggyb/AnimStudio) | لم أتحقق | صلاحيات GitHub في هذه الجلسة لا تسمح بقراءة المستودعات الأخرى، فلم أفحص نشاطه وترخيصه. **لا تعتمد عليه قبل الفحص** |
| Godot وO3DE وBevy وUE5 | انظر القسم 2 | القرار في القسم 2 |

ملاحظة: عدد النجوم والنشاط والمشكلات المفتوحة لكل مستودع لم أستطع قراءتها آلياً للسبب نفسه. التقييم أعلاه مبني على معرفتي بهذه المشاريع حتى منتصف 2026، فراجع الأرقام على GitHub قبل قرار نهائي.

## 5. أدوات إضافية مناسبة لمشروعنا (three.js على أندرويد)

مرتبة حسب الفائدة الفعلية لألعاب البث:

| المجال | الأداة | الترخيص | لماذا |
|---|---|---|---|
| إضاءة واقعية | HDRI من Poly Haven + `RGBELoader` (three.js) | CC0 / MIT | انعكاسات وإضاءة حقيقية بدل الإضاءة المصطنعة؛ أرخص تحسين للواقعية |
| ظلال التلامس / AO | [N8AO](https://github.com/N8python/n8ao) | CC0 | SSAO جميل وسريع لـ three.js |
| Post-processing | [pmndrs/postprocessing](https://github.com/pmndrs/postprocessing) | Zlib | Bloom وDOF وToneMapping أسرع من مكتبة three الافتراضية |
| خامات مضغوطة | [KTX2 / Basis Universal](https://github.com/BinomialLLC/basis_universal) | Apache-2.0 | يقلل ذاكرة GPU على الهاتف 4–6 مرات |
| ضغط النماذج | [meshoptimizer](https://github.com/zeux/meshoptimizer) | MIT | نماذج أصغر 3–4 مرات (يحتاج إضافة decoder للـ bundle) |
| التقاط حركة اليد والوجه | [MediaPipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 | فكرة خارج الصندوق: نصوّر يديك وأنت تحل مكعباً، نستخرج حركة الأصابع الحقيقية، ونطبقها على أيدي اللعبة |
| صوت مكاني | Web Audio `PannerNode` (مدمج) / [Howler.js](https://github.com/goldfire/howler.js) | MIT | صوت ثلاثي الأبعاد بلا مكتبة ثقيلة |
| تصادم وأشعة سريعة | [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) | MIT | لمس واختيار سريع في المشاهد الكثيفة |
| عرض واقعي جداً (غير لحظي) | [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) | MIT | صور تسويقية وغلاف المتجر، ليس للعب المباشر |
| ذكاء NPC ومسارات | [recast-navigation-js](https://github.com/isaac-mason/recast-navigation-js) | MIT | لو احتجنا شخصيات تتحرك |
| فيزياء المركبات | Rapier `DynamicRayCastVehicleController` | Apache-2.0 | مدمج في Rapier المثبّت |
| الجسيمات والانفجارات | [three.quarks](https://github.com/Alchemist0823/three.quarks) | MIT | مؤثرات احتفال وهدايا |
| قياس الأداء على الهاتف | Chrome Remote Debugging + [Perfetto](https://github.com/google/perfetto) + [Spector.js](https://github.com/BabylonJS/Spector.js) | Apache-2.0 / MIT | قياس FPS وزمن الإطار على هاتفك الحقيقي |
| عالم وتضاريس ونباتات وماء وطقس | Godot: [Terrain3D](https://github.com/TokisanGames/Terrain3D) (MIT) و[Sky3D](https://github.com/TokisanGames/Sky3D) (MIT)؛ three.js: Water وSky المدمجة | MIT | مفيدة فقط إن صنعنا لعبة عالم مفتوح؛ غير مطلوبة لألعاب البث |
| تعدد اللاعبين | [Colyseus](https://github.com/colyseus/colyseus) | MIT | غير مطلوب: الجمهور يتفاعل عبر أحداث تيك توك |

## 6. خط الإنتاج (كيف تترابط الأدوات)

```
Blender (نمذجة وتركيب عظام)  ─┐
Mixamo / Mesh2Motion (حركات)  ─┼─► models/*.glb ─► tools: npm run models (glTF-Transform)
MediaPipe (حركة يد حقيقية)   ─┘                     │
Poly Haven (HDRI وخامات CC0) ─► tools: npm run hdri  │
                                                     ▼
                     app/src/main/assets  (three.js + Rapier في WebView)
                                                     │
               Playwright: اختبارات ولقطات شاشة ─► git push ─► GitHub Actions يبني APK ─► رابط التحميل
```

- **تنظيم الأصول:** `assets/models` للنماذج (ومع كل نموذج ملف `.LICENSE.md`)، و`assets/sfx` للأصوات، و`assets/fonts` للخطوط مع تراخيص OFL. خامات وHDRI جديدة توضع في `assets/textures/<id>/` مع `LICENSE.txt`.
- **قاعدة:** أدوات `tools/` لا تكتب داخل التطبيق أبداً؛ النسخ إلى `assets` يكون يدوياً بعد المقارنة.

## 7. توفير الجهد والـ Tokens

- `npm test` في `tools/` يكشف ما ينقص في ثوانٍ بدل تجربة يدوية.
- اختبارات Playwright الجاهزة تعطي لقطة شاشة بدل وصف طويل.
- هذا الملف يوثّق القرارات حتى لا تُعاد مناقشتها في كل جلسة.
- كل لعبة في ملف HTML واحد بأقسام واضحة، ويُعاد استعمال `lib/three-bundle.js` و`lib/hands.js` بينها.

## 8. ما ينقصنا للوصول إلى جودة AAA

1. **أصول فنية حقيقية:** أيدٍ ممسوحة ضوئياً (scan) بخامات جلد عالية الدقة بدل النموذج العام، وهذا أكبر فرق في واقعية لعبة المكعب.
2. **حركات حقيقية:** التقاط حركة أصابع حقيقية (MediaPipe من فيديو، أو mocap)، بدل الحركات المحسوبة.
3. **جهاز تطوير بـ GPU** لتشغيل Blender (بالواجهة المرئية) وGodot بالمحرر والمعاينة الفورية؛ الحاوية الحالية بلا GPU.
4. **اختبار على هاتفك الحقيقي** بقياس FPS أثناء البث، لأن الاختبار هنا في متصفح بطيء (9 إطارات في الثانية).
5. **فنان أو مصادر أصول مدفوعة الجودة**، فالأدوات المجانية ممتازة لكن جودة AAA تأتي من الأصول أكثر من المحرك.
