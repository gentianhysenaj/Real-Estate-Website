/* Client book: phone numbers, always shown and saved as (416) 555 - 0123.
   format(s)  a phone box: any way of typing a Canadian or US number, with an extension if there is one
   inText(s)  numbers inside a longer text, such as "Jane Lee, 416-555-0123"
   typing(s)  the number so far, while it's being typed
   digits(s)  only the digits, with the country code, for Call, Text and matching
   Numbers from other countries, and anything that isn't a full number, are left as typed. */
(function (root) {
"use strict";
const HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g; // invisible marks that come along when copying from a phone's contacts
const EXT = /[\s,;]*(?:extension|ext\.?|x|#)\s*(\d{1,6})\s*$/i;
const show = d => "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + " - " + d.slice(6);
// Ten digits in a row inside a note could be any reference number, so there it has to start with an Ontario or toll-free area code.
const LOCAL = /^(226|249|289|343|365|382|416|437|519|548|613|647|683|705|742|753|807|905|942|800|833|844|855|866|877|888)/;
const IN_TEXT = /(^|[^\w@/=+.$-])((?:\+?1[ \u00a0.-]*)?\(?([2-9]\d{2})\)?[ \u00a0.-]*(\d{3})[ \u00a0.\u2013-]*(\d{4}))(?![\w@]|[.-]\d)/g;

function inText(s) {
  return String(s || "").replace(IN_TEXT, (all, before, num, a, b, c, at, text) => {
    if (/\+\d{1,3}[\s.-]*$/.test(text.slice(0, at) + before)) return all; // the end of a number from another country
    if (/^\d+$/.test(num) && !LOCAL.test(a)) return all;
    return before + show(a + b + c);
  });
}
function format(s) {
  const t = String(s || "").replace(HIDDEN, "").trim(), x = t.match(EXT), main = x ? t.slice(0, x.index) : t;
  if (!/^[\d\s().+\u2013-]+$/.test(main)) return inText(t);
  if (/^\+(?!\s*1)/.test(main)) return t;
  let d = main.replace(/\D/g, ""); if (d.length === 11 && d[0] === "1") d = d.slice(1);
  const ext = x ? " ext. " + x[1] : "";
  if (d.length === 10 && d[0] > "1") return show(d) + ext;
  if (d.length === 7 && d[0] > "1") return d.slice(0, 3) + " - " + d.slice(3) + ext; // no area code given
  return t;
}
function typing(s) {
  if (!/^[\d\s().+-]*$/.test(s) || /^\s*\+(?!\s*1)/.test(s)) return s;
  let d = s.replace(/\D/g, ""); if (d[0] === "1") d = d.slice(1);
  if (!d || d[0] < "2" || d.length > 10 || s.startsWith(show(d.padEnd(10, "x")))) return s;
  return d.length < 3 ? "(" + d : d.length < 6 ? "(" + d.slice(0, 3) + ") " + d.slice(3) : show(d);
}
function digits(s) { let d = String(s || "").replace(EXT, "").replace(/\D/g, ""); if (d.length === 10) d = "1" + d; return d; }
root.CRMPhone = { format, inText, typing, digits };
})(typeof window === "undefined" ? globalThis : window);
