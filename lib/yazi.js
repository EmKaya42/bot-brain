// The Turkish ending that follows a number as it is read aloud: %50'si, %2.4'ü, 100'ü. public/index.html has the same rule; the tests compare both with
// the words themselves (scripts/test/okunus.mjs).
const ONES = ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'], TENS = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'];
export const ek = x => { const n = +String(Math.abs(+x)).split('.').pop(); return `'${ONES[n % 10] || TENS[n % 100 / 10] || (!n ? 'ı' : n % 1000 ? 'ü' : 'i')}`; };
