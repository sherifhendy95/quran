// استماع آية واحدة بصوت الشيخ محمود خليل الحصري: تُحمّل عند الطلب، وتُمسح حين تنتهي أو تُغلق اللوحة
import * as K from './quran.js';
import { toast } from './ui.js';

const player = new Audio();
let url = null, load = null, state = 'idle', onState = () => {}; // idle | loading | playing | paused
const pad = n => String(n).padStart(3, '0');
const link = a => `https://everyayah.com/data/Husary_64kbps/${pad(K.surahOf(a) + 1)}${pad(K.numberOf(a))}.mp3`;
// مقطع صامت يُشغّل لحظة الضغط، لأن iOS لا يسمح ببدء الصوت بعد انتظار التحميل إلا لمشغّل بدأ بضغطة
const SILENCE = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQgAAACAgICAgICAgA==';

const tell = (s) => { state = s; onState(s); };
export const status = () => state;
export const onChange = (f) => { onState = f; };

export function stop() {
  load?.abort(); load = null;
  player.pause();
  if (url) { URL.revokeObjectURL(url); url = null; }
  player.removeAttribute('src'); player.load();
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
  if (state !== 'idle') tell('idle');
}
export async function toggle(a) {
  if (state === 'playing') { player.pause(); tell('paused'); return; }
  if (state === 'paused') { tell('playing'); player.play().catch(stop); return; }
  if (state === 'loading') { stop(); return; }
  const mine = load = new AbortController();
  tell('loading');
  player.src = SILENCE; player.play().catch(() => {});
  try {
    const res = await fetch(link(a), { signal: mine.signal, cache: 'no-store' }); // لا تبقى نسخة في ذاكرة المتصفح
    if (!res.ok) throw new Error(`audio ${res.status}`);
    const blob = await res.blob();
    if (load !== mine) return;
    url = URL.createObjectURL(new Blob([blob], { type: 'audio/mpeg' }));
    player.src = url;
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: K.ayahRef(a), artist: 'الشيخ محمود خليل الحصري' });
    await player.play();
    if (load === mine) tell('playing');
  } catch (e) {
    if (load !== mine) return; // أُوقف أو بدأ غيره
    stop();
    toast(navigator.onLine === false ? 'الاستماع يحتاج إلى اتصال بالإنترنت' : e.name === 'NotAllowedError' ? 'المتصفح منع الصوت. اضغط استماع مرة أخرى.' : 'تعذّر تحميل الصوت. تحقق من اتصالك ثم أعد المحاولة.');
  }
}
player.addEventListener('ended', () => { if (url) stop(); });
// إيقاف من شاشة القفل أو من سماعة
player.addEventListener('pause', () => { if (url && state === 'playing' && !player.ended) tell('paused'); });
player.addEventListener('play', () => { if (url && state === 'paused') tell('playing'); });
