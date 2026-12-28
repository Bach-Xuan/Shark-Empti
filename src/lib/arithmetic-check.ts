// A deliberately small grammar for explicit, exact arithmetic. Unknown notation,
// rounding, precision, representation and unit-conversion tasks pass through.
type Ratio = { n: bigint; d: bigint };
const equal = (a: Ratio, b: Ratio) => a.n * b.d === b.n * a.d;

function evaluate(source: string): Ratio | undefined {
  if (!source || source.length > 100 || /\d\s+\d/.test(source)) return;
  const compact = source.replace(/\s/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
  const tokens = compact.match(/\d+(?:[.,]\d+)?|[-+*/()]/g);
  if (!tokens || tokens.join('') !== compact || tokens.length > 40) return;
  let i = 0;
  function factor(): Ratio | undefined {
    const negative = tokens?.[i] === '-';
    if (negative) i++;
    const token = tokens?.[i++];
    let value: Ratio | undefined;
    if (token === '(') {
      value = expression();
      if (tokens?.[i++] !== ')') return;
    } else {
      if (!token || !/^\d/.test(token)) return;
      const [whole, fraction = ''] = token.split(/[.,]/);
      // A single separator before three digits can be a thousands separator.
      if (fraction.length === 3 && whole !== '0') return;
      value = { n: BigInt(whole + fraction), d: BigInt('1' + '0'.repeat(fraction.length)) };
    }
    return value && negative ? { ...value, n: -value.n } : value;
  }
  function term(): Ratio | undefined {
    let a = factor();
    while (a && (tokens?.[i] === '*' || tokens?.[i] === '/')) {
      const divide = tokens[i++] === '/';
      const b = factor();
      if (!b || (divide && !b.n)) return;
      a = divide ? { n: a.n * b.d, d: a.d * b.n } : { n: a.n * b.n, d: a.d * b.d };
    }
    return a;
  }
  function expression(): Ratio | undefined {
    let a = term();
    while (a && (tokens?.[i] === '+' || tokens?.[i] === '-')) {
      const minus = tokens[i++] === '-';
      const b = term();
      if (!b) return;
      a = { n: a.n * b.d + (minus ? -b.n : b.n) * a.d, d: a.d * b.d };
    }
    return a;
  }
  const result = expression();
  return i === tokens.length ? result : undefined;
}

function optionValue(text: string) {
  const value = text.trim();
  if (/^-?\d+(?:[.,]\d+)?\s*%$/.test(value)) {
    const number = evaluate(value.slice(0, -1));
    return number && { n: number.n, d: number.d * BigInt(100) };
  }
  return evaluate(value);
}

export function inconsistentArithmetic(question: { type: string; question: string; correct: string; options?: string[] }) {
  if (question.type === 'True/False' || question.question.length > 200) return false;
  const source = question.question.trim().replace(/^(?:what is(?: the value of)?|calculate|evaluate|giá trị của|tính(?: giá trị của)?)\s+/i, '')
    .replace(/(?:\s+(?:là|bằng) bao nhiêu)?\s*[?=.]?$/i, '');
  // Only infer a unit for addition or subtraction with identical units.
  // A request for a particular representation does not match this grammar.
  const quantity = source.match(/^(-?\d+(?:[.,]\d+)?)\s*(mm|cm|km|m|kg|g|mg|s|ms|L|mL|Pa|kPa|V|A)\s*([+-])\s*(\d+(?:[.,]\d+)?)\s*\2$/);
  if (quantity) {
    const [, left, unit, operator, right] = quantity;
    const values = [question.correct, ...(question.options ?? [])].map(item => item.trim());
    const strip = (item: string) => item.endsWith(unit) ? item.slice(0, -unit.length).trim() : '';
    if (!values.every(item => evaluate(strip(item)))) return false;
    return inconsistentArithmetic({ ...question, question: left + operator + right,
      correct: strip(question.correct.trim()), options: values.slice(1).map(strip) });
  }
  const result = evaluate(source);
  if (!result) return false;
  const key = optionValue(question.correct);
  if (key && !equal(result, key)) return true;
  const matches = question.options?.filter(option => {
    const value = optionValue(option);
    return value && equal(value, result);
  });
  return Boolean(matches && matches.length > 1);
}
