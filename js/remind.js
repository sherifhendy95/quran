// التذكير بالورد: ملف تقويم بوقت ثابت، أو بمواقيت الصلاة محسوبة على الجهاز. دوال خالصة، مختبرة في tools/test.mjs
import { addDays, dayKey, daysBetween } from './wird.js';

export const PRAYERS = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
export const AFTER = 15; // دقيقة بعد دخول الوقت
export const MAX_DAYS = 90;

// زاويتا الفجر والعشاء بحسب الجهة المعتمدة في بلد الجهاز، والعشاء بعد المغرب بتسعين دقيقة في أم القرى
const METHODS = { 'Africa/Cairo': [19.5, 17.5], 'Asia/Riyadh': [18.5, null], 'Asia/Dubai': [18.2, 18.2], 'Asia/Kuwait': [18, 17.5], 'Asia/Qatar': [18, null] };
const rad = Math.PI / 180, sin = d => Math.sin(d * rad), cos = d => Math.cos(d * rad), mod = (x, n) => ((x % n) + n) % n;

// أوقات اليوم بالدقائق من منتصف ليل UTC. null حيث لا يدخل الوقت في العروض العالية
export function prayerTimes(key, { lat, lng }, zone) {
  const [fajrA, ishaA] = METHODS[zone] ?? [18, 17];
  const sun = (t) => {
    const n = daysBetween('2000-01-01', key) - .5 + t / 24, g = mod(357.529 + .98560028 * n, 360), q = mod(280.459 + .98564736 * n, 360);
    const l = q + 1.915 * sin(g) + .02 * sin(2 * g), e = 23.439 - .00000036 * n;
    const ra = mod(Math.atan2(cos(e) * sin(l), cos(l)) / rad, 360) / 15;
    return { dec: Math.asin(sin(e) * sin(l)) / rad, eqt: mod(q / 15 - ra + 12, 24) - 12 };
  };
  // ساعة ارتفاع الشمس alt قبل الزوال أو بعده، تُعاد مرتين لأن الميل يتغير خلال اليوم
  const at = (alt, side) => {
    let t = 12 - lng / 15;
    for (let i = 0; i < 3; i++) {
      const { dec, eqt } = sun(t), noon = 12 - lng / 15 - eqt; if (!side) { t = noon; continue; }
      const c = (sin(alt === 'asr' ? Math.atan(1 / (1 + Math.tan(Math.abs(lat - dec) * rad))) / rad : alt) - sin(lat) * sin(dec)) / (cos(lat) * cos(dec));
      if (c < -1 || c > 1) return null;
      t = noon + side * Math.acos(c) / rad / 15;
    }
    return Math.round(t * 60);
  };
  const maghrib = at(-.833, 1);
  return { fajr: at(-fajrA, -1), dhuhr: at(0, 0) + 1, asr: at('asr', 1), maghrib, isha: ishaA === null ? maghrib && maghrib + 90 : at(-ishaA, 1) };
}
export const utcDate = (key, minutes) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 0, minutes)); };

const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, '');
const event = (uid, start, extra = []) => ['BEGIN:VEVENT', `UID:${uid}@mushaf`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${start}`, 'DURATION:PT20M', ...extra, 'SUMMARY:ورد القرآن اليومي',
  ...(globalThis.location ? [`URL:${location.href.split('#')[0]}`] : []), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:ورد القرآن اليومي', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'];
const file = events => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//mushaf//wird//AR', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');

// count: عدد الأيام، أو بلا نهاية إن لم يُحدد
export const dailyICS = (time, from = dayKey(), count = null) => file([event('daily-wird', `${from.replaceAll('-', '')}T${time.replace(':', '')}00`, [`RRULE:FREQ=DAILY${count ? `;COUNT=${count}` : ''}`])]);
export function prayerICS(prayer, loc, zone, from, count) {
  const out = [];
  for (let i = 0; i < Math.min(count ?? MAX_DAYS, MAX_DAYS); i++) {
    const k = addDays(from, i), t = prayerTimes(k, loc, zone)[prayer];
    if (t !== null) out.push(event(`wird-${k}`, stamp(utcDate(k, t + AFTER))));
  }
  return file(out);
}
