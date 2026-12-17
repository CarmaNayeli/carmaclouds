/**
 * Arithmetic from character sheets, worked out without eval(): numbers,
 * + - * /, brackets, unary minus, and floor, ceil, round, abs, min and max
 * (with or without "Math."). Anything else gives null.
 */

const FUNCTIONS = {
  floor: Math.floor, ceil: Math.ceil, round: Math.round, abs: Math.abs, min: Math.min, max: Math.max,
};

function tokenize(text) {
  const tokens = [];
  const pattern = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|(?:Math\.)?(floor|ceil|round|abs|min|max)\b|([-+*/(),]))/gy;
  let match;
  let end = 0;
  while ((match = pattern.exec(text)) !== null && match[0] !== '') {
    if (match[1] !== undefined) tokens.push({ type: 'number', value: Number(match[1]) });
    else if (match[2] !== undefined) tokens.push({ type: 'function', value: match[2] });
    else tokens.push({ type: match[3] });
    end = pattern.lastIndex;
  }
  return text.slice(end).trim() === '' ? tokens : null;
}

/** The value of `text`, or null when it isn't plain arithmetic. */
export function evaluateArithmetic(text) {
  if (typeof text !== 'string' || text.trim() === '') return null;
  const tokens = tokenize(text);
  if (!tokens) return null;
  let i = 0;
  const peek = () => tokens[i]?.type;
  const fail = () => { throw new Error('not arithmetic'); };
  const expect = (type) => (peek() === type ? tokens[i++] : fail());

  function expression() {
    let value = term();
    while (peek() === '+' || peek() === '-') value = tokens[i++].type === '+' ? value + term() : value - term();
    return value;
  }
  function term() {
    let value = factor();
    while (peek() === '*' || peek() === '/') value = tokens[i++].type === '*' ? value * factor() : value / factor();
    return value;
  }
  function factor() {
    const token = tokens[i++] || fail();
    if (token.type === '-') return -factor();
    if (token.type === '+') return factor();
    if (token.type === 'number') return token.value;
    if (token.type === '(') {
      const value = expression();
      expect(')');
      return value;
    }
    if (token.type === 'function') {
      expect('(');
      const args = [expression()];
      while (peek() === ',') { i++; args.push(expression()); }
      expect(')');
      return FUNCTIONS[token.value](...args);
    }
    return fail();
  }

  try {
    const value = expression();
    return i === tokens.length && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Work out the arithmetic in a piece of a dice formula that sits between dice,
 * keeping the operators that join it to them: "+2*3" -> "+6", "4-1+" -> "3+".
 * Pieces that aren't arithmetic come back unchanged.
 */
export function simplifyBetweenDice(piece) {
  const match = /^(\s*[-+*/]\s*)?([\s\S]*?)(\s*[-+*/]\s*)?$/.exec(piece);
  const [, lead = '', middle, trail = ''] = match;
  const value = evaluateArithmetic(middle);
  return value === null ? piece : `${lead.trim()}${value}${trail.trim()}`;
}
