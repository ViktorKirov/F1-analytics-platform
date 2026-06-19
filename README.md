# F1 Analytics Platform

Уеб приложение за преглед и анализ на данни от Formula 1. Взима информация от [OpenF1 API](https://openf1.org/) и я показва в таблици, карти и графики.

Стек: Node.js, Express, EJS, Bootstrap 5, Chart.js. Без база данни — всичко идва от API-то и се рендерира на сървъра или в браузъра.

## Стартиране

```bash
npm install
npm start
```

След това отвори [http://localhost:3000](http://localhost:3000).

Нужен е интернет — приложението вика OpenF1, а Bootstrap и Chart.js се зареждат от CDN.

По подразбиране работи и без `.env` файл. Ако искаш да промениш порта или timeout-а на API заявките, копирай `.env.example` като `.env`.

| Променлива | По подразбиране |
|---|---|
| `PORT` | `3000` |
| `NODE_ENV` | `development` |
| `OPENF1_API_BASE_URL` | `https://api.openf1.org/v1` |
| `OPENF1_API_TIMEOUT` | `10000` (ms) |

## Страници

| Адрес | Какво прави |
|---|---|
| `/` | Dashboard — следващ/минал уикенд, топ 5 в двете класирания |
| `/drivers` | Grid с всички пилоти |
| `/drivers/:номер` | Детайли за пилот — позиция, точки, последни състезания |
| `/standings` | Класиране пилоти и отбори |
| `/calendar` | Календар на сезона |
| `/race/:meetingKey` | Детайли за уикенд — график, резултати, схема на пистата |
| `/telemetry` | Телеметрия — най-бърза обиколка, сектори, графики |
| `/compare` | Сравнение между двама пилоти (сезон, уикенд, телеметрия) |

## Структура на проекта

```
f1-analytics-platform/
├── server.js              # стартира сървъра
├── public/                # CSS, JS, изображения
├── views/                 # EJS шаблони
└── src/
    ├── app.js             # Express конфигурация
    ├── config/            # env променливи
    ├── routes/            # URL маршрути
    ├── controllers/       # логика по страница
    ├── services/          # OpenF1 заявки и cache
    ├── middleware/        # грешки и 404
    └── utils/             # помощни неща (circuits, logger)
```

Маршрут → controller → service → view. OpenF1 логиката е само в `openf1Service.js`; `httpClient.js` пази rate limit-а (3 req/s) и прави retry при 429.

## Лиценз

MIT — образователен проект, без връзка с Formula 1 или отборите.
