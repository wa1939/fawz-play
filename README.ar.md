<p align="center">
  <img src="docs/branding/masthead.svg" width="100%" alt="Fawz · Matchday desk">
</p>

<p align="center" dir="rtl">
  <strong>فوز | إدارة البطولات ومتابعة النتائج المباشرة</strong><br>
  <span dir="rtl">من التسجيل إلى التتويج، تابع بطولتك من جوّالك.</span>
</p>

<p align="center">
  <a href="README.md#features"><img src="docs/branding/badge-app.svg" height="24" alt="app: PWA"></a>
  <a href="README.md"><img src="docs/branding/badge-ui.svg" height="24" alt="ui: AR + EN"></a>
  <a href="docs/ARCHITECTURE.md"><img src="docs/branding/badge-stack.svg" height="24" alt="stack: React 18"></a>
  <a href="README.md#single-sign-on"><img src="docs/branding/badge-auth.svg" height="24" alt="auth: Supabase"></a>
  <a href="LICENSE"><img src="docs/branding/badge-code.svg" height="24" alt="code: MIT"></a>
</p>

<p align="center" dir="rtl"><a href="docs/TOUR.md">جولة مصوّرة</a> · <a href="docs/AUTHENTICATION.md">تسجيل الدخول الموحّد</a> · <a href="docs/DEPLOYMENT.md">دليل الاستضافة</a> · <a href="README.md">English</a></p>

<div dir="rtl">

يدير المنظّم التسجيل والقرعة والمباريات من مكان واحد. يراجع قائد الفريق قائمته، ويعرف اللاعب متى يلعب وأين. يعمل فوز بالعربية والإنجليزية في المتصفح، ويمكن تثبيته على شاشة الجوال الرئيسية.

<p align="center" dir="ltr">
  <a href="docs/assets/screens/matchday-ar.png"><img src="docs/assets/screens/matchday-ar.png" alt="مباراتك القادمة" width="248"></a>&ensp;
  <a href="docs/assets/screens/match-live-ar.png"><img src="docs/assets/screens/match-live-ar.png" alt="النتيجة المباشرة" width="248"></a>&ensp;
  <a href="docs/assets/screens/phone-tournament-standings-ar.png"><img src="docs/assets/screens/phone-tournament-standings-ar.png" alt="جدول الترتيب" width="248"></a>
</p>
<p align="center" dir="rtl"><sub><b>1</b> مباراتك القادمة &nbsp; · &nbsp; <b>2</b> النتيجة المباشرة &nbsp; · &nbsp; <b>3</b> جدول الترتيب</sub></p>

لقطات من التطبيق في المتصفح بمقاس شاشة الجوال. الفرق والنتائج افتراضية. اختر أي صورة لعرضها بالحجم الكامل.

## جرّب البطولة

ثبّت Node.js 22 وnpm، ثم شغّل الأوامر التالية. لا تحتاج إلى قاعدة بيانات للتجربة المحلية.

<div dir="ltr">

```sh
git clone https://github.com/wa1939/fawz-play.git
cd fawz-play
npm ci
npm run fixtures:dev
```

</div>

[اللاعب](http://127.0.0.1:4711/home?as=player) · [قائد الفريق](http://127.0.0.1:4711/tournaments/00000000-0000-4000-8000-000000000010?as=captain) · [المنظّم](http://127.0.0.1:4711/admin?as=admin)

افتح المباراة المباشرة بين فريقي Falcons وWolves. في الدقيقة 63 يتقدّم فريق Falcons بهدفين مقابل هدف. افتح «الأحداث» لتعرف متى تغيّرت النتيجة، ثم عُد إلى البطولة لمتابعة مسار الفريقين في القرعة.

## من التسجيل إلى التتويج

- **اللاعب:** تصفّح البطولات حسب الفئة وحالة التسجيل. سجّل فرديًا أو ضمن فريق وفق شروط اللعبة، ثم أضف موعد المباراة إلى التقويم وافتح موقع الملعب في الخرائط.
- **قائد الفريق:** ادعُ اللاعبين، وراجع المراكز والعدد المطلوب قبل إغلاق التسجيل.
- **المنظّم:** استورد قائمة اللاعبين، وراجع القرعة والمواعيد قبل نشرها. سجّل الحضور والأهداف والبطاقات، وصحّح النتيجة عند الحاجة مع حفظ سجل التعديلات.
- **بعد البطولة:** راجع الترتيب ومنصة التتويج وصدّر جدول المباريات وقوائم الفرق.

<p align="center" dir="ltr">
  <a href="docs/assets/screens/my-qr-ar.png"><img src="docs/assets/screens/my-qr-ar.png" alt="رمز حضور تجريبي" width="248"></a>&ensp;
  <a href="docs/assets/screens/phone-organizer-notifications-en.png"><img src="docs/assets/screens/phone-organizer-notifications-en.png" alt="مسودة إعلان باللغتين" width="248"></a>&ensp;
  <a href="docs/assets/screens/inbox-ar.png"><img src="docs/assets/screens/inbox-ar.png" alt="صندوق الإشعارات" width="248"></a>
</p>
<p align="center" dir="rtl"><sub><b>1</b> رمز حضور تجريبي &nbsp; · &nbsp; <b>2</b> مسودة إعلان باللغتين &nbsp; · &nbsp; <b>3</b> صندوق الإشعارات</sub></p>

## الحضور والإشعارات

يعرض اللاعب رمز الحضور المتجدّد من ملفه الشخصي، ويمسحه المنظّم من صفحة المباراة. الرمز في المثال لا يصلح لتسجيل حضور فعلي.

يمكنك تفعيل إشعارات الجهاز من صندوق الإشعارات. يرسل المنظّم الإعلان إلى الجميع، ويصل التنبيه إلى الأجهزة المشتركة بعد [إعداد خدمة الإشعارات](docs/DEPLOYMENT.md#vapid-keys-push). أما التذكير قبل المباراة بربع ساعة فيأتي من التقويم، وليس من خدمة الإشعارات. إرسال البريد الإلكتروني إجراء منفصل.

## تسجيل الدخول الموحّد

يدعم التطبيق تسجيل الدخول عبر Google وMicrosoft ومزوّدي OpenID Connect، ويدعم SAML عبر نطاق البريد أو معرّف الاتصال. لا تمنح هوية اللاعب صلاحية إدارة البطولة أو قيادة فريق.

<p align="center" dir="ltr">
  <a href="docs/assets/screens/login-ar.png"><img src="docs/assets/screens/login-ar.png" alt="الدخول بالبريد" width="248"></a>&ensp;
  <a href="docs/assets/screens/sso-mixed-ar-360.png"><img src="docs/assets/screens/sso-mixed-ar-360.png" alt="خيارات الدخول" width="248"></a>&ensp;
  <a href="docs/assets/screens/sso-only-ar-360.png"><img src="docs/assets/screens/sso-only-ar-360.png" alt="بريد النادي لتحديد نطاق الدخول" width="248"></a>
</p>
<p align="center" dir="rtl"><sub><b>1</b> الدخول بالبريد &nbsp; · &nbsp; <b>2</b> خيارات الدخول &nbsp; · &nbsp; <b>3</b> بريد النادي لتحديد نطاق الدخول</sub></p>

مثال على إتاحة الدخول بحساب Microsoft مع إبقاء خيار البريد وكلمة المرور:

<div dir="ltr">

```dotenv
VITE_AUTH_PROVIDERS=azure
VITE_AUTH_SCOPES="openid email profile"
VITE_AUTH_PASSWORD_DISABLED=false
```

</div>

فعّل المزوّد في Supabase أولًا، ثم أضف القيم إلى `.env.local` وأعد تشغيل خادم التطوير أو بناء التطبيق. سجّل لدى Microsoft عنوان العودة الذي يعرضه Supabase. وفي إعدادات Supabase، أضف عنوان موقعك متبوعًا بالمسار `/auth/callback` إلى قائمة عناوين العودة المسموح بها.

الصور توضح خيارات الدخول فقط. جرّب الدخول بحساب حقيقي في بيئة اختبار قبل إخفاء نموذج كلمة المرور. لا تضع أسرار المزوّد في متغيرات `VITE_`.

[دليل إعداد تسجيل الدخول الموحّد](docs/AUTHENTICATION.md#compare-sign-in-modes) · [اختبار الدخول](docs/AUTHENTICATION.md#verify-a-sign-in)

## الاستضافة والخصوصية

أنشئ مشروع Supabase مستقلًا، وطبّق ترحيلات قاعدة البيانات، واضبط خدمات الخادم قبل دعوة المستخدمين. انسخ `.env.example` إلى `.env.local`، وضع رابط المشروع والمفتاح المخصّص للنشر في إعدادات المتصفح فقط. احتفظ بمفاتيح الخادم في مخزن الأسرار.

عند إعداد قاعدة بيانات جديدة، استخدم `supabase db push --include-roles` لإنشاء الأدوار قبل الترحيلات. اضبط المنطقة الزمنية وجرّب تسجيل الحضور قبل أول مباراة.

<div dir="ltr">

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

</div>

انشر محتويات `dist/` عبر HTTPS. [دليل الاستضافة](docs/DEPLOYMENT.md) · [الخصائص](docs/FEATURES.md) · [كل الصور](docs/TOUR.md) · [سياسة الأمان](SECURITY.md)

[المساهمة](CONTRIBUTING.md) · [الترخيص](LICENSE) · [استخدام العلامة](NOTICES.md) · [English](README.md)

تطوير [Waleed Alhamed](https://walhamed.com/)

</div>
