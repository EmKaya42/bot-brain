// The Turkish ending after a number, worked out from the words themselves: the last vowel of the last word decides (50 → elli → 'si, 2.4 → dört → 'ü).
// Second version of `ek` in lib/yazi.js and public/index.html, which look the endings up in a table.
const ONES = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
const lastWord = n => n < 10 ? ONES[n] : n < 100 ? (n % 10 ? ONES[n % 10] : TENS[n / 10]) : n < 1000 ? (n % 100 ? lastWord(n % 100) : 'yüz') : n % 1000 ? lastWord(n % 1000) : 'bin';
export const okunus = x => {
  const [whole, part = ''] = String(x).replace('-', '').split('.'), w = lastWord(+(part.replace(/0+$/, '') || whole)), v = w.match(/[aeıioöuü]/g).at(-1);
  return `'${/[aeıioöuü]$/.test(w) ? 's' : ''}${'aı'.includes(v) ? 'ı' : 'ei'.includes(v) ? 'i' : 'ou'.includes(v) ? 'u' : 'ü'}`;
};
