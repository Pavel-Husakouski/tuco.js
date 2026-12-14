// Benchmark case registry: three groups (primitives, grammars, long grammars)
// plus scale and resource-limit cases.
//
// tuco's `or` memoizes per parser instance and input-string reference, so a
// repeated call with the same interned literal would replay the memo instead of
// parsing. Every case therefore parses a *fresh* input string (a real server
// sees a distinct request each time); `fresh` yields a new string per call.

import {
  all,
  anyChar,
  charOneOf,
  complete,
  formatFail,
  or,
  optional,
  rep0,
  rep1,
  word,
} from "@beeff/tuco";
import {
  abnfParser,
  abnfSource,
  binaryGrammar,
  calculator,
  csvGrammar,
  dateTimeOffsetGrammar,
  durationGrammar,
  guidGrammar,
  isoDuration,
  isoTimeOfDay,
  jsonGrammar,
  jsonPathGrammar,
  makeCalcExpr,
  makeCalcPow,
  makeCsv,
  makeDigits,
  makeFilterChain,
  makeJsonArray,
  makeJsonDeep,
  makeParens,
  makeQueryChain,
  numberGrammar,
  odataFilter,
  queryParser,
  recursiveGrammar,
  urlGrammar,
} from "./grammars";

import type { BenchCase } from "./harness";

// A fresh string each call, so the packrat memo does not carry over between
// measured iterations. `.slice()` always allocates a new string (unlike `s+""`).
const fresh = (s: string): string => s.slice();

// ---- primitive parsers (built once) ----
const digit = charOneOf("0123456789");
const digitRep = rep1(digit).map(function (x: any) {
  return x.join("");
});
const anyCharP = anyChar();
const wordAnd = word("and");
const longWord = "a".repeat(100);
const wordLong = word(longWord);
const or2 = or("a", "b");
const or10 = or("a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9");
const all5 = all("a", "b", "c", "d", "e");
const optionalX = optional("x");
const completeAbc = complete(word("abc"));
const rep0Digit = rep0(digit);

// One parser instance reused over many distinct inputs (memo Map churn).
const reuseInputs: string[] = [];
for (let i = 0; i < 1000; i++) reuseInputs.push("w" + i + " AND w" + (i + 1));
let reuseIndex = 0;

const durationFail = durationGrammar("'1D'");

export const cases: BenchCase[] = [
  // ---- primitives (no internal `or`, so a const input is fine) ----
  { group: "primitives", name: "word hit (short)", fn: () => wordAnd("and") },
  { group: "primitives", name: "word miss (early)", fn: () => wordAnd("xyz") },
  { group: "primitives", name: "word hit (100 chars)", fn: () => wordLong(longWord) },
  { group: "primitives", name: "anyChar", fn: () => anyCharP("x") },
  { group: "primitives", name: "charOneOf digit", fn: () => digit("5") },
  { group: "primitives", name: "rep1 digits (100)", fn: () => digitRep("0123456789".repeat(10)) },
  { group: "primitives", name: "rep1 digits (1000)", fn: () => digitRep("0123456789".repeat(100)) },
  { group: "primitives", name: "rep0 non-match", fn: () => rep0Digit("abc") },
  { group: "primitives", name: "or 2 (first hit)", fn: () => or2(fresh("a")) },
  { group: "primitives", name: "or 10 (last hit)", fn: () => or10(fresh("a9")) },
  { group: "primitives", name: "all 5 combinators", fn: () => all5("abcde") },
  { group: "primitives", name: "optional present", fn: () => optionalX("x") },
  { group: "primitives", name: "complete (word + eof)", fn: () => completeAbc("abc") },

  // ---- demo grammars ----
  { group: "grammars", name: "query single", fn: () => queryParser(fresh("x")) },
  { group: "grammars", name: "query big", fn: () => queryParser(fresh('bamboo OR (join AND ")quted test laenin,()!" bbq) AND "" OR ncx AND pgt')) },
  { group: "grammars", name: "query chain (50)", fn: () => queryParser(makeQueryChain(50)) },
  { group: "grammars", name: "query fail (dangling quote)", fn: () => queryParser(fresh('"test')) },
  { group: "grammars", name: "calculator small", fn: () => calculator(fresh("2-3-4")) },
  { group: "grammars", name: "calculator chain (300)", fn: () => calculator(makeCalcExpr(300)) },
  { group: "grammars", name: "calculator power (100)", fn: () => calculator(makeCalcPow(100)) },
  { group: "grammars", name: "calculator parens (40)", fn: () => calculator(makeParens(40)) },
  { group: "grammars", name: "duration bare", fn: () => durationGrammar(fresh("'P1D'")) },
  { group: "grammars", name: "duration prefixed", fn: () => durationGrammar(fresh("duration'-P2DT3H4M5.5S'")) },
  { group: "grammars", name: "duration fail", fn: () => durationGrammar(fresh("'1D'")) },
  { group: "grammars", name: "datetime Z + frac", fn: () => dateTimeOffsetGrammar(fresh("2004-10-15T12:30:15.5Z")) },
  { group: "grammars", name: "datetime fail (no tz)", fn: () => dateTimeOffsetGrammar(fresh("2004-10-15T12:30:15")) },
  { group: "grammars", name: "abnf full self-description", fn: () => abnfParser(fresh(abnfSource)) },
  { group: "grammars", name: "abnf small rule", fn: () => abnfParser(fresh("x = a / b\n")) },
  { group: "grammars", name: "number full", fn: () => numberGrammar(fresh("-012.12E-10")) },
  { group: "grammars", name: "guid full", fn: () => guidGrammar(fresh("12345678-1234-1234-1234-123456789012")) },
  { group: "grammars", name: "binary base64", fn: () => binaryGrammar(fresh("binary'QUJDRG8='")) },
  { group: "grammars", name: "recursive balanced", fn: () => recursiveGrammar(fresh("((())(()))(())()")) },

  // ---- long grammars ----
  { group: "long", name: "odata filter small", fn: () => odataFilter(fresh("Price gt 10")) },
  { group: "long", name: "odata filter medium", fn: () => odataFilter(fresh("Price gt 10 and Name eq 'x'")) },
  { group: "long", name: "odata filter chain (100)", fn: () => odataFilter(makeFilterChain(100)) },
  { group: "long", name: "odata filter nested", fn: () => odataFilter(fresh("not ( (A eq 1 or B eq 2) and (C ge 3) )")) },
  { group: "long", name: "odata filter functions", fn: () => odataFilter(fresh("startswith(tolower(Name),'a') and substringof('x',Title) and length(Tags) gt 2")) },
  { group: "long", name: "odata filter fail", fn: () => complete(odataFilter)(fresh("Price gt")) },
  { group: "long", name: "json small", fn: () => jsonGrammar(fresh('{"a":1,"b":[true,null,"x"]}')) },
  { group: "long", name: "json array (30)", fn: () => jsonGrammar(makeJsonArray(30)) },
  { group: "long", name: "json array (1200)", fn: () => jsonGrammar(makeJsonArray(1200)) },
  { group: "long", name: "json deep (100)", fn: () => jsonGrammar(makeJsonDeep(100)) },
  { group: "long", name: "jsonpath simple", fn: () => jsonPathGrammar(fresh("$.store.book[0].title")) },
  { group: "long", name: "jsonpath filter", fn: () => jsonPathGrammar(fresh("$.store.book[?(@.price < 10)].title")) },
  { group: "long", name: "url typical", fn: () => urlGrammar(fresh("https://user:pass@example.com:8080/a/b/c?q=1&x=2#frag")) },
  { group: "long", name: "url long path", fn: () => urlGrammar(fresh("https://example.com/" + "seg/".repeat(50) + "?a=1")) },
  { group: "long", name: "iso duration full", fn: () => isoDuration(fresh("P1Y2M3DT4H5M6.5S")) },
  { group: "long", name: "iso timeOfDay", fn: () => isoTimeOfDay(fresh("12:30:15.5")) },
  { group: "long", name: "iso dateTimeOffset full", fn: () => dateTimeOffsetGrammar(fresh("2004-10-15T12:30:15.5+05:00")) },
  { group: "long", name: "csv 100 rows", fn: () => csvGrammar(makeCsv(100, 5)) },
  { group: "long", name: "csv 1000 rows", fn: () => csvGrammar(makeCsv(1000, 5)) },

  // ---- scale ----
  { group: "scale", name: "digits 100B", fn: () => digitRep(makeDigits(100)) },
  { group: "scale", name: "digits 1KB", fn: () => digitRep(makeDigits(1000)) },
  { group: "scale", name: "digits 10KB", fn: () => digitRep(makeDigits(10000)) },
  { group: "scale", name: "digits 100KB", fn: () => digitRep(makeDigits(100000)) },
  { group: "scale", name: "query ~10KB (single word)", fn: () => queryParser("w".repeat(10000)) },
  { group: "scale", name: "json ~50KB", fn: () => jsonGrammar(makeJsonArray(1200)) },

  // ---- limits ----
  { group: "limits", name: "deep parens (40, ok)", fn: () => calculator(makeParens(40)) },
  { group: "limits", name: "deep parens (1200, limit)", fn: () => calculator(makeParens(1200)) },
  { group: "limits", name: "query chain (2000, limit)", fn: () => queryParser(makeQueryChain(2000)) },
  { group: "limits", name: "input >100k (limit)", fn: () => digitRep("x".repeat(100001)) },
  { group: "limits", name: "formatFail", fn: () => formatFail(durationFail as any, "'1D'") },
  {
    group: "limits",
    name: "parser reuse x1000",
    fn: () => {
      reuseIndex = (reuseIndex + 1) % reuseInputs.length;
      return queryParser(reuseInputs[reuseIndex]);
    },
  },
];
