// Self-contained benchmark grammars: faithful copies of the demo grammars from
// pckg.test/test/*.spec.ts (so the .spec files stay untouched) plus longer,
// realistic grammars (OData $filter, JSON, JSONPath, URL, full ISO-8601, CSV).
// Comments are written in English per project convention.

import {
  all,
  between,
  charExcept,
  charMeets,
  charOneOf,
  complete,
  defer,
  first,
  optional,
  or,
  Parser,
  rep0,
  rep1,
  second,
} from "@beeff/tuco";

const join = function (xs: any): string {
  return xs.join("");
};

// Recursive flatten used by the longer grammars, where a combinator may return
// a nested `[head, [tail...]]` shape that `join` would stringify with commas.
const flatten = function (x: any): string {
  if (x === null || x === undefined) return "";
  if (typeof x === "string") return x;
  if (Array.isArray(x)) return x.map(flatten).join("");
  return String(x);
};

// ---------------------------------------------------------------------------
// Demo grammar: query (copied from demo.query.spec.ts)
// ---------------------------------------------------------------------------

const queryToString = function (x: any) {
  if (typeof x === "string") return x;
  return x.join("");
};
const queryToWord = function (v: any) {
  return { kind: "word", value: queryToString(v) };
};
const queryToVerbatim = function (v: any) {
  return { kind: "verbatim", value: queryToString(v) };
};
const queryToOperator = function (v: any) {
  return { kind: v === null ? "AND" : v };
};
const queryToRightArg = function (v: any) {
  if (v === null) return v;
  const op = v[0];
  return { ...op, right: v[1] };
};
const queryToLeftArg = function (v: any) {
  if (v[1] === null) return v[0];
  const op = v[1];
  return { ...op, left: v[0] };
};

const querySpaceConst = "  ,;\n\r\t";
const querySpecialConst = '"()';

let queryShapedLogicImpl: Parser<any> = null!;
let queryLogicImpl: Parser<any> = null!;
let queryImpl: Parser<any> = null!;
const queryShapedLogic = defer(() => queryShapedLogicImpl);
const queryLogic = defer(() => queryLogicImpl);
const query = defer(() => queryImpl);

const querySpecial = rep1(charOneOf(querySpecialConst)).map(queryToString);
const querySpace = rep1(charOneOf(querySpaceConst));
const queryNonSpecial = rep1(
  charExcept(querySpaceConst + querySpecialConst),
).map(queryToString);
const querySingleWord = all(queryNonSpecial, rep0(querySpecial, queryNonSpecial)).map(
  queryToWord,
);
const queryVerbatim = between('"', rep0(charExcept('"')), '"').map(queryToVerbatim);
const queryShaped = or(between("(", query, ")"), queryVerbatim);
const queryOp0 = optional(first(or("AND", "OR"), optional(querySpace))).map(
  queryToOperator,
);
const queryOp1 = optional(first(or("AND", "OR"), querySpace)).map(queryToOperator);
const queryLogicRest = second(
  querySpace,
  optional(or(all(queryOp0, queryShapedLogic), all(queryOp1, queryLogic))),
).map(queryToRightArg);
queryShapedLogicImpl = all(queryShaped, optional(queryLogicRest)).map(queryToLeftArg);
queryLogicImpl = all(querySingleWord, optional(queryLogicRest)).map(queryToLeftArg);
queryImpl = between(
  optional(querySpace),
  optional(or(queryShapedLogic, queryLogic)),
  optional(querySpace),
);

const queryParser = complete(query);

// ---------------------------------------------------------------------------
// Demo grammar: calculator (copied from demo.calculator.spec.ts)
// ---------------------------------------------------------------------------

const calcNumber = rep1(charOneOf("0123456789")).map(function (x: any) {
  return parseInt(x.join(""), 10);
});
const calcIsLetter = function (c: string) {
  return /[a-zA-Z]/.test(c);
};
const calcIsIdentChar = function (c: string) {
  return /[a-zA-Z0-9]/.test(c);
};
const calcIdent = all(charMeets(calcIsLetter), rep0(charMeets(calcIsIdentChar))).map(
  function (v: any) {
    return v[0] + v[1].join("");
  },
);

let calcExprImpl: Parser<any> = null!;
const calcExpr = defer(() => calcExprImpl);
let calcAddImpl: Parser<any> = null!;
const calcAdd = defer(() => calcAddImpl);
let calcMulImpl: Parser<any> = null!;
const calcMul = defer(() => calcMulImpl);
let calcUnaryImpl: Parser<any> = null!;
const calcUnary = defer(() => calcUnaryImpl);
let calcPowerImpl: Parser<any> = null!;
const calcPower = defer(() => calcPowerImpl);
let calcAtomImpl: Parser<any> = null!;
const calcAtom = defer(() => calcAtomImpl);

calcAtomImpl = or(calcNumber, calcIdent, between("(", calcExpr, ")"));

const calcFoldl = function (v: any) {
  let acc = v[0];
  const pairs = v[1];
  for (let i = 0; i < pairs.length; i++) acc = [pairs[i][0], acc, pairs[i][1]];
  return acc;
};
const calcFoldr = function (v: any) {
  const pairs = v[1];
  if (pairs.length === 0) return v[0];
  let acc = pairs[pairs.length - 1][1];
  for (let i = pairs.length - 1; i >= 0; i--)
    acc = [pairs[i][0], i === 0 ? v[0] : pairs[i - 1][1], acc];
  return acc;
};

calcPowerImpl = all(calcAtom, rep0(all("^", calcAtom))).map(calcFoldr);
calcUnaryImpl = or(all("-", calcUnary), calcPower);
calcMulImpl = all(calcUnary, rep0(all(or("*", "/", "%"), calcUnary))).map(calcFoldl);
calcAddImpl = all(calcMul, rep0(all(or("+", "-"), calcMul))).map(calcFoldl);
calcExprImpl = calcAdd;

const calculator = calcExpr;

// ---------------------------------------------------------------------------
// Demo grammar: duration (copied from demo.duration.spec.ts)
// ---------------------------------------------------------------------------

const durDigit = charOneOf("0123456789");
const durDigits = rep1(durDigit).map(function (x: any) {
  return x.join("");
});
const durSign = or("+", "-");
const durDay = first(durDigits, "D");
const durHour = first(durDigits, "H");
const durMinute = first(durDigits, "M");
const durSeconds = all(durDigits, optional(all(".", durDigits)), "S").map(function (
  v: any,
) {
  return v[0] + (v[1] === null ? "" : "." + v[1][1]);
});
const durTime = second(
  "T",
  all(optional(durHour), optional(durMinute), optional(durSeconds)),
);
const durValue = all(
  optional(durSign),
  "P",
  optional(durDay),
  optional(durTime),
).map(function (v: any) {
  const t = v[3];
  return {
    sign: v[0],
    days: v[2],
    hours: t === null ? null : t[0],
    minutes: t === null ? null : t[1],
    seconds: t === null ? null : t[2],
  };
});
const duration = all(optional("duration"), "'", durValue, "'").map(function (v: any) {
  return v[2];
});
const durationGrammar = duration;

// ---------------------------------------------------------------------------
// Demo grammar: dateTimeOffset (copied from demo.datetime.spec.ts)
// ---------------------------------------------------------------------------

const dtDigit = charOneOf("0123456789");
const dtDigits = rep1(dtDigit).map(function (x: any) {
  return x.join("");
});
const dtSign = or("+", "-");
const dtOffset = or(
  "Z",
  all(dtSign, dtDigits, ":", dtDigits).map(function (v: any) {
    return { sign: v[0], hour: v[1], minute: v[3] };
  }),
);
const dtSecondsPart = all(":", dtDigits, optional(all(".", dtDigits))).map(function (
  v: any,
) {
  return { second: v[1], fractionalSeconds: v[2] === null ? null : v[2][1] };
});
const dateTimeOffset = all(
  dtDigits,
  "-",
  dtDigits,
  "-",
  dtDigits,
  "T",
  dtDigits,
  ":",
  dtDigits,
  optional(dtSecondsPart),
  dtOffset,
).map(function (v: any) {
  const s = v[9];
  return {
    year: v[0],
    month: v[2],
    day: v[4],
    hour: v[6],
    minute: v[8],
    second: s === null ? null : s.second,
    fractionalSeconds: s === null ? null : s.fractionalSeconds,
    offset: v[10],
  };
});
const dateTimeOffsetGrammar = dateTimeOffset;

// ---------------------------------------------------------------------------
// Demo grammar: numbers (copied from demo.numbers.spec.ts)
// ---------------------------------------------------------------------------

const numDigit = charOneOf("0123456789");
const numNat = rep1(numDigit).map(function (x: any) {
  return x.join("");
});
const numSign = optional(charOneOf("+-"));
const numFrac = optional(all(".", numNat)).map(function (x: any) {
  return x === null ? "" : x.join("");
});
const numExp = optional(all(charOneOf("eE"), numSign, numNat)).map(function (x: any) {
  return x === null ? "" : x.join("");
});
const number = all(numSign, numNat, numFrac, numExp).map(function (x: any) {
  return x.join("");
});
const numberGrammar = number;

// ---------------------------------------------------------------------------
// Demo grammar: guid (copied from demo.guid.spec.ts)
// ---------------------------------------------------------------------------

const guidHex = charOneOf("0123456789abcdefABCDEF");
const guidHexN = function (n: number): Parser<string> {
  const ps: Parser<string>[] = [];
  for (let i = 0; i < n; i++) ps.push(guidHex);
  return all(...ps).map(function (x: any) {
    return x.join("");
  });
};
const guidValue = all(
  guidHexN(8),
  "-",
  guidHexN(4),
  "-",
  guidHexN(4),
  "-",
  guidHexN(4),
  "-",
  guidHexN(12),
).map(function (v: any) {
  return v[0] + "-" + v[2] + "-" + v[4] + "-" + v[6] + "-" + v[8];
});
const guidGrammar = guidValue;

// ---------------------------------------------------------------------------
// Demo grammar: binary (copied from demo.binary.spec.ts)
// ---------------------------------------------------------------------------

const binChar = charOneOf(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
);
const binGroup4 = all(binChar, binChar, binChar, binChar).map(function (v: any) {
  return v.join("");
});
const binB16 = all(
  binChar,
  binChar,
  charOneOf("AEIMQUYcgkosw048"),
  optional("="),
).map(function (v: any) {
  return v[0] + v[1] + v[2] + (v[3] === null ? "" : "=");
});
const binB8 = all(binChar, charOneOf("AQgw"), optional("==")).map(function (v: any) {
  return v[0] + v[1] + (v[2] === null ? "" : "==");
});
const binValue = all(rep0(binGroup4), optional(or(binB16, binB8))).map(function (
  v: any,
) {
  return v[0].join("") + (v[1] === null ? "" : v[1]);
});
const binary = all("binary", "'", binValue, "'").map(function (v: any) {
  return v[2];
});
const binaryGrammar = binary;

// ---------------------------------------------------------------------------
// Demo grammar: recursive balanced parentheses (copied from demo.recursive.spec.ts)
// ---------------------------------------------------------------------------

const balanced = defer(() => balancedImpl);
const balancedImpl: Parser<any> = all(
  "(",
  optional(balanced),
  ")",
  optional(balanced),
);
const recursiveGrammar = balanced;

// ---------------------------------------------------------------------------
// Demo grammar: ABNF self-description (copied from demo.abnf.spec.ts)
// ---------------------------------------------------------------------------

const abnfSource = `
ALPHA          =  %x41-5A / %x61-7A   ; A-Z / a-z
BIT            =  "0" / "1"
CHAR           =  %x01-7F            ; any 7-bit US-ASCII character except NUL
CR             =  %x0D               ; carriage return
CRLF           =  CR LF              ; standard newline
CTL            =  %x00-1F / %x7F     ; control characters
DIGIT          =  %x30-39            ; 0-9
DQUOTE         =  %x22               ; " (double quote)
HEXDIG         =  DIGIT / "A" / "B" / "C" / "D" / "E" / "F"
HTAB           =  %x09               ; horizontal tab
LF             =  %x0A               ; linefeed
OCTET          =  %x00-FF            ; 8 bits of data
SP             =  %x20               ; space
VCHAR          =  %x21-7E            ; visible (printable) characters
WSP            =  SP / HTAB          ; whitespace: space or tab

rulelist       =  1*( rule / (*c-wsp c-nl) )

rule           =  rulename defined-as elements c-nl
               ; a rule continues if the next line starts with whitespace

rulename       =  ALPHA *(ALPHA / DIGIT / "-")

defined-as     =  *c-wsp ("=" / "=/") *c-wsp
               ; "=" — basic definition, "=/" — incremental alternative

elements       =  alternation *c-wsp

c-wsp          =  WSP / (c-nl WSP)   ; comment and/or whitespace

c-nl           =  comment / CRLF

comment        =  ";" *(WSP / VCHAR) CRLF

alternation    =  concatenation *(*c-wsp "/" *c-wsp concatenation)

concatenation  =  repetition *(1*c-wsp repetition)

repetition     =  [repeat] element

repeat         =  1*DIGIT / (*DIGIT "*" *DIGIT)
               ; 3 — exactly 3, *3 — 0..3, 1*3 — 1..3, * — 0..∞

element        =  rulename / group / option / char-val / num-val / prose-val

group          =  "(" *c-wsp alternation *c-wsp ")"

option         =  "[" *c-wsp alternation *c-wsp "]"   ; same as *1(...)

char-val       =  DQUOTE *(%x20-21 / %x23-7E) DQUOTE
               ; a string of SP and VCHAR without DQUOTE

num-val        =  "%" (bin-val / dec-val / hex-val)

bin-val        =  "b" 1*BIT [ 1*("." 1*BIT) / ("-" 1*BIT) ]

dec-val        =  "d" 1*DIGIT [ 1*("." 1*DIGIT) / ("-" 1*DIGIT) ]

hex-val        =  "x" 1*HEXDIG [ 1*("." 1*HEXDIG) / ("-" 1*HEXDIG) ]

prose-val      =  "<" *(%x20-3D / %x3F-7E) ">"
               ; prose description — last resort, in angle brackets
`;

const isAlpha = function (c: string) {
  return /[A-Za-z]/.test(c);
};
const isDigit = function (c: string) {
  return /[0-9]/.test(c);
};
const isHexdig = function (c: string) {
  return /[0-9A-Fa-f]/.test(c);
};

const ALPHA = charMeets(isAlpha, "ALPHA");
const DIGIT = charMeets(isDigit, "DIGIT");
const HEXDIG = charMeets(isHexdig, "HEXDIG");
const BIT = charOneOf("01");
const SP = " ";
const HTAB = "\t";
const WSP = or(SP, HTAB);
const LF = "\n";
const CRLF = or("\r\n", LF);
const DQUOTE = '"';

const comment = all(";", rep0(charExcept("\n")), CRLF);
const cNl = or(comment, CRLF);
const cWsp = or(WSP, all(cNl, WSP));

const BITS = rep1(BIT).map(join);
const DIGITS = rep1(DIGIT).map(join);
const HEXDIGITS = rep1(HEXDIG).map(join);

const rulename = all(ALPHA, rep0(or(ALPHA, DIGIT, "-"))).map(function (v) {
  return v[0] + v[1].join("");
});

const charVal = between(DQUOTE, rep0(charExcept('"\n')).map(join), DQUOTE).map(
  function (s) {
    return { kind: "char", value: s };
  },
);

const proseVal = between("<", rep0(charExcept(">\n")).map(join), ">").map(
  function (s) {
    return { kind: "prose", value: s };
  },
);

const numBody = (digits: Parser<string>) => {
  const range = second("-", digits);
  const seq = rep1(second(".", digits));
  return all(digits, optional(or(range, seq)));
};

const toNum = function (base: string) {
  return function (body: any) {
    const first = body[0],
      tail = body[1];
    let values,
      range = false;
    if (tail === null) values = [first];
    else if (typeof tail === "string") {
      values = [first, tail];
      range = true;
    } else values = [first].concat(tail);
    return { kind: "num", base: base, values: values, range: range };
  };
};

const numVal = second(
  "%",
  or(
    second("b", numBody(BITS)).map(toNum("b")),
    second("d", numBody(DIGITS)).map(toNum("d")),
    second("x", numBody(HEXDIGITS)).map(toNum("x")),
  ),
);

const definedAs = between(rep0(cWsp), or("=/", "="), rep0(cWsp));

let alternationImpl: Parser<any> = null!;
const alternation = defer(() => alternationImpl);
let concatenationImpl: Parser<any> = null!;
const concatenation = defer(() => concatenationImpl);
let repetitionImpl: Parser<any> = null!;
const repetition = defer(() => repetitionImpl);
let elementImpl: Parser<any> = null!;
const element = defer(() => elementImpl);
let groupImpl: Parser<any> = null!;
const group = defer(() => groupImpl);
let optionImpl: Parser<any> = null!;
const option = defer(() => optionImpl);

const repeat = or(
  all(rep0(DIGIT), "*", rep0(DIGIT)).map(function (v) {
    return {
      min: v[0].length === 0 ? 0 : parseInt(v[0].join(""), 10),
      max: v[2].length === 0 ? Infinity : parseInt(v[2].join(""), 10),
    };
  }),
  DIGITS.map(function (s) {
    const n = parseInt(s, 10);
    return { min: n, max: n };
  }),
);

groupImpl = between(
  first("(", rep0(cWsp)),
  alternation,
  second(rep0(cWsp), ")"),
).map(function (alt) {
  return { kind: "group", alt: alt };
});

optionImpl = between(
  first("[", rep0(cWsp)),
  alternation,
  second(rep0(cWsp), "]"),
).map(function (alt) {
  return { kind: "option", alt: alt };
});

elementImpl = or(
  rulename.map(function (n) {
    return { kind: "rulename", name: n };
  }),
  group,
  option,
  charVal,
  numVal,
  proseVal,
);

repetitionImpl = all(optional(repeat), element).map(function (v) {
  return { repeat: v[0], el: v[1] };
});

concatenationImpl = all(
  repetition,
  rep0(second(rep1(cWsp), repetition)),
).map(function (v) {
  return [v[0]].concat(v[1]);
});

alternationImpl = all(
  concatenation,
  rep0(second(between(rep0(cWsp), "/", rep0(cWsp)), concatenation)),
).map(function (v) {
  return [v[0]].concat(v[1]);
});

const rule = all(rulename, definedAs, alternation, rep0(cWsp), cNl).map(
  function (v) {
    return { name: v[0], op: v[1], alt: v[2] };
  },
);

const blankLine = second(rep0(cWsp), cNl).map(function () {
  return null;
});
const rulelist = first(rep1(or(rule, blankLine)), rep0(cWsp)).map(function (xs) {
  return xs.filter(function (x) {
    return x !== null;
  });
});

const abnfParser = rulelist;

// ---------------------------------------------------------------------------
// Long grammar: OData $filter (simplified subset for benching)
// ---------------------------------------------------------------------------

const fIdentStart = charMeets(function (c: string) {
  return /[A-Za-z_]/.test(c);
}, "identifier");
const fIdentChar = charMeets(function (c: string) {
  return /[A-Za-z0-9_]/.test(c);
}, "identifier");
const fIdent = all(fIdentStart, rep0(fIdentChar)).map(flatten);
const fWs = rep0(charOneOf(" \t"));

const fString = between("'", rep0(or("''", charExcept("'"))).map(join), "'");
const fBool = or("true", "false");
const fNull = "null";
const fDate = all(dtDigits, "-", dtDigits, "-", dtDigits).map(flatten);
const fEnum = all(fIdent, between("'", rep0(charExcept("'")).map(join), "'"));

let fExprImpl: Parser<any> = null!;
const fExpr = defer(() => fExprImpl);

const fCall = all(
  fIdent,
  "(",
  optional(first(fExpr, rep0(second(first(",", fWs), fExpr)))),
  ")",
);
const fMember = all(fIdent, rep0(second("/", fIdent)));

const fPrimary = or(
  fString,
  dateTimeOffset,
  duration,
  guidValue,
  fDate,
  number,
  fBool,
  fNull,
  fCall,
  fEnum,
  fMember,
  between("(", first(fWs, fExpr), second(fWs, ")")),
);

let fUnaryImpl: Parser<any> = null!;
const fUnary = defer(() => fUnaryImpl);

const fMul = all(
  fUnary,
  rep0(all(second(fWs, or("mul", "div", "mod")), second(fWs, fUnary))),
);
const fAdd = all(
  fMul,
  rep0(all(second(fWs, or("add", "sub")), second(fWs, fMul))),
);
const fCmpOp = or("eq", "ne", "gt", "ge", "lt", "le", "in", "has");
const fCmp = all(fAdd, optional(all(first(fWs, fCmpOp), second(fWs, fAdd))));

let fNotImpl: Parser<any> = null!;
const fNot = defer(() => fNotImpl);

const fAnd = all(fNot, rep0(second(first(fWs, "and"), second(fWs, fNot))));
const fOr = all(fAnd, rep0(second(first(fWs, "or"), second(fWs, fAnd))));

fUnaryImpl = or(all("-", fUnary), fPrimary);
fNotImpl = or(all("not", fWs, fNot), fCmp);
fExprImpl = fOr;

const odataFilter = fOr;

// ---------------------------------------------------------------------------
// Long grammar: JSON (RFC 8259)
// ---------------------------------------------------------------------------

const jsonWs = rep0(charOneOf(" \t\r\n"));
const jsonHex = charOneOf("0123456789abcdefABCDEF");
const jsonHex4 = all(jsonHex, jsonHex, jsonHex, jsonHex).map(flatten);
const jsonEscape = all("\\", or('"', "\\", "/", "b", "f", "n", "r", "t")).map(
  flatten,
);
const jsonUnicode = all("\\", "u", jsonHex4).map(flatten);
const jsonStrChar = or(jsonEscape, jsonUnicode, charExcept('"\\'));
const jsonString = between('"', rep0(jsonStrChar).map(join), '"');

const jsonDigit = charOneOf("0123456789");
const jsonInt = or(
  "0",
  all(charOneOf("123456789"), rep0(jsonDigit)).map(flatten),
);
const jsonFrac = all(".", rep1(jsonDigit)).map(flatten);
const jsonExp = all(or("e", "E"), optional(or("+", "-")), rep1(jsonDigit)).map(
  flatten,
);
const jsonNumber = all(
  optional("-"),
  jsonInt,
  optional(jsonFrac),
  optional(jsonExp),
).map(flatten);
const jsonBool = or("true", "false");
const jsonNull = "null";

let jsonValueImpl: Parser<any> = null!;
const jsonValue = defer(() => jsonValueImpl);

const jsonArray = between(
  first("[", jsonWs),
  optional(first(jsonValue, rep0(second(first(",", jsonWs), jsonValue)))),
  second(jsonWs, "]"),
);
const jsonPair = all(jsonString, first(jsonWs, ":"), jsonValue);
const jsonObject = between(
  first("{", jsonWs),
  optional(first(jsonPair, rep0(second(first(",", jsonWs), jsonPair)))),
  second(jsonWs, "}"),
);

jsonValueImpl = or(jsonString, jsonNumber, jsonBool, jsonNull, jsonArray, jsonObject);

const jsonGrammar = first(jsonWs, first(jsonValue, jsonWs));

// ---------------------------------------------------------------------------
// Long grammar: JSONPath (subset)
// ---------------------------------------------------------------------------

const jpIdentStart = charMeets(function (c: string) {
  return /[A-Za-z_]/.test(c);
}, "identifier");
const jpIdentChar = charMeets(function (c: string) {
  return /[A-Za-z0-9_]/.test(c);
}, "identifier");
const jpIdent = all(jpIdentStart, rep0(jpIdentChar)).map(flatten);
const jpNum = rep1(charOneOf("0123456789")).map(join);
const jpQuoted = between("'", rep0(charExcept("'")).map(join), "'");
const jpDot = all(".", jpIdent);
const jpRecursive = all("..", jpIdent);
const jpIndex = between("[", jpNum, "]");
const jpWild = between("[", "*", "]");
const jpQuotedSeg = between("[", jpQuoted, "]");

let jpCondImpl: Parser<any> = null!;
const jpCond = defer(() => jpCondImpl);

const jpWs = rep0(charOneOf(" \t"));
const jpAt = all("@", rep0(or(jpDot, jpIndex, jpQuotedSeg)));
const jpCmpOp = or("<=", ">=", "==", "!=", "<", ">");
const jpPrimary = or(jpAt, jpQuoted, jpNum, between("(", jpCond, ")"));
const jpComparison = all(jpPrimary, optional(all(jpWs, jpCmpOp, jpWs, jpPrimary)));
jpCondImpl = all(jpComparison, rep0(all(jpWs, or("and", "or"), jpWs, jpComparison)));

const jpFilter = between("[?(", jpCond, ")]");
const jpSegment = or(jpFilter, jpDot, jpRecursive, jpIndex, jpQuotedSeg, jpWild);
const jsonPath = all("$", rep0(jpSegment));
const jsonPathGrammar = jsonPath;

// ---------------------------------------------------------------------------
// Long grammar: URL/URI (RFC 3986 subset)
// ---------------------------------------------------------------------------

const urlAlpha = charMeets(function (c: string) {
  return /[A-Za-z]/.test(c);
}, "alpha");
const urlDigit = charOneOf("0123456789");
const urlPct = all("%", charOneOf("0123456789abcdefABCDEF"), charOneOf("0123456789abcdefABCDEF")).map(flatten);
const urlUnreserved = or(urlAlpha, urlDigit, "-", ".", "_", "~");
const urlSubDelim = charOneOf("!$&'()*+,;=");
const urlPchar = or(urlUnreserved, urlPct, urlSubDelim, ":", "@");
const urlScheme = all(urlAlpha, rep0(or(urlAlpha, urlDigit, "+", "-", "."))).map(
  flatten,
);
const urlUserinfo = rep0(or(urlUnreserved, urlPct, urlSubDelim, ":")).map(join);
const urlHost = rep1(or(urlUnreserved, urlPct, urlSubDelim)).map(join);
const urlPort = rep1(urlDigit).map(join);
const urlAuthority = all(
  optional(all(urlUserinfo, "@")),
  urlHost,
  optional(all(":", urlPort)),
);
const urlSegment = rep0(urlPchar).map(join);
const urlPath = rep0(all("/", urlSegment));
const urlQuery = rep0(or(urlPchar, "/", "?")).map(join);
const urlFragment = rep0(or(urlPchar, "/", "?")).map(join);
const url = all(
  urlScheme,
  ":",
  optional(all("//", urlAuthority, urlPath)),
  optional(all("?", urlQuery)),
  optional(all("#", urlFragment)),
);
const urlGrammar = url;

// ---------------------------------------------------------------------------
// Long grammar: full ISO-8601 duration / timeOfDay
// ---------------------------------------------------------------------------

const isoNum = rep1(charOneOf("0123456789")).map(join);
const isoSign = optional(or("+", "-"));
const isoYears = first(isoNum, "Y");
const isoMonths = first(isoNum, "M");
const isoDays = first(isoNum, "D");
const isoHours = first(isoNum, "H");
const isoMinutes = first(isoNum, "M");
const isoSeconds = all(isoNum, optional(all(".", isoNum)), "S").map(function (v: any) {
  return v[0] + (v[1] === null ? "" : "." + v[1][1]);
});
const isoTime = second(
  "T",
  all(optional(isoHours), optional(isoMinutes), optional(isoSeconds)),
);
const isoDuration = all(
  isoSign,
  "P",
  optional(isoYears),
  optional(isoMonths),
  optional(isoDays),
  optional(isoTime),
);
const isoTimeOfDay = all(
  isoNum,
  ":",
  isoNum,
  ":",
  isoNum,
  optional(all(".", isoNum)),
);

// ---------------------------------------------------------------------------
// Long grammar: CSV (RFC 4180)
// ---------------------------------------------------------------------------

const csvChar = charExcept(',"\r\n');
const csvQuoted = between(
  '"',
  rep0(or(all('"', '"'), charExcept('"'))).map(join),
  '"',
);
const csvField = or(csvQuoted, rep0(csvChar).map(join));
const csvRow = all(csvField, rep0(second(",", csvField)));
const csvFile = all(csvRow, rep0(second(or("\r\n", "\n"), csvRow)));
const csvGrammar = csvFile;

// ---------------------------------------------------------------------------
// Input generators
// ---------------------------------------------------------------------------

export const makeQueryChain = function (n: number): string {
  const words: string[] = [];
  for (let i = 0; i < n; i++) words.push("w" + i);
  return words.join(" AND ");
};

export const makeCalcExpr = function (n: number): string {
  const terms: string[] = [];
  for (let i = 0; i < n; i++) terms.push(String((i % 9) + 1));
  return terms.join("+");
};

export const makeCalcPow = function (n: number): string {
  const terms: string[] = [];
  for (let i = 0; i < n; i++) terms.push(String((i % 9) + 1));
  return terms.join("^");
};

export const makeFilterChain = function (n: number): string {
  const preds: string[] = [];
  for (let i = 0; i < n; i++) preds.push("p" + i + " gt " + i);
  return preds.join(" and ");
};

export const makeParens = function (depth: number): string {
  return "(".repeat(depth) + "1" + ")".repeat(depth);
};

export const makeJsonDeep = function (depth: number): string {
  return "[".repeat(depth) + "0" + "]".repeat(depth);
};

export const makeJsonArray = function (n: number): string {
  const items: string[] = [];
  for (let i = 0; i < n; i++)
    items.push(
      '{"id":' + i + ',"name":"user' + i + '","active":' + (i % 2 === 0) + "}",
    );
  return "[" + items.join(",") + "]";
};

export const makeCsv = function (rows: number, cols: number): string {
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const fields: string[] = [];
    for (let c = 0; c < cols; c++) {
      fields.push(c % 3 === 0 ? '"v' + r + "," + c + '"' : "v" + r + "_" + c);
    }
    lines.push(fields.join(","));
  }
  return lines.join("\n");
};

export const makeDigits = function (n: number): string {
  return "0123456789".repeat(Math.ceil(n / 10)).slice(0, n);
};

export {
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
  numberGrammar,
  odataFilter,
  queryParser,
  recursiveGrammar,
  urlGrammar,
};
