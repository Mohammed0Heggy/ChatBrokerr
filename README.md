# lepgo

Chat Broker front end (Create React App).

## Arabic / English

The site is Arabic by default and switches to English without a reload: the
toggle is in the header (a globe button, label shown from 1200px up) and in the
side menu on mobile. The choice is kept in `localStorage` under
`chatBrokerLang`, so it survives a refresh and is remembered on the next visit.

Switching sets `lang` and `dir` on the `<html>` element (`ar`/`rtl`,
`en`/`ltr`), which is what flips the layout: every Bootstrap `start`/`end`
utility and every logical margin follows it. The page is not reloaded and the
current route, scroll position and open panels stay as they are.

### How the strings work

`src/i18n/index.js` holds `LanguageProvider` and the `useI18n` hook:

```js
const { lang, dir, locale, t, setLang, toggleLang } = useI18n();
```

The Arabic string is the dictionary key, because Arabic is what the app was
written in. A component reads `t("عربة التسوق")` and gets the Arabic text back
when Arabic is on, or the English value when English is on:

```js
<p>{t("عربة التسوق")}</p>
<p>{t("لمدة {duration} {unit}", { duration: 3, unit: "يوم" })}</p>
```

Values can carry `{name}` placeholders; anything passed in `params` replaces
them. A key with no entry falls back to the key itself, so a string that was
missed still shows something readable instead of breaking the screen.

`locale` is `ar-EG` or `en-US`, for the dates and times that are formatted for
the reader (notification timestamps, chat message times).

### Adding a string

1. Write the component with the Arabic text as the key: `t("نص عربي")`.
2. Add that exact key with its English value to `EN` in `src/i18n/index.js`.

Nothing else is needed: no build step, no second file per language.

### What is translated

Everything a visitor sees: header, side menu, categories, footer, home widgets
(slider, categories, offers, most rented, recommendations), product cards,
product page, reviews and the report form, favourites, cart, search, offers
page, category page, not found, the first-visit demo card, auth screens, new
product form, profile, chat, notifications, confirm dialogs and the error
screen.

### What is not

- Product titles, descriptions, cities, categories and user names come from the
  database and stay as the seller wrote them.
- Backend and mock-server messages (`src/mock/server.js`) arrive already
  written and are shown as they come.
- The assistant's own replies and suggestion chips come from the rule-based
  engine in `src/utils/product-finder.js`, which matches Arabic keywords. Its
  greeting and error line follow the chosen language; the rest of its answers
  stay Arabic.
- The admin and dashboard pages (`src/pages/Admin.jsx`, `AdminProduct.jsx`,
  `Dashboard.jsx`, `src/components/Dashbaord/*`) are untouched and stay Arabic.
