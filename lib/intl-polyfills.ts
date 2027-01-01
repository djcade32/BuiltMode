// lib/intl-polyfills.ts

// Each polyfill must load before its data. Data that loads first is silently dropped, which turns every time zone into UTC.
import "@formatjs/intl-getcanonicallocales/polyfill.js";
import "@formatjs/intl-locale/polyfill.js";

import "@formatjs/intl-pluralrules/polyfill-force.js";
import "@formatjs/intl-pluralrules/locale-data/en.js";

import "@formatjs/intl-numberformat/polyfill-force.js";
import "@formatjs/intl-numberformat/locale-data/en.js";

import "@formatjs/intl-datetimeformat/polyfill-force.js";
import "@formatjs/intl-datetimeformat/locale-data/en.js";
import "@formatjs/intl-datetimeformat/add-all-tz.js";

import { getCalendars } from "expo-localization";

type DateTimeFormatPolyfill = { __setDefaultTimeZone(timeZone: string | null | undefined): void };

// Without this, dates shown without a time zone use UTC instead of the phone's own time zone.
try {
  const DateTimeFormat = Intl.DateTimeFormat as unknown as DateTimeFormatPolyfill;
  DateTimeFormat.__setDefaultTimeZone(getCalendars()[0]?.timeZone);
} catch (error) {
  // The polyfill rejects some names, such as "GMT". Those phones keep using UTC.
  console.warn("Couldn't set the phone's time zone:", error);
}
