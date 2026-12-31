# ♟️ Шоҳмат — Telegram Mini App (Ёғоч Шахмат + Онлайн 2 киши + Бот + Monetag)

Ушбу лойиҳа Telegram ичида ишлайдиган **чиройли ёғоч дизайнли шахмат ўйини** (Mini App) бўлиб, қуйидагиларни ўз ичига олади:

- 🪵 **Реал ёғоч дизайн** — ёнғоқ ва асалранг эман тахта, Staunton услубидаги ҳажмдор ёғоч фигуралар, табиий ёғоч товушлари.
- 🌐 **2 кишилик онлайн ўйин** — реал вақтда (WebSocket):
  - **Хона яратиш** (6 талик код + Telegram орқали дўстни тўғридан-тўғри таклиф қилиш ҳаволаси)
  - **Код орқали қўшилиш**
  - **Тасодифий рақиб топиш**
  - **Таймер (3 / 5 / 10 мин / чексиз)**, дуранг таклифи, таслим бўлиш, **реванш** (ранглар алмашиб), жонли эможи реакциялар ва қайта уланиш ҳимояси
- 🤖 **Ақлли бот** — 3 хил даража (Осон, Ўрта, Қийин — Alpha-Beta Minimax + PST)
- 👥 **Бир телефонда 2 киши** — интернетсиз ёнма-ён ўйнаш
- 💰 **Monetag реклама тизими тўлиқ тайёр**:
  - **In-App Interstitial** — ўйин давомида белгиланган интервалда автоматик чиқади
  - **Rewarded Interstitial** — фойдаланувчи ўзи босиб бонус олади:
    - `💡 Маслаҳат` (тахтада яшил ўқ билан энг яхши юришни кўрсатади)
    - `↩️ Ортга` (бот/локал ўйинда охирги юришни қайтариш)
    - `⏱️ +30 сек` (таймерга 30 сония қўшиш)
    - `🎁 +50 танга` / `+25 танга` (асосий меню ва ўйин остидаги реклама)
  - **Postback endpoint** (`/api/monetag/postback`) — Monetag серверидан тасдиқланган рекламалар учун автоматик танга ёзиш
- 🏆 **Рейтинг жадвали** (ELO тизими + ғалаба/мағлубият/дуранг/тангалар `data/store.json` да сақланади)

---

## 1-қадам: Янги Telegram бот яратиш

1. Telegram да **@BotFather** га киринг.
2. `/newbot` буйруғини юборинг.
3. Ботга ном беринг (масалан: `Ёғоч Шахмат`).
4. Ботга `bot` билан тугайдиган username беринг (масалан: `YogochShaxmatBot`).
5. **@BotFather** сизга **Token** беради (`123456789:AAH...`). Уни сақлаб қўйинг.

---

## 2-қадам: Лойиҳани HTTPS серверга жойлаш (Render.com мисолида — бепул)

> Telegram Mini App ва Monetag фақат **HTTPS** ҳаволада ишлайди.

1. Ушбу папкани (`telegram-chess`) GitHub репозиторияга юкланг.
2. [Render.com](https://render.com) га кириб, **New → Web Service** танланг ва GitHub репозиториянгизни уланг.
3. Созламалар:
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
4. **Environment Variables** бўлимига қуйидагиларни киритинг:

| Ўзгарувчи | Қиймат |
|-----------|--------|
| `BOT_TOKEN` | `@BotFather` берган токен |
| `WEBAPP_URL` | Render берган HTTPS манзил (масалан: `https://my-chess.onrender.com`) |
| `BOT_USERNAME` | Ботингиз username (`@` сиз, масалан: `YogochShaxmatBot`) |
| `MONETAG_ZONE_ID` | Monetag дан олинган асосий Zone ID (3-қадамга қаранг) |
| `MONETAG_SDK_URL` | `https://libtl.com/sdk.js` (ёки Monetag берган скрипт манзили) |
| `MONETAG_AUTO_ENABLED` | `true` |
| `MONETAG_AUTO_FREQUENCY` | `2` (ҳар сессияда максимум 2 та автоматик реклама) |
| `MONETAG_AUTO_CAPPING` | `0.1` (0.1 соат = 6 дақиқа) |
| `MONETAG_AUTO_INTERVAL` | `45` (рекламалар ораси 45 сония) |
| `MONETAG_AUTO_TIMEOUT` | `20` (очилгандан 20 сония кейин биринчи реклама) |
| `USE_WEBHOOK` | `false` (ёки `true` + `WEBHOOK_SECRET` ўрнатсангиз webhook билан ишлайди) |

5. **Deploy** тугмасини босинг. Сервер ёнилгач, ботингизга `/start` ёзиб кўринг — **«♟️ Шахмат ўйнаш»** тугмаси чиқади!

> **Ихтиёрий (@BotFather Menu Button):**
> `@BotFather` → `/mybots` → ботингизни танланг → **Bot Settings → Menu Button → Configure menu button** → `WEBAPP_URL` манзилингизни киритинг. (Сервер ишга тушганда ўзи ҳам `setChatMenuButton` орқали автоматик созлайди!)

---

## 3-қадам: Monetag рекламани улаш

1. [Monetag.com](https://monetag.com) да Publisher аккаунт очинг ва киринг.
2. **Telegram Mini Apps** бўлимига ўтиб, **Add App / Create Zone** тугмасини босинг.
3. Ботингиз ва Mini App ҳаволангизни (`https://t.me/BOT_USERNAME`) кўрсатинг.
4. Monetag сизга **SDK Tag** беради, масалан:
   ```html
   <script src='//libtl.com/sdk.js' data-zone='1234567' data-sdk='show_1234567'></script>
   ```
5. У ердан `data-zone` рақамини (масалан `1234567`) олиб, `.env` ёки Render Environment Variables даги `MONETAG_ZONE_ID` га ёзинг. (Агар скрипт манзили бошқача бўлса, `MONETAG_SDK_URL` га ўшани ёзинг.)
   - **Муқобил усул:** `MONETAG_ZONE_ID` ўрнига ўша `<script>` тегини тўғридан-тўғри `public/index.html` ичидаги `<head>` га қўйсангиз ҳам ишлайди.
6. **Сервер орқали тасдиқлаш (Postback — тавсия этилади):**
   Monetag SSP кабинетида Postback URL сифатида қуйидагини қўйинг:
   ```
   https://SIZNING-DOMEN.onrender.com/api/monetag/postback?ymid={ymid}&telegram_id={telegram_id}&event={reward_event_type}&price={estimated_price}&var={request_var}&key=MAXFIY_KALIT
   ```
   Ва `MONETAG_POSTBACK_KEY=MAXFIY_KALIT` ўзгарувчисини `.env` га киритинг.

> **Эслатма:** `MONETAG_ZONE_ID` ҳали киритилмаган бўлса, ўйин ичида **Тест реклама ойнаси** кўринади — бу сизга барча реклама жойлари ва бонусларни олдиндан синаб кўриш имконини беради.

---

## 4-қадам: Компьютерда локал ишга тушириш

```bash
cd telegram-chess
cp .env.example .env
npm install
npm start
```

Сўнг браузерда `http://localhost:3000` ни очинг.

---

## Лойиҳа тузилиши

```text
telegram-chess/
├── server.js                  # Express + WebSocket онлайн сервер + Telegram бот + Monetag postback
├── package.json               # Bog'liqliklar (express, ws, dotenv)
├── .env.example               # Созламалар шаблони
├── data/store.json            # Ўйинчилар рейтинги ва тангалари (автоматик яратилади)
└── public/
    ├── index.html             # Telegram Mini App саҳифаси
    ├── styles.css             # Ёғоч шахмат дизайни
    └── js/
        ├── chess-engine.js    # Тўлиқ шахмат қоидалари + 3 даражали AI бот
        ├── pieces.js          # Staunton ёғоч фигуралар (SVG)
        ├── sound.js           # Ёғоч товуш эффектлари (Web Audio)
        ├── monetag.js         # Monetag SDK бошқарувчиси (In-App + Rewarded)
        └── app.js             # Онлайн / Бот / Локал ўйин логикаси
```
