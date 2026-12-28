// Which build is this? The Android app (android/) shows the same page in a full-screen web view and
// adds window.megacityAndroid (MainActivity.java): version(), openExternal(url).
//
// isMobile switches the game to its mobile version: no plaza city (buildings, streets, cars, set
// pieces) and none of its files, squares open their stat card when tapped, and a phone layout.
// Open the browser version with ?mobile=1 to try it on a PC. Details: docs/android.md.

const g = globalThis;
export const android = g.megacityAndroid ?? null;
export const isMobile = !!android || (!!g.location && new URLSearchParams(g.location.search).get('mobile') === '1');

if (isMobile && g.document) document.documentElement.classList.add('mobile');
