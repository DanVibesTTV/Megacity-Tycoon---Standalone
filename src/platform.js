// Which build is this? The Android app (android/) shows the same page in a full-screen web view and
// adds window.megacityAndroid (MainActivity.java): version(), openExternal(url),
// system() (JSON for the benchmark).
//
// isMobile switches the game to its mobile version: the plaza city without street life (cars, set
// pieces, street furniture) and can be switched off, squares open their stat card when tapped, and a
// phone layout.
// Open the browser version with ?mobile=1 to try it on a PC. Details: docs/android.md.

const g = globalThis;
export const android = g.megacityAndroid ?? null;
export const isMobile = !!android || (!!g.location && new URLSearchParams(g.location.search).get('mobile') === '1');

if (isMobile && g.document) document.documentElement.classList.add('mobile');
