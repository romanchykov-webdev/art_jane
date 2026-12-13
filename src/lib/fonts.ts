import { Inter } from 'next/font/google';
import localFont from 'next/font/local';

/**
 * Шрифты сайта. Вынесены сюда, чтобы их подключали и обычный layout, и
 * `global-not-found.tsx`, который рендерится в обход layout.
 *
 * Классы с переменными ставятся на `<html>`, а не на `<body>`: из них в
 * `globals.css` на `:root` собирается цепочка заголовочного шрифта
 * `--font-display`, а переменная, объявленная ниже по дереву, на `:root`
 * не видна.
 */

/** Текст и интерфейс. */
export const interFont = Inter({
    subsets: ['latin', 'cyrillic'],
    variable: '--font-inter',
});

/**
 * Заголовки на латинице. В `rush_zone.otf` 80 знаков — латиница без
 * диакритики, цифры и часть знаков препинания; кириллицы, «à», апострофа,
 * «», € и «!» в нём нет.
 *
 * `adjustFontFallback: false` обязателен. По умолчанию Next дописывает в
 * переменную запасной Arial с подогнанными метриками, а в Arial кириллица
 * есть — и русская буква уходила бы в него, не дойдя до Shantell Sans.
 */
export const rushZoneFont = localFont({
    src: '../../fonts/rush_zone.otf',
    variable: '--font-rushzone',
    display: 'swap',
    weight: '900',
    style: 'normal',
    adjustFontFallback: false,
});

/**
 * Пара к RushZone: Shantell Sans, курсивное начертание, ось веса 400–800,
 * лицензия OFL (`fonts/ShantellSans-OFL.txt`). Файл собран из
 * `ShantellSans-Italic[BNCE,INFM,SPAC,wght].ttf` Google Fonts: прочие оси
 * закреплены на значениях по умолчанию, оставлены латиница с диакритикой,
 * кириллица, знаки препинания, € и №.
 *
 * Файл курсивный, но объявлен `normal` НАРОЧНО. RushZone наклонён самой
 * рисовкой, а не стилем; объяви мы пару курсивом, заголовкам пришлось бы
 * ставить `font-style: italic` — и браузер досинтезировал бы наклон уже
 * наклонному RushZone. Так наклон у обоих один и настоящий.
 *
 * Какие заголовки каким шрифтом набираются — `--font-display` в
 * `globals.css`.
 */
export const shantellFont = localFont({
    src: '../../fonts/ShantellSans-Italic-wght.woff2',
    variable: '--font-shantell',
    display: 'swap',
    weight: '400 800',
    style: 'normal',
});

/** Классы с переменными всех шрифтов — для `<html>`. */
export const fontVariables = `${interFont.variable} ${rushZoneFont.variable} ${shantellFont.variable}`;
