import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const srcDir = fileURLToPath(new URL('../src', import.meta.url));
const cssFiles = readdirSync(srcDir)
  .filter((name) => name.endsWith('.css'))
  .sort()
  .map((name) => ({ name: `src/${name}`, source: readFileSync(join(srcDir, name), 'utf8') }));

const extractRootBlocks = (source) => {
  const blocks = [];
  const re = /:root\s*\{/g;
  let match;
  while ((match = re.exec(source))) {
    const start = match.index;
    const bodyStart = re.lastIndex;
    let depth = 1;
    let i = bodyStart;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') depth -= 1;
      i += 1;
    }
    const end = i;
    const body = source.slice(bodyStart, end - 1);
    const before = source.slice(Math.max(0, start - 200), start);
    const media = /@media\s*\(\s*prefers-contrast:\s*more\s*\)\s*\{[^}]*$/.test(before)
      ? 'high-contrast'
      : /@media\s+print\s*\{[\s\S]*$/.test(source.slice(0, start)) && source.lastIndexOf('@media print', start) > source.lastIndexOf('@layer utilities', start)
        ? 'print'
        : 'screen';
    blocks.push({ start, end, body, media });
  }
  return blocks;
};

const readTokens = (block) =>
  Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

const resolve = (tokens, name) => {
  let value = tokens[name];
  for (let i = 0; value?.startsWith('var(--') && i < 10; i += 1) {
    value = tokens[value.slice(6, -1)];
  }
  return value;
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

const linearToSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

const parseAlpha = (raw) => {
  if (raw === undefined || raw === 'none') return 1;
  if (raw.endsWith('%')) return clamp01(parseFloat(raw) / 100);
  return clamp01(parseFloat(raw));
};

const parseHue = (raw) => {
  if (!raw || raw === 'none') return 0;
  if (raw.endsWith('deg')) return parseFloat(raw);
  if (raw.endsWith('rad')) return (parseFloat(raw) * 180) / Math.PI;
  if (raw.endsWith('grad')) return parseFloat(raw) * 0.9;
  if (raw.endsWith('turn')) return parseFloat(raw) * 360;
  return parseFloat(raw);
};

const oklabToSrgb = (L, a, b, alpha = 1) => {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const rl = clamp01(+4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const gl = clamp01(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const bl = clamp01(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return { r: linearToSrgb(rl), g: linearToSrgb(gl), b: linearToSrgb(bl), a: alpha };
};

const parseColor = (raw) => {
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();

  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    const r = parseInt(h.slice(0, 2), 16) / 255;
    const g = parseInt(h.slice(2, 4), 16) / 255;
    const b = parseInt(h.slice(4, 6), 16) / 255;
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }

  const rgb = /^rgba?\(([^)]+)\)$/.exec(value);
  if (rgb) {
    const [channelsPart, alphaPart] = rgb[1].split('/').map((s) => s.trim());
    const parts = channelsPart.includes(',')
      ? channelsPart.split(',').map((s) => s.trim())
      : channelsPart.split(/\s+/).filter(Boolean);
    if (parts.length < 3) return null;
    const ch = (token) => (token === 'none' ? 0 : token.endsWith('%') ? clamp01(parseFloat(token) / 100) : clamp01(parseFloat(token) / 255));
    const a = alphaPart !== undefined ? parseAlpha(alphaPart) : parts.length === 4 ? parseAlpha(parts[3]) : 1;
    return { r: ch(parts[0]), g: ch(parts[1]), b: ch(parts[2]), a };
  }

  const oklch = /^oklch\(([^)]+)\)$/.exec(value);
  if (oklch) {
    const [channelsPart, alphaPart] = oklch[1].split('/').map((s) => s.trim());
    const parts = channelsPart.split(/\s+/).filter(Boolean);
    if (parts.length < 3) return null;
    const L = parts[0] === 'none' ? 0 : parts[0].endsWith('%') ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
    const C = parts[1] === 'none' ? 0 : parts[1].endsWith('%') ? (parseFloat(parts[1]) / 100) * 0.4 : parseFloat(parts[1]);
    const hRad = (parseHue(parts[2]) * Math.PI) / 180;
    return oklabToSrgb(L, C * Math.cos(hRad), C * Math.sin(hRad), parseAlpha(alphaPart));
  }

  const oklab = /^oklab\(([^)]+)\)$/.exec(value);
  if (oklab) {
    const [channelsPart, alphaPart] = oklab[1].split('/').map((s) => s.trim());
    const parts = channelsPart.split(/\s+/).filter(Boolean);
    if (parts.length < 3) return null;
    const L = parts[0] === 'none' ? 0 : parts[0].endsWith('%') ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
    const ab = (token) => (token === 'none' ? 0 : token.endsWith('%') ? (parseFloat(token) / 100) * 0.4 : parseFloat(token));
    return oklabToSrgb(L, ab(parts[1]), ab(parts[2]), parseAlpha(alphaPart));
  }

  return null;
};

const composite = (fg, bg) => {
  const a = fg.a ?? 1;
  if (a >= 1) return fg;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1
  };
};

const luminance = (color) => {
  const c = typeof color === 'string' ? parseColor(color) : color;
  assert.ok(c, `could not parse color: ${color}`);
  return 0.2126 * srgbToLinear(c.r) + 0.7152 * srgbToLinear(c.g) + 0.0722 * srgbToLinear(c.b);
};

const ratio = (fgRaw, bgRaw) => {
  const bg = parseColor(bgRaw);
  const fg = parseColor(fgRaw);
  assert.ok(bg, `could not parse background color: ${bgRaw}`);
  assert.ok(fg, `could not parse foreground color: ${fgRaw}`);
  const effectiveFg = composite(fg, bg);
  const [hi, lo] = [luminance(effectiveFg), luminance(bg)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const allRootBlocks = cssFiles.flatMap((file) =>
  extractRootBlocks(file.source).map((block) => ({ ...block, file: file.name }))
);
const screenBlock = allRootBlocks.find((b) => b.file === 'src/index.css' && b.media === 'screen');
const highContrastBlock = allRootBlocks.find((b) => b.file === 'src/index.css' && b.media === 'high-contrast');
const printBlock = allRootBlocks.find((b) => b.file === 'src/index.css' && b.media === 'print');
assert.ok(screenBlock && highContrastBlock && printBlock, 'expected screen, high-contrast, and print :root blocks');

const screenTokens = readTokens(screenBlock.body);
const highContrastTokens = { ...screenTokens, ...readTokens(highContrastBlock.body) };
const printTokens = readTokens(printBlock.body);

const TEXT_TOKENS = ['fg', 'fg-muted', 'fg-subtle', 'accent-positive', 'accent-negative', 'accent-warning', 'placeholder'];
const SURFACES = ['ground', 'surface-1', 'surface-2', 'surface-3'];

for (const [theme, tokens, surfaces] of [
  ['screen', screenTokens, SURFACES],
  ['high-contrast', highContrastTokens, SURFACES],
  ['print', printTokens, ['surface-1', 'surface-3']]
]) {
  for (const text of TEXT_TOKENS) {
    test(`${theme}: --${text} reaches 4.5:1 on every surface`, () => {
      const fg = resolve(tokens, text);
      assert.ok(parseColor(fg), `--${text} must resolve to a valid color, got ${fg}`);
      for (const surface of surfaces) {
        const bg = resolve(tokens, surface);
        assert.ok(parseColor(bg), `--${surface} must resolve to a valid color, got ${bg}`);
        assert.ok(ratio(fg, bg) >= 4.5, `--${text} ${fg} on --${surface} ${bg} is ${ratio(fg, bg).toFixed(2)}:1`);
      }
    });
  }
}

test('modern color parser evaluates oklch, oklab, rgb, and alpha compositing accurately', () => {
  assert.ok(Math.abs(ratio('oklch(100% 0 0deg)', 'oklch(0% 0 0deg)') - 21) < 0.05);
  const oklchRatio = ratio('oklch(96% 0.017 92deg)', '#10241c');
  const hexRatio = ratio('#f6f1e4', '#10241c');
  assert.ok(Math.abs(oklchRatio - hexRatio) < 0.5, `expected oklch (${oklchRatio.toFixed(2)}) near hex (${hexRatio.toFixed(2)})`);
  assert.ok(ratio('oklab(1 0 0)', 'rgb(0 0 0)') > 20.9);
  const placeholder = resolve(screenTokens, 'amount-placeholder');
  const surface = resolve(screenTokens, 'surface-1');
  if (placeholder) {
    assert.ok(ratio(placeholder, surface) >= 3.0, `--amount-placeholder ${placeholder} on --surface-1 ${surface} is ${ratio(placeholder, surface).toFixed(2)}:1`);
  }
});

test('theme roles are aliases of the named tokens', () => {
  assert.equal(screenTokens['text-1'], 'var(--fg)');
  assert.equal(screenTokens['text-2'], 'var(--fg-muted)');
  assert.equal(screenTokens['text-3'], 'var(--fg-subtle)');
  assert.equal(screenTokens.sun, 'var(--accent-positive)');
  assert.equal(screenTokens.red, 'var(--accent-negative)');
});

test('hard-coded color literals live only in :root token blocks across all stylesheets', () => {
  const literalRe = /#[0-9a-f]{3,8}\b|\b(?:oklch|oklab|rgba?|hsla?|lch|lab)\([^)]*\)/gi;
  const found = [];
  for (const { name, source } of cssFiles) {
    const blocks = extractRootBlocks(source).sort((a, b) => b.start - a.start);
    let rest = source;
    for (const block of blocks) {
      rest = rest.slice(0, block.start) + rest.slice(block.end);
    }
    rest = rest.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\([^)]*\)/gi, '');
    for (const match of rest.matchAll(literalRe)) {
      found.push(`${name}: ${match[0]}`);
    }
  }
  assert.deepEqual(found, [], `hard-coded colors outside :root blocks:\n${found.join('\n')}`);
});

test('meta text is at least 13px', () => {
  for (const name of ['text-label', 'text-caption', 'text-ui']) {
    assert.ok(parseFloat(screenTokens[name]) >= 0.8125, `--${name} is ${screenTokens[name]}`);
  }
});
