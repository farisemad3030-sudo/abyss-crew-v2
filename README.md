![Abyss Crew v2](docs/images/hero-banner.png)

# Abyss Crew v2 (طاقم الهاوية)

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Phaser 3](https://img.shields.io/badge/Phaser%203-38bdf8?logo=phaser&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?logo=socketdotio&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?logo=vitest&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

**لعبة جماعية 2D مجانية 100%** (استنتاج اجتماعي + معركة أخطبوط عملاق) لـ **3 إلى 6 لاعبين** على متن سفينة غارقة من 3 طوابق.  
مبنية بـ **Phaser 3 + TypeScript + Vite + Node.js + Socket.IO + Vitest**.

**المحتويات:** [نظرة سريعة](#نظرة-سريعة--overview) · [التقنية](#التقنية--tech-stack) · [التثبيت](#المتطلبات-والتثبيت--requirements--install) · [التطوير](#التشغيل-في-وضع-التطوير--development) · [الإنتاج](#التشغيل-في-الإنتاج-بأمر-واحد--one-command-production) · [LAN](#اللعب-على-شبكة-الواي-فاي-المحلية--local-wi-fi-lan) · [عن بُعد](#اللعب-عن-بُعد-مجاناً-عبر-cloudflare-tunnel-اختياري) · [الاختبارات](#الاختبارات--testing) · [الحقوق](#الحقوق-والتراخيص--credits)

---

## نظرة سريعة | Overview

- **المرحلة 1 — الاستنتاج الاجتماعي (Social Deduction):**
  - مخرّب سري واحد ضد الطاقم، 25 مهمة مبنية على 6 قوالب تفاعلية (ماوس ولمس)، مقياس سلامة السفينة، مياه ترتفع وتبطّئ الحركة، قدرات تخريب (تخريب مهمة، فتح تسريب، قطع إضاءة 15ث، ممر سري)، واجتماعات طارئة بشات عربي وتصويت سري.
- **المرحلة 2 — الأخطبوط العملاق (Giant Octopus Boss):**
  - إذا نجح الطاقم في طرد المخرّب، يتحد الجميع (بما فيهم المتفرجون) لمواجهة أخطبوط عملاق بـ 3 أذرع (تكسير ألواح، ميلان السفينة، خطف لاعب) ثم ضرب الرأس بالمدفع الرئيسي والصمود 45 ثانية لربطه وسحبه للميناء!

| الشعار | الأخطبوط العملاق (Boss) | بحّار |
| :-: | :-: | :-: |
| ![Logo](client/public/assets/logo.png) | ![Giant octopus boss](docs/images/octopus-boss.png) | ![Sailor](client/public/assets/sailor.png) |

---

## التقنية | Tech Stack

- **الواجهة:** Phaser 3 + TypeScript + Vite (RTL عربي، خط Cairo، دعم لمس للجوال)
- **الخادم:** Node.js + Express + Socket.IO (`server/`)
- **المشترك:** حزمة `@abyss/shared` (أنواع، بروتوكول، فيزياء، خريطة، مهام)
- **الاختبارات:** Vitest (`shared/tests/`, `server/tests/`)

---

## المتطلبات والتثبيت | Requirements & Install

- **Node.js 20+**

```bash
npm install
```

---

## التشغيل في وضع التطوير | Development

```bash
npm run dev
```

- الواجهة تعمل على `http://localhost:5173` والسيرفر على `http://localhost:3001`.
- **وضع المطور (إضافة بوتات / بدء فردي / اختبار الأخطبوط):** `http://localhost:5173/?dev=1`
- **لوحة اختبار الـ25 مهمة منفردة (عادي / متخرب / انتهاء الوقت):** `http://localhost:5173/debug`

---

## التشغيل في الإنتاج بأمر واحد | One-Command Production

```bash
npm run build && npm start
```

- يشغّل السيرفر الإنتاجي على `0.0.0.0:3001` ويخدم اللعبة بالكامل من منفذ واحد (`http://localhost:3001`).

---

## اللعب على شبكة الواي فاي المحلية | Local Wi-Fi (LAN)

1. شغّل `npm run build && npm start` (أو `npm run dev`).
2. سيطبع السيرفر رابط الشبكة المحلية تلقائياً في الـ Terminal (مثل `http://192.168.0.103:3001`).
3. افتح الرابط على جهازك وأنشئ غرفة — سيظهر **كود QR** يمسحه أصدقاؤك من الموبايل على نفس شبكة الواي فاي للانضمام فوراً!

---

## اللعب عن بُعد مجاناً عبر Cloudflare Tunnel (اختياري)

للعب مع أصدقاء خارج شبكة الواي فاي مجاناً وبدون فتح بورتات أو حساب مدفوع:

1. ثبّت `cloudflared` المجاني من Cloudflare.
2. شغّل اللعبة بالإنتاج (`npm start`)، ثم في نافذة Terminal أخرى شغّل:

```bash
cloudflared tunnel --url http://localhost:3001
```

3. شارك رابط `https://xxxx.trycloudflare.com` الذي سيظهر في الـ Terminal مع أصدقائك!

---

## الاختبارات | Testing

```bash
npm test          # اختبارات Vitest (31 اختبار يغطي الفيزياء والغرف والمهام والتخريب والتصويت والأخطبوط)
npm run typecheck # فحص أنواع TypeScript عبر shared و server و client
npm run test:bots # اختبار ضغط يحاكي 6 لاعبين + إعادة اتصال أثناء الجولة (يتطلب تشغيل السيرفر)
```

---

## الحقوق والتراخيص | Credits & License

- كود اللعبة تحت رخصة [MIT](LICENSE).
- جميع الرسومات والمكتبات والخطوط مجانية ومسجّلة في [CREDITS.md](CREDITS.md) (تشمل صور `docs/images/` المشتقة من رسومات اللعبة).
