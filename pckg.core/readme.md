In memories of Tuco Benedicto Pacifico Juan Maria Ramirez and Eli Herschel Wallach

![Eli Wallach](https://raw.githubusercontent.com/Pavel-Husakouski/tuco.js/master/img/eli_wallach.jpg "Tuco Benedicto Pacifico Juan Maria Ramirez and Eli Herschel Wallach")

# tuco

Minimalist parser-combinator library for small query and data-format grammars, written in TypeScript: source lives in `src/`, compiled to `lib/`.

- **ESM-only.** The package has `"type": "module"` and exposes only ESM entry points, so use `import`, not `require()`. Node.js >= 20.19 is required.
- **`rep0` returns `[]` for zero matches**, never `null`. The only combinators that produce `null` are `optional` (when its input does not match) and `eof` (on success).

## Install

```sh
npm install @beeff/tuco
```

## Quick start

A parser is a function that takes an input string and returns a result: either a success `{ value, rest }` or a failure `{ failed: true, pos, expected }`. Building a parser and running it are separate steps: combinator calls build the parser, and calling the result with a string runs it.

As a first example, this grammar parses a signed integer or decimal number such as `-12.5` into a JavaScript `number`:

```ts
import { all, charOneOf, complete, optional, rep1 } from "@beeff/tuco";

// digits = digit { digit }
const digits = rep1(charOneOf("0123456789")).map(function (ds) {
  return ds.join("");
});

// fraction = ["." digits]
const fraction = optional(all(".", digits)).map(function (part) {
  return part === null ? "" : "." + part[1];
});

// number = ["+" | "-"] digits fraction
const number = all(optional(charOneOf("+-")), digits, fraction).map(
  function (parts) {
    return Number((parts[0] ?? "") + parts[1] + parts[2]);
  },
);

// complete requires the whole input to be consumed
const parseNumber = complete(number);

parseNumber("-12.5"); // { value: -12.5, rest: "" }
parseNumber("42"); // { value: 42, rest: "" }
parseNumber("12px"); // { failed: true, pos: 2, expected: ["end of input"], line: 1, column: 3 }
```

### How it works

- `charOneOf("0123456789")` matches a single digit.
- `rep1(...)` repeats its parser one or more times and returns an array of matched values, so `rep1(charOneOf("0123456789"))` on `"123"` gives `["1", "2", "3"]`. The `.map(...)` call joins the characters into `"123"`. If no digit is found, `rep1` fails.
- `optional(all(".", digits))` parses an optional fraction. `all(".", digits)` returns `[".", "12"]`, while `optional` returns `null` when there is no dot. The projection turns both cases into a string: `""` or `".12"`.
- `all(optional(charOneOf("+-")), digits, fraction)` assembles the three parts into one array. For `"-12.5"` the value is `["-", "12", ".5"]`; for `"42"` it is `[null, "42", ""]`. The final `.map` concatenates the parts (`?? ""` replaces the `null` sign) and converts the result to a number with `Number(...)`.
- `complete(number)` runs `number` and then requires the end of input. Without `complete`, `number("12px")` would succeed with `{ value: 12, rest: "px" }`. With `complete`, the trailing `"px"` makes the whole parse fail at `pos: 2`, where the end of input was expected.

A successful result carries the parsed `value` and any unconsumed `rest`. A failure carries `pos` (0-based offset where parsing stopped), `expected` (what could have been matched there), and 1-based `line` and `column` added at the public boundary. A parser can be built once and called with any number of inputs.

## Core concepts

### Parser model

```ts
type Success<T> = { value: T; rest: string };
type Fail = {
  failed: true;
  pos: number;
  expected: string[];
  limit?: boolean;
  line?: number;
  column?: number;
};
type Result<T> = Success<T> | Fail;

interface Parser<T> {
  (input: string | null): Result<T>;
  readonly name: string;
  map<U>(projection: (value: T) => U): Parser<U>;
  named(name: string): Parser<T>;
}

type Combinator = string | Parser<unknown>;
```

- A parser value is reusable: build it once and call it with different input strings.
- On success a parser consumes a prefix of the input and returns the parsed `value` and the remaining `rest`.
- On failure it returns `failed: true`, the position where parsing stopped (`pos`), and the list of expected items (`expected`). At the public boundary failures also carry a 1-based `line` and `column`.
- `null` input is treated as the empty string.
- Every parser has `.map(projection)`, which transforms a successful value and leaves a failure untouched:

```ts
import { all, word } from "@beeff/tuco";

const keyValue = all(word("key"), word("value")).map(function (values) {
  return values.join("=");
});

keyValue("keyvalue rest");
// { value: "key=value", rest: " rest" }
```

Here `all` produces `["key", "value"]` and leaves `" rest"` unconsumed; `.map` transforms that array into `"key=value"`. The failure, if any, would pass through `.map` unchanged.

### Naming parsers for debugging

Use `.named(name)` to give a parser a function name you can inspect in a debugger.
`name` must be a non-empty string. Each call returns a new parser with its own name. Parsed values and failure diagnostics stay the same.
The name belongs to that parser instance: it is not carried across `.map()` or combinators that wrap the parser.

```ts
import { charIs } from "@beeff/tuco";

const underscore = charIs("_").named("underscore");
const trail = underscore.named("trail");

underscore.name; // "underscore"
trail.name; // "trail"
trail("_x"); // { value: "_", rest: "x" }
```

### Reading a grammar

Each combinator mirrors a piece of a grammar, and a grammar is built by composing them:

| Grammar idea            | Combinator                     |
| ----------------------- | ------------------------------ |
| `"foo"`                 | `word("foo")` or `"foo"`       |
| `a b c` in sequence     | `all(a, b, c)`                 |
| `a` followed by `b`     | `first(a, b)` / `second(a, b)` |
| `a` between `b` and `c` | `between(b, a, c)`             |
| `a` or `b`              | `or(a, b)`                     |
| one or more `a`         | `rep1(a)`                      |
| zero or more `a`        | `rep0(a)`                      |
| optional `a`            | `optional(a)`                  |
| recursive rule          | `defer(() => rule)`            |
| end of input            | `eof()` / `complete(parser)`   |

A string inside the table means a literal parser: `all("let", " ", identifier)` is shorthand for `all(word("let"), word(" "), identifier)`.

### Value shapes at a glance

The value depends on how many combinators are passed:

- `all(a, b, ...)` always returns an array of values.
- `optional(a)` returns the scalar value of `a`, or `null`; `optional(a, b)` returns the array `[valueA, valueB]`, or `null`. This asymmetry is deliberate.
- `rep1(a)` and `rep0(a)` return a flat array `[va, va, ...]`; `rep1(a, b)` and `rep0(a, b)` return a list of arrays `[[va, vb], ...]`.
- `rep1` fails when it matches nothing; `rep0` succeeds with `[]`.
- `or`, `first`, `second`, `between`, `word`, the character parsers, `defer`, and `complete` return a single value (whatever the selected inner parser produced), without an extra wrapper array.
- `eof` returns `null`.

### Error reporting

Failures carry `pos`, `line`, `column`, and `expected`. `formatFail(fail, input)` renders them as an excerpt with a caret:

```ts
import { complete, formatFail, or } from "@beeff/tuco";

const input = "tru";
const boolean = complete(or("true", "false"));
const result = boolean(input);

if ("failed" in result) {
  console.log(formatFail(result, input));
}
// expected "e" at line 1, column 4
// 1 | tru
//   |    ^
```

Check `"failed" in result` to narrow `Result<T>` to `Fail` before reading failure fields.

## Common use cases

The following examples are small, self-contained grammars for familiar formats.

### Identifiers

An identifier starts with a letter or underscore and continues with letters, digits, or underscores:

```ts
import { all, charMeets, rep0 } from "@beeff/tuco";

const letter = charMeets(function (ch: string) {
  return /[a-zA-Z_]/.test(ch);
}, "letter");

const identChar = charMeets(function (ch: string) {
  return /[a-zA-Z0-9_]/.test(ch);
}, "identifier character");

// identifier = letter { identChar }
const identifier = all(letter, rep0(identChar)).map(function (parts) {
  return parts[0] + parts[1].join("");
});

identifier("count2 + 1"); // { value: "count2", rest: " + 1" }
```

`charMeets` matches one character satisfying a predicate; its second argument is the label reported in `expected` on failure. `all(letter, rep0(identChar))` returns `[firstCharacter, [...rest]]`, and the projection joins both pieces into a single string. Because `identifier` is not wrapped in `complete`, it stops before the space and leaves `" + 1"` in `rest`.

### Quoted strings

A double-quoted string with backslash escapes:

```ts
import {
  anyChar,
  between,
  charExcept,
  charIs,
  complete,
  or,
  rep0,
  second,
} from "@beeff/tuco";

// escaped = "\" anyChar
const escaped = second(charIs("\\"), anyChar());

// string = '"' { escaped | charExcept('"') } '"'
const quoted = between(
  charIs('"'),
  rep0(or(escaped, charExcept('"'))),
  charIs('"'),
).map(function (chars) {
  return chars.join("");
});

const parseQuoted = complete(quoted);

parseQuoted('"hello \\"world\\""');
// { value: 'hello "world"', rest: "" }
```

`second(charIs("\\"), anyChar())` consumes a backslash and the next character, returning only that next character. `or(escaped, charExcept('"'))` tries an escape first and otherwise accepts any character except the closing quote, and `rep0(...)` repeats that choice until the closing quote is reached. `between` consumes the outer quotes and returns the array of inner characters from `rep0`; the projection joins them into one string. This simple version drops the backslash and returns the escaped character literally — add a lookup in `.map` if you want sequences such as `\n` to become control characters.

### Bracketed lists

`[1,-2,3.5]` parsed into `number[]` using `number` from [Quick start](#quick-start):

```ts
import { between, charIs, complete, optional, rep0, second } from "@beeff/tuco";

// list = "[" [number {"," number}] "]"
const list = between(
  charIs("["),
  optional(all(number, rep0(second(charIs(","), number)))),
  charIs("]"),
).map(function (parts) {
  return parts === null ? [] : [parts[0]].concat(parts[1]);
});

const parseList = complete(list);

parseList("[1,-2,3.5]"); // { value: [1, -2, 3.5], rest: "" }
parseList("[]"); // { value: [], rest: "" }
```

`between(charIs("["), ..., charIs("]"))` consumes the brackets and returns the result of the middle parser. Inside, `optional(...)` allows an empty list. `second(charIs(","), number)` consumes a comma and returns only the following number, so `rep0` yields the rest of the numbers as an array. `all(number, rep0(...))` returns `[firstNumber, [...restNumbers]]`, which the projection turns into one flat array (or `[]` for an empty list). This grammar expects no spaces around commas; wrap the comma and brackets with `rep0(charIs(" "))` if you need them.

### Key/value config lines

A line such as `port = 8080`, parsed into `{ key, value }` using `identifier` from [Identifiers](#identifiers):

```ts
import {
  all,
  charExcept,
  charIs,
  complete,
  rep1,
  rep0,
  second,
} from "@beeff/tuco";

const spaces = rep0(charIs(" "));

// token = one or more non-whitespace characters
const token = rep1(charExcept(" \t\r\n")).map(function (chars) {
  return chars.join("");
});

// line = identifier spaces "=" spaces token
const assignment = all(
  identifier,
  second(spaces, charIs("=")),
  second(spaces, token),
).map(function (parts) {
  return { key: parts[0], value: parts[2] };
});

const parseAssignment = complete(assignment);

parseAssignment("port = 8080");
// { value: { key: "port", value: "8080" }, rest: "" }
```

`spaces` matches zero or more spaces, and `token` reads one or more non-whitespace characters and joins them into a string. In `second(spaces, charIs("="))`, `second` consumes the leading spaces and the `=` and returns the `=`; in `second(spaces, token)` it consumes the spaces after `=` and returns the value. `all(...)` therefore yields `[key, "=", value]`, and the projection keeps only the key and value.

Swap `token` for `number` from [Quick start](#quick-start) to parse numeric values, or wrap the assignment in `rep0`/`rep1` to read several lines.

### Arithmetic expressions (recursion)

A recursive expression grammar with precedence (`*` binds tighter than `+`/`-`) that evaluates directly to a number. `defer` delays the recursive reference until parse time:

```ts
import {
  all,
  between,
  charIs,
  charOneOf,
  complete,
  defer,
  or,
  rep0,
  rep1,
  type Parser,
} from "@beeff/tuco";

const integer = rep1(charOneOf("0123456789")).map(function (digits) {
  return Number(digits.join(""));
});

let exprImpl: Parser<number> = null!;
const expr = defer(() => exprImpl);

// atom = integer | "(" expr ")"
const atom = or(integer, between(charIs("("), expr, charIs(")")));

// product = atom { "*" atom }
const product = all(atom, rep0(all(charIs("*"), atom))).map(function (parts) {
  return parts[1].reduce(function (acc, pair) {
    return acc * pair[1];
  }, parts[0]);
});

// sum = product { ("+" | "-") product }
const sum = all(product, rep0(all(charOneOf("+-"), product))).map(
  function (parts) {
    return parts[1].reduce(function (acc, pair) {
      return pair[0] === "+" ? acc + pair[1] : acc - pair[1];
    }, parts[0]);
  },
);

exprImpl = sum;

const parseExpression = complete(expr);

parseExpression("2+3*4"); // { value: 14, rest: "" }
parseExpression("(2+3)*4"); // { value: 20, rest: "" }
parseExpression("(2+*3)");
// { failed: true, pos: 3, expected: ['one of "0123456789"', '"("'], line: 1, column: 4 }
```

The grammar is split into layers to encode precedence: `sum` parses addition and subtraction of `product`s, `product` parses multiplication of `atom`s, and `atom` is either an integer or a parenthesised `expr`. Because `expr` refers to itself through `atom`, it is declared with `defer` before the rule it points to is assigned.

`all(product, rep0(all(charOneOf("+-"), product)))` returns `[leftOperand, [[operator, rightOperand], ...]]`, and the `reduce` in `.map` folds those pairs left to right into a single number; `product` does the same for `*`. In the failing example, after the `+` the parser is back at `atom` and reports both alternatives it expected there: a digit or an opening parenthesis.

## API reference

All functions below are named exports of `@beeff/tuco`; the 17 parser constructors also form the default export. The types `Cursor`, `Fail`, `Success`, `Result`, `Parser`, `Combinator`, `ValueOf`, `ValuesOf`, `ScalarOrTuple`, and `RepValue` are also exported, along with the constants `MAX_INPUT_LENGTH`, `MAX_PARSE_STEPS`, `MAX_PARSE_DEPTH`, and `formatFail`.

Failure results shown below include `line` and `column`, which the public boundary adds to every failure.

### Character parsers

#### `charIs(chr)`

Signature: `charIs(chr: string): Parser<string>`

Matches exactly the single character `chr` and returns it as a string. `chr` must be one UTF-16 code unit, otherwise construction throws.

```ts
const parser = charIs("a");

parser("abc"); // { value: "a", rest: "bc" }
parser("xbc");
// { failed: true, pos: 0, expected: ['"a"'], line: 1, column: 1 }
```

#### `charOneOf(chars)`

Signature: `charOneOf(chars: string): Parser<string>`

Matches one character present in `chars` and returns it.

```ts
const parser = charOneOf("xyz");

parser("yabc"); // { value: "y", rest: "abc" }
parser("123");
// { failed: true, pos: 0, expected: ['one of "xyz"'], line: 1, column: 1 }
```

#### `charExcept(chars)`

Signature: `charExcept(chars: string): Parser<string>`

Matches one character not present in `chars` and returns it.

```ts
const parser = charExcept("xyz");

parser("abc"); // { value: "a", rest: "bc" }
parser("xyz");
// { failed: true, pos: 0, expected: ['char except "xyz"'], line: 1, column: 1 }
```

#### `charMeets(predicate, expected?)`

Signature: `charMeets(predicate: (ch: string) => boolean, expected?: string): Parser<string>`

Matches one character satisfying `predicate` and returns it. The optional `expected` names the parser in error results; it defaults to `"char matching predicate"` for a rejected character and `"any character"` when no character is available.

```ts
const digit = charMeets(function (ch: string) {
  return ch >= "0" && ch <= "9";
}, "digit");

digit("42x"); // { value: "4", rest: "2x" }
digit("x42"); // { failed: true, pos: 0, expected: ["digit"], line: 1, column: 1 }
```

#### `anyChar()`

Signature: `anyChar(): Parser<string>`

Matches any single character and returns it.

```ts
const parser = anyChar();

parser("abc"); // { value: "a", rest: "bc" }
parser("");
// { failed: true, pos: 0, expected: ["any character"], line: 1, column: 1 }
```

### Literals and sequencing

#### `word(text)`

Signature: `word(text: string): Parser<string>`

Matches the literal non-empty string `text` and returns it. An empty string throws at construction.

```ts
const literal = word("text");

literal("text and more"); // { value: "text", rest: " and more" }

const abc = word("abc");

abc("abx");
// { failed: true, pos: 2, expected: ['"c"'], line: 1, column: 3 }
```

#### `all(...combinators)`

Signature: `all<Cs extends Combinator[]>(...combinators: Cs): Parser<ValuesOf<Cs>>`

Matches two or more combinators in order and collects their values into an array. Fewer than two combinators throws at construction.

```ts
const parser = all(word("key"), word("="), word("value"));

parser("key=value"); // { value: ["key", "=", "value"], rest: "" }
```

#### `first(a, b)`

Signature: `first<A extends Combinator, B extends Combinator>(a: A, b: B): Parser<ValueOf<A>>`

Matches `a` then `b`, consumes both, and returns only `a`'s value.

```ts
const method = first(word("GET"), charIs(" "));

method("GET /index"); // { value: "GET", rest: "/index" }
```

#### `second(a, b)`

Signature: `second<A extends Combinator, B extends Combinator>(a: A, b: B): Parser<ValueOf<B>>`

Matches `a` then `b`, consumes both, and returns only `b`'s value.

```ts
const user = second(word("user="), word("alice"));

user("user=alice;"); // { value: "alice", rest: ";" }
```

#### `between(a, b, c)`

Signature: `between<A extends Combinator, B extends Combinator, C extends Combinator>(a: A, b: B, c: C): Parser<ValueOf<B>>`

Matches `a`, `b`, `c` in order, consumes all three, and returns only the middle value.

```ts
const tag = between(charIs("<"), word("tag"), charIs(">"));

tag("<tag>body"); // { value: "tag", rest: "body" }
```

#### `or(...combinators)`

Signature: `or<Cs extends Combinator[]>(...combinators: Cs): Parser<ValuesOf<Cs>[number]>`

Tries the alternatives in order and returns the value of the first that succeeds. If all fail, it reports the furthest failure and unions the expectations found at that position. Fewer than two combinators throws at construction.

```ts
const boolean = or("true", "false");

boolean("false;"); // { value: "false", rest: ";" }

const prefix = or(word("0x"), word("0b"));

prefix("0z");
// { failed: true, pos: 1, expected: ['"x"', '"b"'], line: 1, column: 2 }
```

### Repetition

#### `rep1(...combinators)`

Signature: `rep1<Cs extends Combinator[]>(...combinators: Cs): Parser<RepValue<Cs>>`

Matches its parser one or more times and succeeds only if there is at least one match. A single combinator yields a flat array; two or more yield a list of arrays, one per iteration. No matches produce a failure. A zero-width inner match throws.

```ts
const digits = rep1(charOneOf("0123456789"));

digits("123abc"); // { value: ["1", "2", "3"], rest: "abc" }
digits("abc");
// { failed: true, pos: 0, expected: ['one of "0123456789"'], line: 1, column: 1 }

const flags = rep1(charIs("-"), charOneOf("ab"));

flags("-a-b-c"); // { value: [["-", "a"], ["-", "b"]], rest: "-c" }
```

#### `rep0(...combinators)`

Signature: `rep0<Cs extends Combinator[]>(...combinators: Cs): Parser<RepValue<Cs>>`

Matches its parser zero or more times. A single combinator yields a flat array; two or more yield a list of arrays. **Zero matches succeed with the empty array `[]`, not `null`.**

```ts
const spaces = rep0(charIs(" "));

spaces("   x"); // { value: [" ", " ", " "], rest: "x" }

const zeros = rep0(charIs("0"));

zeros("12"); // { value: [], rest: "12" }

const flags = rep0(charIs("-"), charOneOf("ab"));

flags("-a-c"); // { value: [["-", "a"]], rest: "-c" }
```

### Optional and end of input

#### `optional(...combinators)`

Signature: `optional<Cs extends Combinator[]>(...combinators: Cs): Parser<ScalarOrTuple<ValuesOf<Cs>> | null>`

Matches its parser zero or one time. With a single combinator the value is a scalar; with two or more it is an array. When there is no match it returns `null` and leaves the input untouched.

```ts
const sign = optional(charIs("-"));

sign("-42"); // { value: "-", rest: "42" }
sign("42"); // { value: null, rest: "42" }

const pair = optional(charIs("-"), charIs("1"));

pair("-1x"); // { value: ["-", "1"], rest: "x" }
pair("-x"); // { value: null, rest: "-x" }
```

#### `eof()`

Signature: `eof(): Parser<null>`

Succeeds with `null` only at the end of input; otherwise fails at the current position with `"end of input"` as the expectation.

```ts
const end = eof();

end(""); // { value: null, rest: "" }
end("x"); // { failed: true, pos: 0, expected: ["end of input"], line: 1, column: 1 }
```

#### `complete(parser)`

Signature: `complete<T>(parser: Parser<T>): Parser<T>`

Runs `parser` and then requires the end of input. Returns the parser's value; trailing input makes the whole parse fail.

```ts
const done = complete(word("done"));

done("done"); // { value: "done", rest: "" }
done("done!");
// { failed: true, pos: 4, expected: ["end of input"], line: 1, column: 5 }
```

### Recursion

#### `defer(thunk)`

Signature: `defer<T>(thunk: () => Parser<T>): Parser<T>`

Defers parser creation until the parser is actually run, which enables direct and mutual recursion. The thunk is called at parse time, and the resulting parser's value and failure are passed through unchanged.

```ts
let recursiveImpl: Parser<string> = null!;
const recursive = defer(() => recursiveImpl);

recursiveImpl = or(word("x"), between(charIs("("), recursive, charIs(")")));

recursive("((x))"); // { value: "x", rest: "" }
```

### Diagnostics and limits

#### `formatFail(fail, input)`

Signature: `formatFail(fail: Fail, input: string): string`

Renders a failure as a human-readable diagnostic: a summary, the offending line, and a caret under the failure column. See [Error reporting](#error-reporting) for an example.

#### `MAX_INPUT_LENGTH`, `MAX_PARSE_STEPS`, `MAX_PARSE_DEPTH`

- `MAX_INPUT_LENGTH` (100 000 UTF-16 code units) — inputs longer than this are rejected before any parser runs.
- `MAX_PARSE_STEPS` (1 000 000) — one top-level parse may take at most this many parser-entry steps.
- `MAX_PARSE_DEPTH` (1 000) — one top-level parse may nest at most this many parser calls.
- A `RangeError` escaping the parser (for example a stack overflow) is caught at the boundary.

Exceeding a limit produces the ordinary `Fail` shape extended with `limit: true`: `pos` is the last position reached and `expected` names the exceeded limit. This lets a caller distinguish a budget failure from a normal mismatch.

### Repetition and performance notes

- `rep1` and `rep0` throw an `Error` when their inner parser succeeds without consuming input, which prevents infinite loops.
- Ordered choice (`or`) memoizes per parser instance and input position during a parse (packrat-style): re-entering the same `or` at the same position reuses the cached result, so shared-prefix alternatives do not cost O(2^k). Memoization does not rescue left recursion, so keep grammars left-factored and unambiguous.
- "Character" means a UTF-16 code unit. The character parsers and `word` operate on code units, so an astral character is two units: `charIs("😀")` is rejected, while `word("😀")` matches it.
- Parsing is synchronous and bounded at the public boundary (see [Diagnostics and limits](#diagnostics-and-limits)).

## Further examples

The demo grammars in the repository exercise the combinators together:

- [demo.numbers.spec.ts](https://github.com/Pavel-Husakouski/tuco.js/blob/master/pckg.test/test/demo.numbers.spec.ts) — signed, fractional, and exponent numbers built from `all`, `optional`, `rep1`, and `charOneOf`.
- [demo.recursive.spec.ts](https://github.com/Pavel-Husakouski/tuco.js/blob/master/pckg.test/test/demo.recursive.spec.ts) — a recursive grammar using `defer`.
- [demo.query.spec.ts](https://github.com/Pavel-Husakouski/tuco.js/blob/master/pckg.test/test/demo.query.spec.ts) — a query language with precedence, built from `or`, `between`, `first`, `second`, `rep0`, `rep1`, `optional`, and `defer`.
- [demo.calculator.spec.ts](https://github.com/Pavel-Husakouski/tuco.js/blob/master/pckg.test/test/demo.calculator.spec.ts) — an arithmetic expression grammar and its AST.
- [demo.abnf.spec.ts](https://github.com/Pavel-Husakouski/tuco.js/blob/master/pckg.test/test/demo.abnf.spec.ts) — a grammar driven by an ABNF-style description.

## Development

- `npm install`
- `npm test` — build core and run all workspace tests (mocha + tsx)
- `npm run test:core` — core unit tests
- `npm run test:test` — demo grammar tests
- `npm run build` — compile `pckg.core` to `lib/` (JS + `.d.ts` + sourcemaps)

## Priorities

- Quality
- Very minimum set of features
- Easy to read, easy to understand, easy to use
- Short, compact code
