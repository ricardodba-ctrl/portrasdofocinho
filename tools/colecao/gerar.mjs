// Gera as artes vetoriais e os mockups da coleção PET LOVER — POR TRÁS DO FOCINHO.
// Uso: node tools/colecao/gerar.mjs   (Node 24, sem dependências)
// STATUS: PROPOSTA. Nada aqui é arquivo final de produção: os textos ainda usam <text>
// (Fraunces / Atkinson Hyperlegible com fallback) e serão convertidos em curvas na arte-final.
// A lista de modelos espelha data/collection.yaml (ids, cores e lados) — mantenha em sincronia.

import { mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'static', 'colecao');

// ------------------------------------------------------------------ dados
const COLORS = {
  'preto':     { nome: 'Preto',     hex: '#1E1E1E', malha: 'escura' },
  'off-white': { nome: 'Off-white', hex: '#F1ECE2', malha: 'clara' },
  'areia':     { nome: 'Areia',     hex: '#D8C6A5', malha: 'clara' },
  'oliva':     { nome: 'Oliva',     hex: '#565A3B', malha: 'escura' },
  'chumbo':    { nome: 'Chumbo',    hex: '#46484C', malha: 'escura' },
  // coleção premium Patas que Transformam
  'floresta':  { nome: 'Verde floresta', hex: '#1F3A2E', malha: 'escura' },
  'vinho':     { nome: 'Vinho',     hex: '#5A1F2B', malha: 'escura' },
  'cru':       { nome: 'Cru',       hex: '#EFE6D2', malha: 'clara' },
};
const INK = { clara: '#4A3426', escura: '#F3E7D3' }; // café / creme
const ACC = { clara: '#B5532F', escura: '#F4A62A' }; // 2ª cor da linha premium: terracota / âmbar

// arte por lado: { a: nome da arte, cm: largura real, tec: 'bordado'|'silk', pos, extra?: proposta fora da ficha }
const ITEMS = [
  { id: 'cam-focinho', tipo: 'camiseta', cores: ['off-white', 'preto', 'areia'], lados: {
    frente: { a: 'focinho', cm: 6, tec: 'bordado', pos: 'peito-esq' },
    costas: { a: 'assinatura', cm: 8, tec: 'silk', pos: 'costas-gola' } } },
  { id: 'cam-orelhas', tipo: 'camiseta', cores: ['preto', 'off-white'], lados: {
    frente: { a: 'orelhas', cm: 7, tec: 'bordado', pos: 'peito-esq' } } },
  { id: 'cam-chegar-em-casa', tipo: 'camiseta', cores: ['off-white', 'areia'], lados: {
    frente: { a: 'focinho', cm: 5, tec: 'bordado', pos: 'peito-esq' },
    costas: { a: 'porta', cm: 26, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'cam-quem-tem-entende', tipo: 'camiseta', cores: ['areia', 'preto'], lados: {
    frente: { a: 'quem-tem', cm: 24, tec: 'silk', pos: 'peito-centro' } } },
  { id: 'cam-linguagem-do-afeto', tipo: 'camiseta', cores: ['preto', 'chumbo'], lados: {
    frente: { a: 'assinatura', cm: 9, tec: 'silk', pos: 'peito-esq' },
    costas: { a: 'linguagem', cm: 28, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'mol-pet-lover', tipo: 'moletom', cores: ['preto', 'areia', 'oliva'], lados: {
    frente: { a: 'assinatura', cm: 14, tec: 'bordado', pos: 'peito-centro' },
    costas: { a: 'focinho', cm: 4, tec: 'silk', pos: 'costas-gola', extra: true } } },
  { id: 'mol-orelhas', tipo: 'moletom', cores: ['chumbo', 'off-white'], lados: {
    frente: { a: 'orelhas', cm: 7, tec: 'bordado', pos: 'peito-esq' },
    costas: { a: 'orelhas-selo', cm: 30, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'mol-lar', tipo: 'moletom', cores: ['preto', 'oliva'], lados: {
    frente: { a: 'focinho', cm: 6, tec: 'bordado', pos: 'peito-esq' },
    costas: { a: 'lar', cm: 28, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'bone-focinho', tipo: 'bone', cores: ['preto', 'areia', 'oliva'], lados: {
    frente: { a: 'focinho', cm: 5.5, tec: 'bordado', pos: 'bone-frente' },
    lateral: { a: 'focinho-mini', cm: 2.5, tec: 'bordado', pos: 'bone-lateral', extra: true } } },
  { id: 'bone-pet-lover', tipo: 'bone', cores: ['off-white', 'preto'], lados: {
    frente: { a: 'pet-lover-caps', cm: 11.5, tec: 'bordado', pos: 'bone-frente' },
    lateral: { a: 'focinho-mini', cm: 2.5, tec: 'bordado', pos: 'bone-lateral' } } },
  { id: 'bone-orelhas', tipo: 'bone', cores: ['chumbo', 'areia'], lados: {
    frente: { a: 'orelhas', cm: 6, tec: 'bordado', pos: 'bone-frente' },
    lateral: { a: 'focinho-mini', cm: 2.5, tec: 'bordado', pos: 'bone-lateral', extra: true } } },
  // ---------------- PATAS QUE TRANSFORMAM (premium, 2 cores, edição numerada)
  { id: 'cam-patas-horizonte', colecao: 'patas', tipo: 'camiseta', cores: ['cru', 'floresta'], lados: {
    frente: { a: 'selo-patas', cm: 7, tec: 'bordado', pos: 'peito-esq' },
    costas: { a: 'horizonte', cm: 28, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'cam-patas-recomeco', colecao: 'patas', tipo: 'camiseta', cores: ['vinho', 'cru'], lados: {
    frente: { a: 'trilha', cm: 11, tec: 'bordado', pos: 'peito-trilha' },
    costas: { a: 'recomeco', cm: 22, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'mol-patas-transformam', colecao: 'patas', tipo: 'moletom', cores: ['floresta', 'vinho'], lados: {
    frente: { a: 'selo-patas', cm: 9, tec: 'bordado', pos: 'peito-esq' },
    costas: { a: 'selo-grande', cm: 30, tec: 'silk', pos: 'costas-centro' } } },
  { id: 'bone-patas-selo', colecao: 'patas', tipo: 'bone', cores: ['floresta', 'cru'], lados: {
    frente: { a: 'selo-patas', cm: 6, tec: 'bordado', pos: 'bone-frente' },
    lateral: { a: 'focinho-mini', cm: 2.5, tec: 'bordado', pos: 'bone-lateral' } } },
];

// ------------------------------------------------------------------ utilidades
const n = (v) => +v.toFixed(2);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const SERIF = "Fraunces, Georgia, 'Times New Roman', serif";
const SANS = "'Atkinson Hyperlegible', Arial, Helvetica, sans-serif";

function mix(hex, to, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const a = p(hex), b = p(to);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function ellipse(cx, cy, rx, ry, deg) {
  const r = (deg * Math.PI) / 180, dx = rx * Math.cos(r), dy = rx * Math.sin(r);
  return `M${n(cx - dx)} ${n(cy - dy)}A${rx} ${ry} ${deg} 1 0 ${n(cx + dx)} ${n(cy + dy)}A${rx} ${ry} ${deg} 1 0 ${n(cx - dx)} ${n(cy - dy)}Z`;
}
function text(x, y, str, o = {}) {
  const a = [`x="${x}"`, `y="${y}"`, `font-family="${o.serif ? SERIF : SANS}"`, `font-size="${o.size}"`,
    `font-weight="${o.weight || 700}"`, `text-anchor="${o.anchor || 'middle'}"`];
  if (o.italic) a.push('font-style="italic"');
  if (o.ls) a.push(`letter-spacing="${o.ls}"`);
  if (o.len) a.push(`textLength="${o.len}"`, `lengthAdjust="${o.adjust || 'spacingAndGlyphs'}"`);
  return `<text ${a.join(' ')} fill="${o.ink}">${esc(str)}</text>`;
}
const line = (ink, w, d, extra = '') =>
  `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

// ------------------------------------------------------------------ símbolos
// FOCINHO — nariz com narinas vazadas + filtro + boca. Caixa 100 x 78.
const NOSE = 'M50 9C56 6 70 5 80 9C88 13 90 22 86 31C81 42 62 53 50 53C38 53 19 42 14 31C10 22 12 13 20 9C30 5 44 6 50 9Z';
function focinho(ink) {
  return `<path fill="${ink}" fill-rule="evenodd" d="${NOSE}${ellipse(32, 29, 6.2, 4.1, 30)}${ellipse(68, 29, 6.2, 4.1, -30)}"/>` +
    line(ink, 5, 'M50 53V61M29 64C37 73 46 72 50 61C54 72 63 73 71 64');
}
// FOCINHO MINI — para 2,5 cm e para o "ponto final": sem narinas, traço grosso. Caixa 100 x 90.
function focinhoMini(ink) {
  return `<path fill="${ink}" d="${NOSE}"/>` + line(ink, 10, 'M50 50V66M27 72C36 84 46 82 50 66C54 82 64 84 73 72');
}
// ORELHAS — orelha caída de cão + orelha pontuda de gato numa linha contínua. Caixa 120 x 104.
const ORELHAS_D = 'M34 98C30 84 31 70 37 58C31 70 24 84 16 92C9 98 3 92 4 82C6 60 14 40 30 32C40 27 48 29 53 34C62 29 72 29 80 33L96 7C98 4 101 4 102 8L107 48C111 62 109 80 100 96';
const orelhas = (ink, w = 5) => line(ink, w, ORELHAS_D);

// PET LOVER em caixa alta, desenhado em traço (unidades = mm, traço 2,5 mm, vãos ≥ 4 mm). Caixa 115 x 15.5.
function petLoverCaps(ink) {
  const s = 2.5, h = 1.25, W = 9.5, t = h, b = 15.5 - h, m = 7.75;
  const L = {
    P: (x) => { const l = x + h, r = x + W - h; return `M${l} ${15.5}V${t}H${r - 2.5}Q${r} ${t} ${r} ${(t + m) / 2}Q${r} ${m} ${r - 2.5} ${m}H${l}`; },
    E: (x) => { const l = x + h, r = x + W - 0.5; return `M${r} ${t}H${l}V${b}H${r}M${l} ${m}H${r - 1.5}`; },
    T: (x) => `M${x} ${t}H${x + W}M${x + W / 2} ${t}V15.5`,
    L: (x) => { const l = x + h; return `M${l} 0V${b}H${x + W - 0.5}`; },
    O: (x) => { const l = x + h, r = x + W - h; return `M${l + 3.5} ${t}H${r - 3.5}Q${r} ${t} ${r} ${t + 3.5}V${b - 3.5}Q${r} ${b} ${r - 3.5} ${b}H${l + 3.5}Q${l} ${b} ${l} ${b - 3.5}V${t + 3.5}Q${l} ${t} ${l + 3.5} ${t}Z`; },
    V: (x) => `M${x + 0.6} 0L${x + W / 2} ${b}L${x + W - 0.6} 0`,
    R: (x) => L.P(x) + `M${x + W - h - 3} ${m}L${x + W - h} 15.5`,
  };
  let x = 0, d = '';
  for (const ch of 'PET LOVER') {
    if (ch === ' ') { x += 4; continue; }
    d += L[ch](x); x += W + 5;
  }
  return `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${s}" stroke-linejoin="miter" stroke-miterlimit="3"/>`;
}

// LINGUAGEM DO AFETO — 6 ícones em traço (centro 0,0; caixa -40..40).
const ICONS = {
  'Piscada lenta': (k) => line(k, 3.2, 'M-28 18C-34 -2 -30 -18 -26 -34L-12 -21C-4 -24 4 -24 12 -21L26 -34C30 -18 34 -2 28 18C19 30 -19 30 -28 18Z') +
    line(k, 3.2, 'M-19 -1Q-11.5 6 -4 -1M4 -1Q11.5 6 19 -1') + `<path fill="${k}" d="M-4 9H4L0 14Z"/>`,
  'Rabo alto': (k) => line(k, 3.2, 'M-22 -6L16 -6C26 -6 30 0 28 8C27 13 22 14 16 14L-14 14C-22 14 -26 8 -26 0') +
    line(k, 3.2, 'M-26 0C-28 -6 -34 -8 -36 -14C-38 -20 -36 -26 -33 -28L-31 -36L-26 -29C-22 -28 -20 -24 -21 -18C-22 -12 -22 -8 -22 -6') +
    line(k, 3.2, 'M-17 14V32M-7 14V32M10 14V32M20 13V32') +
    line(k, 3.2, 'M27 -2C33 -12 30 -24 31 -32C32 -38 37 -39 38 -34'),
  'Barriga para cima': (k) => line(k, 3.2, 'M-20 16C-20 4 -6 -2 8 -2C22 -2 30 6 30 14C30 24 18 28 4 28C-10 28 -20 26 -20 16Z') +
    line(k, 3.2, 'M-12 1L-16 -15L-10 -19M-1 -2L-1 -18L5 -21M14 -2L16 -16L22 -19M24 3L30 -11L35 -12') +
    line(k, 3.2, 'M-21 12C-26 6 -38 8 -38 18C-38 27 -29 31 -22 25') + line(k, 2.6, 'M-33 13C-37 8 -40 12 -38 17M-31 21Q-28 23 -25 21') +
    line(k, 3.2, 'M30 14C36 12 40 8 39 2'),
  'Pata no colo': (k) => line(k, 3.2, 'M-40 22C-20 12 14 12 40 20M-40 34C-16 26 16 26 40 32') +
    line(k, 3.2, 'M-8 -36L-1 6C1 14 18 14 18 4L10 -36') + line(k, 2.6, 'M5 9V12M11 8V11'),
  'Cabeçada': (k) => `<g transform="translate(-12 4) rotate(18)">` +
    line(k, 3.2, 'M-20 14C-25 0 -23 -12 -20 -26L-9 -16C-3 -18 3 -18 9 -16L20 -26C23 -12 25 0 20 14C13 23 -13 23 -20 14Z') +
    line(k, 3.2, 'M-12 0Q-8 3 -4 0M4 0Q8 3 12 0') + `</g>` +
    line(k, 3.2, 'M34 -38C26 -30 22 -22 22 -14L16 -6L22 -2C22 6 26 8 24 14C22 22 26 30 34 38') + line(k, 2.6, 'M4 -30Q8 -36 14 -34M8 -22Q12 -26 16 -25'),
  'Orelhas relaxadas': (k) => line(k, 3.2, 'M-16 -24C-6 -30 6 -30 16 -24C22 -10 20 12 0 26C-20 12 -22 -10 -16 -24Z') +
    line(k, 3.2, 'M-16 -24C-32 -22 -38 -4 -33 10C-29 13 -24 7 -21 -4M16 -24C32 -22 38 -4 33 10C29 13 24 7 21 -4') +
    line(k, 2.8, 'M-10 -6Q-6 -3 -2 -6M2 -6Q6 -3 10 -6') + `<path fill="${k}" d="M-6 8C-6 4 6 4 6 8C6 12 2 14 0 14C-2 14 -6 12 -6 8Z"/>`,
};

// PATA — almofada + 4 dedos, centro 0,0, caixa ~ -14..14
const pata = (c, x, y, rot = 0, sc = 1) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${sc})" fill="${c}">` +
  `<path d="M0 2C6 2 11 6 11 11C11 15 7 16 4 15C2 14.5 -2 14.5 -4 15C-7 16 -11 15 -11 11C-11 6 -6 2 0 2Z"/>` +
  `<ellipse cx="-10" cy="-3" rx="3.6" ry="4.6" transform="rotate(-20 -10 -3)"/><ellipse cx="-4" cy="-9" rx="3.8" ry="4.9" transform="rotate(-6 -4 -9)"/>` +
  `<ellipse cx="4" cy="-9" rx="3.8" ry="4.9" transform="rotate(6 4 -9)"/><ellipse cx="10" cy="-3" rx="3.6" ry="4.6" transform="rotate(20 10 -3)"/></g>`;
// SELO PATAS QUE TRANSFORMAM — anel com texto circular e o focinho na 2ª cor. Caixa 120 x 120.
function seloPatas(k, a, id = 'anel') {
  return `<circle cx="60" cy="60" r="57" fill="none" stroke="${k}" stroke-width="3"/>` +
    `<circle cx="60" cy="60" r="40" fill="none" stroke="${k}" stroke-width="1.8"/>` +
    `<path id="${id}" d="M60 60m-48 0a48 48 0 1 1 96 0a48 48 0 1 1 -96 0" fill="none"/>` +
    `<text font-family="${SANS}" font-size="10.5" font-weight="700" letter-spacing="1.6" fill="${k}"><textPath href="#${id}" startOffset="1%">PATAS QUE TRANSFORMAM · COLEÇÃO 01 ·</textPath></text>` +
    `<g transform="translate(37 34) scale(.46)">${focinho(a)}</g>` +
    text(60, 88, '01', { serif: true, italic: true, size: 15, weight: 600, ink: k });
}
// HORIZONTE — cão e gato de costas olhando o sol nascer. Silhuetas na 1ª cor, sol na 2ª.
function horizonte(k, a) {
  let s = `<path d="M84 232A76 76 0 0 1 236 232Z" fill="${a}"/>`;
  let raios = '';
  for (let g = 15; g <= 165; g += 15) { const r = (g * Math.PI) / 180, c = Math.cos(r), si = Math.sin(r); raios += `M${n(160 - c * 88)} ${n(232 - si * 88)}L${n(160 - c * 108)} ${n(232 - si * 108)}`; }
  s += line(a, 4, raios);
  s += line(k, 3.4, 'M14 232H306');
  // cão sentado de costas (orelhas caídas, rabo no chão)
  s += `<path fill="${k}" d="M98 170C86 184 80 208 83 232H153C156 208 150 184 138 170C132 164 104 164 98 170Z"/>` +
       `<ellipse cx="118" cy="150" rx="18" ry="19" fill="${k}"/>` +
       `<path fill="${k}" d="M102 138C92 142 89 162 96 172C102 168 105 156 107 145ZM134 138C144 142 147 162 140 172C134 168 131 156 129 145Z"/>` +
       line(k, 7, 'M86 228C68 230 60 220 66 208');
  // gato sentado de costas (orelhas pontudas, rabo enrolado)
  s += `<path fill="${k}" d="M193 186C186 198 184 216 186 232H226C228 216 226 198 219 186C214 181 198 181 193 186Z"/>` +
       `<ellipse cx="206" cy="174" rx="14" ry="13" fill="${k}"/>` +
       `<path fill="${k}" d="M193 170L195 151L205 163ZM219 170L217 151L207 163Z"/>` +
       line(k, 6, 'M224 229C244 232 250 218 242 206');
  s += text(160, 292, 'Você veste uma ideia.', { serif: true, italic: true, size: 27, weight: 600, len: 270, ink: k });
  s += text(160, 326, 'E ajuda a transformar uma vida.', { serif: true, italic: true, size: 21, weight: 500, len: 272, ink: k });
  s += line(a, 2, 'M110 350H210');
  s += text(160, 376, 'PATAS QUE TRANSFORMAM', { size: 13, weight: 700, len: 210, adjust: 'spacing', ink: k });
  s += text(160, 394, 'COLEÇÃO 01 · AMOR QUE TRANSFORMA', { size: 9.5, weight: 700, len: 196, adjust: 'spacing', ink: a });
  return s;
}
// TRILHA — quatro pegadas na 2ª cor que chegam numa casinha na 1ª cor. Caixa 230 x 76.
function trilha(k, a) {
  return pata(a, 18, 54, 70, .95) + pata(a, 62, 34, 70, .95) + pata(a, 106, 54, 70, .95) + pata(a, 150, 34, 70, .95) +
    line(k, 3.6, 'M186 66V36L206 18L226 36V66ZM200 66V50H212V66') + line(k, 3, 'M180 70H230');
}
// RECOMEÇO — frase em serifa itálica com quatro patas pequenas. Caixa 300 x 156.
function recomeco(k) {
  return text(150, 52, 'Todo recomeço', { serif: true, italic: true, size: 48, weight: 600, len: 286, ink: k }) +
    text(150, 108, 'tem quatro patas.', { serif: true, italic: true, size: 48, weight: 600, len: 292, ink: k }) +
    pata(k, 102, 138, 90, .7) + pata(k, 134, 132, 90, .7) + pata(k, 166, 138, 90, .7) + pata(k, 198, 132, 90, .7);
}
// SELO GRANDE — selo + frase da campanha para as costas do moletom. Caixa 320 x 420.
function seloGrande(k, a) {
  return `<g transform="translate(70 0) scale(1.5)">${seloPatas(k, a, 'anel-g')}</g>` +
    text(160, 236, 'Você veste', { serif: true, italic: true, size: 44, weight: 600, len: 230, ink: k }) +
    text(160, 284, 'uma ideia.', { serif: true, italic: true, size: 44, weight: 600, len: 214, ink: k }) +
    text(160, 330, 'E ajuda a transformar uma vida.', { serif: true, italic: true, size: 22, weight: 500, len: 290, ink: a }) +
    line(k, 2, 'M110 358H210') +
    text(160, 388, 'POR TRÁS DO FOCINHO', { size: 13, weight: 700, len: 196, adjust: 'spacing', ink: k });
}

// ------------------------------------------------------------------ artes (vb + desenho)
const ARTS = {
  'focinho': { vb: [100, 78], titulo: 'Focinho', draw: focinho },
  'focinho-mini': { vb: [100, 90], titulo: 'Focinho (versão mini)', draw: focinhoMini },
  'orelhas': { vb: [116, 104], titulo: 'Orelhas — cão e gato num traço só', draw: (k) => orelhas(k, 5) },
  'orelhas-selo': { vb: [140, 132], titulo: 'Orelhas — selo da casa', draw: (k) =>
    `<g transform="translate(13 2)">${orelhas(k, 3)}</g>` + text(70, 128, 'POR TRÁS DO FOCINHO', { size: 9, weight: 700, len: 118, adjust: 'spacing', ink: k }) },
  'assinatura': { vb: [260, 104], titulo: 'Assinatura Pet Lover', draw: (k) =>
    text(130, 60, 'Pet Lover', { serif: true, italic: true, size: 66, weight: 500, len: 236, ink: k }) +
    text(130, 96, 'POR TRÁS DO FOCINHO', { size: 21, weight: 700, len: 220, adjust: 'spacing', ink: k }) },
  'pet-lover-caps': { vb: [115, 15.5], titulo: 'PET LOVER em caixa alta espaçada', draw: petLoverCaps },
  'quem-tem': { vb: [352, 142], titulo: 'Quem tem, entende.', draw: (k) =>
    text(6, 58, 'Quem tem,', { size: 66, weight: 800, anchor: 'start', len: 336, ink: k }) +
    text(6, 132, 'entende', { size: 66, weight: 800, anchor: 'start', len: 252, ink: k }) +
    `<g transform="translate(266 88) scale(.48)">${focinhoMini(k)}</g>` },
  'lar': { vb: [360, 252], titulo: 'Lar é onde o focinho está.', draw: (k) =>
    `<g transform="translate(155 0) scale(.5)">${focinhoMini(k)}</g>` +
    text(180, 112, 'Lar é onde', { size: 60, weight: 800, len: 300, ink: k }) +
    text(180, 174, 'o focinho', { size: 60, weight: 800, len: 288, ink: k }) +
    text(180, 236, 'está.', { size: 60, weight: 800, len: 140, ink: k }) },
  'porta': { vb: [300, 372], titulo: 'Porta entreaberta — O melhor momento do dia é chegar em casa.', draw: (k) =>
    line(k, 3.4, 'M24 266H276') +                                   // chão
    line(k, 3.4, 'M58 266V22H242V266M70 266V34H230V266') +          // batente duplo
    line(k, 3.4, 'M230 34L162 46V256L230 266') +                    // folha da porta entreaberta
    line(k, 2.6, 'M218 58L176 65V138L218 136M218 158L176 160V236L218 244') + // almofadas da porta
    `<circle cx="172" cy="156" r="4.2" fill="${k}"/>` +              // maçaneta
    `<clipPath id="fresta"><rect x="0" y="0" width="160.5" height="266"/></clipPath>` +
    `<g clip-path="url(#fresta)">` +
      line(k, 3.4, 'M168 176C140 170 110 178 100 202C94 218 98 238 112 250C122 258 138 262 160 263') + // contorno da cabeça
      line(k, 3.4, 'M132 178C116 180 106 196 108 214C110 224 116 226 121 218C124 208 126 194 132 178Z') + // orelha
      `<g transform="translate(114 214) scale(.46)">${focinho(k).replace('stroke-width="5"', 'stroke-width="7.4"')}</g>` +
      line(k, 3.2, 'M143 204Q149 199 155 204') +                     // olho
    `</g>` +
    line(k, 3.4, 'M104 280H196') +                                   // capacho
    text(150, 322, 'O melhor momento do dia', { size: 25, weight: 800, len: 262, ink: k }) +
    text(150, 356, 'é chegar em casa.', { size: 25, weight: 800, len: 192, ink: k }) },
  'selo-patas': { vb: [120, 120], titulo: 'Selo Patas que Transformam — 2 cores', cores: 2, draw: (k, a) => seloPatas(k, a) },
  'horizonte': { vb: [320, 290], titulo: 'Horizonte — cão e gato olhando o sol nascer — 2 cores', cores: 2, draw: (k, a) => `<g transform="translate(0 -110)">${horizonte(k, a)}</g>` },
  'trilha': { vb: [232, 76], titulo: 'Trilha — quatro pegadas que chegam em casa — 2 cores', cores: 2, draw: trilha },
  'recomeco': { vb: [300, 156], titulo: 'Todo recomeço tem quatro patas.', draw: (k) => recomeco(k) },
  'selo-grande': { vb: [320, 404], titulo: 'Selo grande com a frase da campanha — 2 cores', cores: 2, draw: seloGrande },
  'linguagem': { vb: [360, 424], titulo: 'Linguagem do afeto — seis gestos de confiança', draw: (k) => {
    let s = text(180, 44, 'Linguagem do afeto', { serif: true, italic: true, size: 34, weight: 500, len: 280, ink: k });
    Object.entries(ICONS).forEach(([cap, fn], i) => {
      const cx = 60 + (i % 3) * 120, cy = 118 + Math.floor(i / 3) * 150;
      s += `<g transform="translate(${cx} ${cy})">${fn(k)}</g>`;
      s += text(cx, cy + 66, cap, { size: 14, weight: 700, len: cap.length > 13 ? 112 : undefined, ink: k });
    });
    s += line(k, 1.6, 'M120 382H240');
    s += text(180, 410, 'PET LOVER · POR TRÁS DO FOCINHO', { size: 11, weight: 700, len: 236, adjust: 'spacing', ink: k });
    return s; } },
};

function artSvg(key, malha) {
  const A = ARTS[key], ink = INK[malha], acc = ACC[malha];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A.vb[0]} ${A.vb[1]}" width="${A.vb[0]}" height="${A.vb[1]}">` +
    `<title>${esc(A.titulo)} — arte para malha ${malha} (tinta ${ink}${A.cores === 2 ? ` + ${acc}` : ''}). PROPOSTA, não é arquivo final de produção.</title>` +
    A.draw(ink, acc) + `</svg>\n`;
}

// ------------------------------------------------------------------ peças (mockups 800 x 1000)
const BG = '#ECE7DF';
function tones(hex) {
  const dark = COLORS && Object.values(COLORS).find((c) => c.hex === hex)?.malha === 'escura';
  return {
    f: hex,
    edge: dark ? mix(hex, '#000000', 0.25) : mix(hex, '#000000', 0.16),
    seam: dark ? mix(hex, '#FFFFFF', 0.14) : mix(hex, '#000000', 0.13),
    shade: dark ? mix(hex, '#000000', 0.22) : mix(hex, '#000000', 0.08),
    deep: dark ? mix(hex, '#000000', 0.45) : mix(hex, '#000000', 0.30),
    rib: dark ? mix(hex, '#000000', 0.10) : mix(hex, '#000000', 0.05),
  };
}
const fill = (d, c, extra = '') => `<path d="${d}" fill="${c}"${extra}/>`;
const stroke = (d, c, w, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
const dash = (d, c, w = 1.4) => stroke(d, c, w, ' stroke-dasharray="5 4"');
function ribLines(x0, x1, y0, y1, c, step = 7) {
  let d = '';
  for (let x = x0 + step; x < x1 - 2; x += step) d += `M${n(x)} ${y0 + 3}V${y1 - 3}`;
  return stroke(d, c, 1, ' opacity=".55"');
}

const TEE_BODY = 'M345 168L232 190L118 300L168 354L226 318C229 450 228 580 226 700C340 712 460 712 574 700C572 580 571 450 574 318L632 354L682 300L568 190L455 168C440 206 360 206 345 168Z';
function tee(t, lado) {
  let s = fill(TEE_BODY, t.f, ` stroke="${t.edge}" stroke-width="1.6" stroke-linejoin="round"`);
  // sombras suaves de caimento
  s += stroke('M228 330C248 400 256 500 252 620', t.shade, 16, ' opacity=".45"') + stroke('M572 330C552 400 544 500 548 620', t.shade, 16, ' opacity=".45"');
  s += stroke('M232 190C244 240 240 290 226 318M568 190C556 240 560 290 574 318', t.seam, 1.6); // costura da manga
  s += dash('M130 289L180 342M670 289L620 342', t.seam); // barra da manga
  s += dash('M228 686C340 697 460 697 572 686', t.seam); // barra
  if (lado === 'frente') {
    s += fill('M345 168C372 158 428 158 455 168C440 206 360 206 345 168Z', t.deep); // interior da gola
    s += stroke('M346 170C362 212 438 212 454 170', t.rib, 13) + stroke('M351 176C368 204 432 204 449 176', t.seam, 1, ' opacity=".7"');
    s += stroke('M347 169C372 160 428 160 453 169', t.rib, 6);
  } else {
    s += stroke('M346 169C370 186 430 186 454 169', t.rib, 10) + stroke('M350 175C372 189 428 189 450 175', t.seam, 1, ' opacity=".7"');
  }
  return s;
}

const HOOD_BODY = 'M318 232L244 238C214 246 192 264 178 300L120 640L184 646L232 380C236 480 236 600 234 690H566C564 600 564 480 568 380L616 646L680 640L622 300C608 264 586 246 556 238L482 232Z';
function cuffRibs(x0, y0, x1, y1, h, c) { // linhas verticais num punho em leve diagonal
  let d = '';
  for (let i = 1; i < 7; i++) { const x = x0 + ((x1 - x0) * i) / 7, y = y0 + ((y1 - y0) * i) / 7; d += `M${n(x)} ${n(y + 5)}L${n(x - 1)} ${n(y + h - 5)}`; }
  return stroke(d, c, 1, ' opacity=".55"');
}
function hoodie(t, lado) {
  let s = '';
  if (lado === 'frente') s += fill('M318 238C298 130 340 78 400 78C460 78 502 130 482 238Z', t.f, ` stroke="${t.edge}" stroke-width="1.6"`);
  s += fill(HOOD_BODY, t.f, ` stroke="${t.edge}" stroke-width="1.6" stroke-linejoin="round"`);
  s += stroke('M234 392C252 460 260 560 256 660', t.shade, 16, ' opacity=".45"') + stroke('M566 392C548 460 540 560 544 660', t.shade, 16, ' opacity=".45"');
  s += stroke('M246 238C246 290 240 340 232 380M554 238C554 290 560 340 568 380', t.seam, 1.6);
  // punhos e barra canelados
  s += fill('M120 640L184 646L182 706L116 700Z', t.rib, ` stroke="${t.edge}" stroke-width="1.4"`) + cuffRibs(120, 640, 184, 646, 60, t.seam);
  s += fill('M680 640L616 646L618 706L684 700Z', t.rib, ` stroke="${t.edge}" stroke-width="1.4"`) + cuffRibs(616, 646, 680, 640, 60, t.seam);
  s += fill('M234 690H566V752C460 758 340 758 234 752Z', t.rib, ` stroke="${t.edge}" stroke-width="1.4"`);
  s += ribLines(234, 566, 690, 754, t.seam);
  if (lado === 'frente') {
    s += fill('M334 240C328 150 360 116 400 116C440 116 472 150 466 240C452 282 424 304 400 316C376 304 348 282 334 240Z', t.deep); // interior do capuz
    s += stroke('M334 240C328 150 360 116 400 116C440 116 472 150 466 240', t.f, 14) + stroke('M326 240C320 146 356 108 400 108C444 108 480 146 474 240', t.seam, 1.2, ' opacity=".8"');
    s += fill('M334 236C346 282 374 306 412 324L420 312C392 298 360 276 346 236Z', t.f, ` stroke="${t.edge}" stroke-width="1.2"`);
    s += fill('M466 236C454 282 426 306 388 324L380 312C408 298 440 276 454 236Z', t.f, ` stroke="${t.edge}" stroke-width="1.2"`);
    s += stroke('M386 300C383 330 381 360 383 392M414 300C417 330 419 360 417 392', t.rib, 5);
    s += `<rect x="378.5" y="388" width="9" height="16" rx="2" fill="${t.deep}"/><rect x="412.5" y="388" width="9" height="16" rx="2" fill="${t.deep}"/>`;
    s += `<circle cx="386" cy="298" r="4.5" fill="none" stroke="${t.seam}" stroke-width="1.6"/><circle cx="414" cy="298" r="4.5" fill="none" stroke="${t.seam}" stroke-width="1.6"/>`;
    s += fill('M302 520H498L536 600V688H264V600Z', t.f, ` stroke="${t.edge}" stroke-width="1.4" stroke-linejoin="round"`); // bolso canguru
    s += stroke('M302 520L264 600M498 520L536 600', t.deep, 3, ' opacity=".7"');
    s += dash('M306 528H494M272 604V682M528 604V682', t.seam);
  } else {
    s += fill('M321 236C300 122 344 70 400 70C456 70 500 122 479 236C468 300 438 336 400 342C362 336 332 300 321 236Z', t.shade, ' transform="translate(0 7)" opacity=".7"');
    s += fill('M321 236C300 122 344 70 400 70C456 70 500 122 479 236C468 300 438 336 400 342C362 336 332 300 321 236Z', t.f, ` stroke="${t.edge}" stroke-width="1.6"`);
    s += stroke('M400 72C403 180 402 280 400 340', t.seam, 1.6);
  }
  return s;
}

function capFront(t) {
  // aba curva vista de frente: arco que desce nas laterais
  let s = '';
  s += fill('M244 548C320 572 480 572 556 548C574 584 570 622 548 636C484 656 316 656 252 636C230 622 226 584 244 548Z', t.f, ` stroke="${t.edge}" stroke-width="1.6"`);
  s += fill('M252 636C316 656 484 656 548 636C546 642 540 646 532 648C470 664 330 664 268 648C260 646 254 642 252 636Z', t.deep, ' opacity=".55"'); // espessura/sombra sob a aba
  s += dash('M252 580C250 604 256 620 266 626C330 642 470 642 534 626C544 620 550 604 548 580', t.seam) + dash('M262 590C262 604 266 612 276 616C336 630 464 630 524 616C534 612 538 604 538 590', t.seam);
  s += fill('M228 560C224 444 300 362 400 358C500 362 576 444 572 560C500 572 300 572 228 560Z', t.f, ` stroke="${t.edge}" stroke-width="1.6"`); // copa
  s += stroke('M238 530C236 460 272 404 330 380', t.shade, 22, ' opacity=".35"') + stroke('M562 530C564 460 528 404 470 380', t.shade, 22, ' opacity=".35"');
  s += stroke('M400 362C402 430 401 500 400 566M400 362C330 384 284 466 272 566M400 362C470 384 516 466 528 566', t.seam, 1.6);
  s += dash('M394 374C396 430 395 500 394 562M406 374C408 430 407 500 406 562', t.seam, 1.1);
  s += stroke('M230 556C300 570 500 570 570 556', t.shade, 6) + stroke('M210 554C290 578 510 578 590 554', t.edge, 1.2);
  s += `<ellipse cx="400" cy="359" rx="15" ry="6.5" fill="${t.f}" stroke="${t.edge}" stroke-width="1.4"/>`;
  s += `<circle cx="304" cy="436" r="4.2" fill="${t.deep}" stroke="${t.seam}" stroke-width="2"/><circle cx="496" cy="436" r="4.2" fill="${t.deep}" stroke="${t.seam}" stroke-width="2"/>`;
  return s;
}
function capSide(t) {
  let s = fill('M262 588C206 588 118 604 66 630C58 640 70 648 86 646C146 642 214 630 270 614Z', t.f, ` stroke="${t.edge}" stroke-width="1.6" stroke-linejoin="round"`); // aba
  s += fill('M270 612C214 628 146 640 86 646C120 650 200 642 262 626Z', t.deep, ' opacity=".6"');
  s += dash('M248 596C196 600 128 614 84 632', t.seam) + dash('M252 606C200 612 136 624 96 638', t.seam);
  s += fill('M236 604C234 456 330 376 452 372C566 370 642 446 650 604C520 614 360 614 236 604Z', t.f, ` stroke="${t.edge}" stroke-width="1.6"`); // copa
  s += stroke('M604 450C628 494 640 540 642 590', t.shade, 26, ' opacity=".45"');
  s += stroke('M452 374C400 410 352 500 342 610M452 374C520 410 562 500 568 610', t.seam, 1.6);
  s += fill('M584 606C584 566 620 548 648 560L650 606Z', t.deep); // abertura traseira
  s += fill('M584 588L650 584V600L584 604Z', t.f, ` stroke="${t.edge}" stroke-width="1"`);
  s += `<rect x="600" y="582" width="14" height="22" rx="2" fill="#B9B3A8" stroke="#8D877C" stroke-width="1"/>`; // fivela metálica
  s += stroke('M238 600C400 612 560 612 648 602', t.edge, 1.2);
  s += `<ellipse cx="452" cy="372" rx="13" ry="5.5" fill="${t.f}" stroke="${t.edge}" stroke-width="1.4"/>`;
  s += `<circle cx="456" cy="446" r="4.2" fill="${t.deep}" stroke="${t.seam}" stroke-width="2"/>`;
  return s;
}

// posição da arte: centro x, topo y (ou centro y), px por cm
const PLACE = {
  camiseta: { pxcm: 6.7, dy: 80, 'peito-esq': { cx: 484, cy: 296 }, 'peito-trilha': { cx: 440, cy: 300 }, 'peito-centro': { cx: 400, top: 262 }, 'costas-gola': { cx: 400, top: 212 }, 'costas-centro': { cx: 400, top: 244 } },
  moletom: { pxcm: 5.6, dy: 70, 'peito-esq': { cx: 482, cy: 368 }, 'peito-centro': { cx: 400, top: 420 }, 'costas-gola': { cx: 400, top: 362 }, 'costas-centro': { cx: 400, top: 380 } },
  bone: { pxcm: 17, dy: 0, 'bone-frente': { cx: 400, cy: 476 }, 'bone-lateral': { cx: 456, cy: 516 } },
};
const FLOOR = { camiseta: [806, 300], moletom: [842, 300], bone: [668, 230] };

function placeArt(tipo, spec, malha) {
  const A = ARTS[spec.a], P = PLACE[tipo], p = P[spec.pos];
  const w = spec.cm * P.pxcm, h = (w * A.vb[1]) / A.vb[0];
  const x = p.cx - w / 2, y = p.top !== undefined ? p.top : p.cy - h / 2;
  const filt = spec.tec === 'bordado' ? ' filter="url(#bordado)"' : ' opacity=".94"';
  // ids únicos para clipPaths internos ao aninhar
  const body = A.draw(INK[malha], ACC[malha]).replace(/id="fresta"/g, 'id="fresta-m"').replace(/url\(#fresta\)/g, 'url(#fresta-m)');
  return `<g${filt}><svg x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" viewBox="0 0 ${A.vb[0]} ${A.vb[1]}" overflow="visible">${body}</svg></g>`;
}

function mockupSvg(item, cor, lado) {
  const c = COLORS[cor], t = tones(c.hex), spec = item.lados[lado];
  const nomeLado = { frente: 'frente', costas: 'costas', lateral: 'lateral' }[lado];
  let garment = item.tipo === 'camiseta' ? tee(t, lado) : item.tipo === 'moletom' ? hoodie(t, lado) : lado === 'frente' ? capFront(t) : capSide(t);
  const [floorY, floorRx] = FLOOR[item.tipo], dy = PLACE[item.tipo].dy;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1000" width="800" height="1000">` +
    `<title>${esc(item.id)} — ${c.nome} — ${nomeLado} (mockup de proposta, não aprovado)</title>` +
    `<defs><filter id="sombra" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#3B2F25" flood-opacity=".16"/></filter>` +
    `<filter id="bordado" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx=".5" dy=".9" stdDeviation=".45" flood-color="#000" flood-opacity=".45"/></filter></defs>` +
    `<rect width="800" height="1000" fill="${BG}"/>` +
    `<ellipse cx="400" cy="${floorY}" rx="${floorRx}" ry="16" fill="#3B2F25" opacity=".06"/>` +
    `<g transform="translate(0 ${dy})"><g filter="url(#sombra)">${garment}</g>` +
    placeArt(item.tipo, spec, c.malha) + `</g>` +
    `<text x="772" y="972" font-family="${SANS}" font-size="13" font-weight="700" letter-spacing="1.5" text-anchor="end" fill="#9A9083">PROPOSTA · ${esc(c.nome.toUpperCase())} · ${esc(nomeLado.toUpperCase())}</text>` +
    `</svg>\n`;
}

// ------------------------------------------------------------------ prancha de aprovação
// Lê nome / conceito / técnica / tamanhos do data/collection.yaml (parser mínimo, só leitura).
function readCollection() {
  const src = readFileSync(join(ROOT, 'data', 'collection.yaml'), 'utf8');
  const out = {}; let cur = null;
  const val = (v) => { v = v.trim(); if (v.startsWith('"')) return v.slice(1, v.lastIndexOf('"')); if (v.startsWith('[')) return v.slice(1, v.indexOf(']')).split(',').map((x) => x.trim()); return v.replace(/\s+#.*$/, ''); };
  let defSizes = ['P', 'M', 'G', 'GG', 'XG'];
  for (const ln of src.split(/\r?\n/)) {
    let m;
    if ((m = ln.match(/^\s+tamanhos_adulto:\s*(.*)$/))) defSizes = val(m[1]);
    if ((m = ln.match(/^  - id:\s*(\S+)/))) { cur = out[m[1]] = {}; continue; }
    if (cur && (m = ln.match(/^    (\w+):\s*(.*)$/))) cur[m[1]] = val(m[2]);
  }
  for (const k in out) if (!out[k].tamanhos) out[k].tamanhos = defSizes;
  return out;
}

const NOTES = {
  'cam-focinho': 'Costas: assinatura em silk a 8 cm — a linha “POR TRÁS DO FOCINHO” fica no limite de 1,2 mm de traço; confirmar com a estamparia ou subir para 9 cm.',
  'cam-chegar-em-casa': 'Frente com o focinho a 5 cm: narinas com vão de 4,5 mm (dentro da regra, mas no limite).',
  'cam-quem-tem-entende': 'O ponto final é o focinho na versão mini (traço grosso), para não sumir no silk.',
  'mol-pet-lover': 'A ficha técnica só descreve a frente. Para as costas, proposta OPCIONAL: focinho pequeno (4 cm, silk) abaixo do capuz — pode ser descartado sem afetar a frente.',
  'mol-orelhas': 'Costas em traço mais fino (proporcionalmente) que a frente bordada, com “POR TRÁS DO FOCINHO” embaixo, como selo.',
  'bone-focinho': 'A ficha só prevê bordado na frente. Lateral: proposta OPCIONAL do focinho mini (2,5 cm), igual ao do Boné Pet Lover, para unificar a linha de bonés.',
  'bone-pet-lover': 'ATENÇÃO: com traço de 2,5 mm e vãos de 4 mm, PET LOVER espaçado não cabe em 9 cm. A arte foi desenhada em 11,5 cm × 1,55 cm (letras em traço, já em curvas). Alternativa: manter 9 cm e aceitar vãos menores, a validar com o bordador. Lateral: focinho mini 2,5 cm sem narinas (narinas não caberiam nessa escala).',
  'bone-orelhas': 'A ficha só prevê bordado na frente. Lateral: proposta OPCIONAL do focinho mini (2,5 cm).',
};
const LADO_NOME = { frente: 'Frente', costas: 'Costas', lateral: 'Lateral' };
const TIPO_NOME = { camiseta: 'Camiseta', moletom: 'Moletom', bone: 'Boné' };

function writeBoard(items, arquivo, cab) {
  const col = readCollection();
  const rel = (r) => `../static/colecao/${r}`;
  let sections = '';
  for (const item of items) {
    const y = col[item.id] || {};
    const mock = item.cores.flatMap((cor) => Object.keys(item.lados).map((lado) =>
      `<figure><img src="${rel(`${item.id}/mockup-${cor}-${lado}.svg`)}" alt="${esc(y.nome)} — ${COLORS[cor].nome}, ${LADO_NOME[lado].toLowerCase()}" loading="lazy" width="800" height="1000"><figcaption>${COLORS[cor].nome} · ${LADO_NOME[lado]}</figcaption></figure>`)).join('');
    const arts = Object.entries(item.lados).map(([lado, s]) => {
      const A = ARTS[s.a];
      const alt = (s.cm * A.vb[1] / A.vb[0]).toFixed(1).replace('.', ',');
      return `<div class="arte"><h4>${LADO_NOME[lado]}${s.extra ? ' <span class="tag">opcional · fora da ficha</span>' : ''}</h4>` +
        `<p class="spec">${esc(A.titulo)} · ${s.tec === 'bordado' ? 'bordado' : 'silk'} ${A.cores === 2 ? '2 cores' : '1 cor'} · ${String(s.cm).replace('.', ',')} × ${alt} cm</p>` +
        `<div class="sw"><div class="clara"><img src="${rel(`${item.id}/arte-${lado}-clara.svg`)}" alt="Arte ${lado} para malha clara"><span>malha clara · café #4A3426${A.cores === 2 ? ' + terracota #B5532F' : ''}</span></div>` +
        `<div class="escura"><img src="${rel(`${item.id}/arte-${lado}-escura.svg`)}" alt="Arte ${lado} para malha escura"><span>malha escura · creme #F3E7D3${A.cores === 2 ? ' + âmbar #F4A62A' : ''}</span></div></div></div>`;
    }).join('');
    const cores = item.cores.map((c) => `<li><i style="background:${COLORS[c].hex}"></i>${COLORS[c].nome} <small>(${COLORS[c].malha})</small></li>`).join('');
    const tam = Array.isArray(y.tamanhos) ? y.tamanhos.join(' · ') : y.tamanhos;
    const check = ['Aprovar', 'Alterar', 'Refazer', 'Descartar'].map((o) => `<label><input type="radio" name="d-${item.id}"> ${o}</label>`).join('');
    sections += `<section id="${item.id}"><header><p class="kick">${TIPO_NOME[item.tipo]} · <code>${item.id}</code></p><h2>${esc(y.nome || item.id)}</h2></header>` +
      `<div class="info"><p class="conceito">${esc(y.conceito || '')}</p><dl><dt>Técnica</dt><dd>${esc(y.tecnica || '')}</dd><dt>Cores</dt><dd><ul class="cores">${cores}</ul></dd><dt>Tamanhos</dt><dd>${esc(tam || '')}</dd></dl>` +
      (NOTES[item.id] ? `<p class="nota">${esc(NOTES[item.id])}</p>` : '') + `</div>` +
      `<h3>Mockups</h3><div class="mocks">${mock}</div><h3>Artes (vetor, 1 cor)</h3><div class="artes">${arts}</div>` +
      `<div class="decisao"><strong>Decisão:</strong> ${check}</div></section>`;
  }
  const toc = items.map((i) => `<a href="#${i.id}">${esc(col[i.id]?.nome || i.id)}</a>`).join('');
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${cab.titulo} — aprovação</title>
<style>
:root{--bg:#F6F2EC;--ink:#2A1D1B;--mut:#6E6258;--line:#DDD4C8;--card:#FFFDF9;--amber:#F4A62A;--warn:#9A3B1E}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 'Atkinson Hyperlegible',Arial,sans-serif}
.top{background:var(--ink);color:#F3E7D3;padding:20px 16px}.top .w{max-width:1180px;margin:auto}
.alerta{display:inline-block;background:var(--amber);color:var(--ink);font-weight:800;letter-spacing:.04em;padding:8px 12px;border-radius:4px;font-size:14px}
h1{font-family:Fraunces,Georgia,serif;font-style:italic;font-weight:500;font-size:clamp(28px,6vw,44px);margin:14px 0 6px}
.top p{margin:6px 0;color:#E5D6BF;max-width:860px}
main{max-width:1180px;margin:auto;padding:16px}
.regras{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:14px 16px;font-size:14px;color:var(--mut)}
.regras strong{color:var(--ink)}
nav{display:flex;flex-wrap:wrap;gap:6px;margin:16px 0}nav a{font-size:13px;color:var(--ink);text-decoration:none;border:1px solid var(--line);background:var(--card);padding:4px 10px;border-radius:99px}
section{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px 16px;margin:22px 0}
.kick{margin:0;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut)}
h2{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:26px;margin:2px 0 10px}
h3{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:var(--mut);margin:22px 0 10px;border-top:1px solid var(--line);padding-top:14px}
.conceito{font-family:Fraunces,Georgia,serif;font-style:italic;font-size:18px;margin:0 0 10px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:0;font-size:14px}dt{color:var(--mut)}dd{margin:0}
.cores{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px}.cores i{display:inline-block;width:14px;height:14px;border-radius:50%;border:1px solid #0003;vertical-align:-2px;margin-right:5px}
.nota{background:#FBEFE6;border-left:3px solid var(--warn);padding:8px 12px;font-size:14px;margin:12px 0 0}
.mocks{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px}
figure{margin:0}figure img{width:100%;height:auto;display:block;border-radius:6px}figcaption{font-size:12px;color:var(--mut);margin-top:4px}
.artes{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}
.arte h4{margin:0;font-size:15px}.spec{margin:2px 0 8px;font-size:13px;color:var(--mut)}
.tag{font-size:11px;font-weight:700;background:#FBEFE6;color:var(--warn);padding:2px 6px;border-radius:3px;vertical-align:2px}
.sw{display:grid;grid-template-columns:1fr 1fr;gap:8px}.sw>div{border-radius:6px;padding:14px;display:flex;flex-direction:column;align-items:center;gap:8px}
.sw img{width:100%;height:130px;object-fit:contain}.sw span{font-size:11px}
.clara{background:#F1ECE2;color:#6E6258;border:1px solid var(--line)}.escura{background:#1E1E1E;color:#BFB3A2}
.decisao{margin-top:18px;padding:12px;border:1px dashed var(--mut);border-radius:6px;display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;font-size:15px}
.decisao label{cursor:pointer}
footer{max-width:1180px;margin:auto;padding:8px 16px 40px;color:var(--mut);font-size:13px}
@media (max-width:520px){.mocks{grid-template-columns:repeat(2,1fr)}.sw img{height:100px}}
</style></head><body>
<div class="top"><div class="w"><span class="alerta">${cab.alerta}</span>
<h1>${cab.titulo}</h1>
<p>${cab.intro}</p></div></div>
<main>
<div class="regras"><strong>Sobre estes arquivos.</strong> Tudo aqui é proposta em vetor (SVG), desenhado do zero. Os textos usam as fontes Fraunces (itálico, assinatura) e Atkinson Hyperlegible (frases) como referência visual; <strong>nos arquivos finais de produção todo texto será convertido em curvas</strong> (o PET LOVER do boné já está desenhado em traço). Regras usadas: bordado com traço ≥ 2,5 mm, vãos ≥ 4 mm e letras ≥ 5 mm de altura; silk/DTF com traço ≥ 1,2 mm. Os mockups são ilustrações de posição e escala, não fotos. Medidas em cm são a largura da arte na peça.</div>
<nav>${toc}</nav>
${sections}
</main>
<footer>Gerado por <code>tools/colecao/gerar.mjs</code> — rode <code>node tools/colecao/gerar.mjs</code> para refazer artes, mockups e esta prancha. As marcações acima não são salvas: anote a decisão e envie.</footer>
</body></html>
`;
  const p = join(ROOT, 'docs', arquivo);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, html, 'utf8');
}

// ------------------------------------------------------------------ escrita + verificação
function wellFormed(xml) {
  // verificação simples de XML bem-formado: pilha de tags, atributos entre aspas, entidades válidas
  const body = xml.replace(/^<\?xml[^?]*\?>\s*/, '');
  const re = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|<!--[\s\S]*?-->|<|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g;
  const stack = []; let m, roots = 0;
  while ((m = re.exec(body))) {
    if (m[0].startsWith('<!--')) continue;
    if (m[0] === '<') return `"<" solto na posição ${m.index}`;
    if (m[0].startsWith('&')) return `entidade inválida na posição ${m.index}`;
    const [, close, name, , self] = m;
    if (close) { if (stack.pop() !== name) return `fechamento inesperado </${name}>`; if (!stack.length) roots++; }
    else if (!self) stack.push(name);
    else if (!stack.length) roots++;
  }
  if (stack.length) return `tags não fechadas: ${stack.join(', ')}`;
  if (roots !== 1) return `esperado 1 elemento raiz, achei ${roots}`;
  return null;
}

const expected = [];
const written = [];
function write(rel, content) {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content, 'utf8');
  written.push(p);
}

for (const item of ITEMS) {
  for (const [lado, spec] of Object.entries(item.lados)) {
    for (const malha of ['clara', 'escura']) {
      const rel = `${item.id}/arte-${lado}-${malha}.svg`;
      expected.push(rel); write(rel, artSvg(spec.a, malha));
    }
    for (const cor of item.cores) {
      const rel = `${item.id}/mockup-${cor}-${lado}.svg`;
      expected.push(rel); write(rel, mockupSvg(item, cor, lado));
    }
  }
}

// pranchas de aprovação (uma por coleção)
writeBoard(ITEMS.filter((i) => !i.colecao), 'colecao-aprovacao.html', {
  titulo: 'Pet Lover — Por Trás do Focinho', alerta: 'PROPOSTA PARA APROVAÇÃO — nenhum modelo aprovado, nenhum arquivo final de produção',
  intro: '11 modelos (5 camisetas, 3 moletons, 3 bonés). Frente discreta, costas contam a história. Uma cor de tinta por peça, sem degradê: café #4A3426 em malha clara, creme #F3E7D3 em malha escura.' });
writeBoard(ITEMS.filter((i) => i.colecao === 'patas'), 'colecao-patas-aprovacao.html', {
  titulo: 'Patas que Transformam — Coleção 01 · Amor que Transforma', alerta: 'PROPOSTA PARA APROVAÇÃO — coleção premium, nenhum modelo aprovado',
  intro: '4 modelos premium (2 camisetas, 1 moletom, 1 boné). Malha pesada, bordado em 2 cores, edição numerada de 100 peças por modelo, caixa de presente e doação fixa por peça para ações de apoio animal. Duas cores de tinta: café #4A3426 + terracota #B5532F em malha clara; creme #F3E7D3 + âmbar #F4A62A em malha escura.' });

let problems = 0;
const missing = expected.filter((r) => !existsSync(join(OUT, r)));
for (const r of missing) { console.log('FALTANDO', r); problems++; }
for (const p of written.filter((p) => p.endsWith('.svg'))) {
  const xml = readFileSync(p, 'utf8');
  const err = wellFormed(xml);
  const kb = statSync(p).size / 1024;
  if (err) { console.log('XML INVÁLIDO', p, err); problems++; }
  if (kb >= 60) { console.log('GRANDE DEMAIS', p, kb.toFixed(1), 'KB'); problems++; }
  if (/<image|xlink:href|href="http|@import|url\((?!#)/.test(xml)) { console.log('REFERÊNCIA EXTERNA', p); problems++; }
  if (!/viewBox="/.test(xml)) { console.log('SEM viewBox', p); problems++; }
}
const perModel = Object.fromEntries(ITEMS.map((i) => [i.id, expected.filter((r) => r.startsWith(i.id + '/')).length]));
console.log(`SVGs esperados: ${expected.length} · escritos: ${written.length} · problemas: ${problems}`);
console.log(perModel);
process.exitCode = problems ? 1 : 0;
