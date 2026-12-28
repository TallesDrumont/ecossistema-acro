/* =====================================================================
   IMAGEM 3D DO ITEM (Proposta Técnica)
   Desenha no próprio navegador um modelo 3D ilustrativo do item, a partir
   dos campos preenchidos (tipo, modelo, cor, acabamento, medidas). Não usa
   servidor, chave nem serviço pago. Biblioteca: three.js r160 (MIT), em
   assets/vendor/three.module.min.js, carregada só quando há item.
   • Referência: Catálogo Técnico ACRO (formas, cores por linha, tipos de laço e medidas).
   • MODELOS: um desenho por tipo; recebe f(campo) e devolve um grupo 3D.
   • Texto livre (Cordas, Outros, campo ITEM): o tipo é achado por palavras.
   • Sem modelo para o item: devolve null e a proposta segue sem imagem.
   ===================================================================== */
const LIB3D = '../../assets/vendor/three.module.min.js';
const LARG = 1400, ALT = 900; // 14:9, a proporção usada pelo gerador do Word
let T = null, motor = null;
const PI = Math.PI;

// ---------------------------------------------------------------- materiais
let cacheMat = {};
const mat = (nome, cria) => (cacheMat[nome] ||= cria());
const metalCor = (cor, rough, metal = 1) => mat(`m${cor}|${rough}|${metal}`, () => new T.MeshStandardMaterial({ color: cor, roughness: rough, metalness: metal }));
const pintura = (cor, rough = 0.42) => mat(`p${cor}|${rough}`, () => new T.MeshPhysicalMaterial({ color: cor, roughness: rough, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3 }));
const fosco = (cor) => mat(`f${cor}`, () => new T.MeshStandardMaterial({ color: cor, roughness: 0.85, metalness: 0 }));
const ACO = () => metalCor(0xc0c3c5, 0.34), ESCURO = () => metalCor(0x4a4f54, 0.5);
// Cores do catálogo: vermelho (ganchos e anéis de laço), amarelo (Grau 8), laranja (Grau 10 e talhas), azul (soquetes), amarelo-limão (dispositivos)
const VERMELHO = () => pintura(0xc4161c, 0.36), G8 = () => pintura(0xf0a30a, 0.36), G10 = () => pintura(0xe8571a, 0.36), AZUL = () => pintura(0x1f5597, 0.32), LIMAO = () => pintura(0xe6d817, 0.4), PRETO = () => pintura(0x1d1e20, 0.45);
const grau = (f) => { const x = f('GRAU') || f('GRAU / TIPO'), k = /(?:GRAU|\bG)\s*-?\s*(8|10|12)\b/.exec(x) || /^(8|10|12)$/.exec(x); return k ? +k[1] : 0; };
/** Aspecto do metal conforme MATERIAL e ACABAMENTO; a pintura segue o grau ou a cor usual da peça. */
function metal(f, padrao = ACO(), tinta = VERMELHO()) {
  const m = f('MATERIAL'), a = f('ACABAMENTO'), g = grau(f);
  if (/COBRE/.test(m)) return metalCor(0xc77a4a, 0.3);
  if (/EPOXI|PINTAD|PINTURA/.test(a)) return g === 10 ? G10() : g === 8 ? G8() : tinta;
  if (/OXIDADO|PRETO/.test(a)) return metalCor(0x2b2d30, 0.48, 0.85);
  if (/FOGO/.test(a)) return metalCor(0xa3a9ad, 0.56);
  if (/ELETROLITICO|GALVANIZAD/.test(a)) return metalCor(0xc3cad0, 0.38);
  if (/INOX/.test(m)) return metalCor(0xd9dde0, 0.2);
  if (/ALUMINIO/.test(m)) return metalCor(0xdcdfe1, 0.42);
  if (/POLIDO/.test(a)) return metalCor(0xc6cbcf, 0.24);
  return padrao;
}
/** Textura de faixas (fios do cabo, trama da cinta). */
const faixas = (nome, w, h, pinta, rx = 1, ry = 1) => mat(`t${nome}`, () => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; pinta(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t;
});
const texFio = () => faixas('fio', 32, 4, (g, w, h) => { for (let x = 0; x < w; x++) { const b = Math.round(255 * (0.16 + 0.84 * Math.sin(PI * (x + 0.5) / w) ** 0.55)); g.fillStyle = `rgb(${b},${b},${b})`; g.fillRect(x, 0, 1, h); } });
const comFios = (base, forca = 3) => mat(`fios${base.uuid}${forca}`, () => { const m = base.clone(); m.map = texFio(); m.bumpMap = texFio(); m.bumpScale = forca; return m; });
const texTrama = () => faixas('trama', 128, 32, (g, w, h) => {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) { const b = (x / 4 + y / 4) % 2 ? 255 : 214; g.fillStyle = `rgb(${b},${b},${b})`; g.fillRect(x, y, 4, 4); }
  g.fillStyle = 'rgba(0,0,0,.3)'; for (const x of [10, 24, 40, 54, 74, 88, 104, 118]) g.fillRect(x, 0, 2, h);
});
const tecido = (cor) => mat(`tec${cor}`, () => new T.MeshStandardMaterial({ color: cor, roughness: 0.82, metalness: 0, map: texTrama(), bumpMap: texTrama(), bumpScale: 1.2 }));

// ---------------------------------------------------------------- geometria
const V = (x, y, z = 0) => new T.Vector3(x, y, z);
/** Grupo cujo add aceita listas aninhadas e ignora itens vazios. */
const grupo = (...xs) => { const g = new T.Group(), junta = g.add; g.add = (...ys) => { ys.flat(9).filter(Boolean).forEach((y) => junta.call(g, y)); return g; }; return g.add(xs); };
const poe = (o, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, e = 1) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); if (e !== 1) o.scale.setScalar(e); return o; };
const malha = (g, m) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
const linha = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
const arco = (cx, cy, r, a0, a1, n = 24, z = 0) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return V(cx + r * Math.cos(a), cy + r * Math.sin(a), z); });
/** Curva suave pelos pontos de controle, com espaçamento uniforme. */
const suave = (cs, n = 90, fechado = false) => { const p = new T.CatmullRomCurve3(cs.map((c) => (Array.isArray(c) ? V(...c) : c)), fechado, 'centripetal').getSpacedPoints(n); if (fechado) p.pop(); return p; };
const compr = (ps) => ps.reduce((s, p, i) => (i ? s + p.distanceTo(ps[i - 1]) : 0), 0);
/** Quadros (tangente, normal, binormal) por transporte paralelo. Em curvas no plano XY a normal é Z. */
function quadros(ps, fechado) {
  const n = ps.length, t = ps.map((p, i) => { const a = ps[fechado ? (i - 1 + n) % n : Math.max(0, i - 1)], b = ps[fechado ? (i + 1) % n : Math.min(n - 1, i + 1)]; return b.clone().sub(a).normalize(); });
  let no = V(0, 0, 1); if (Math.abs(t[0].z) > 0.8) no = V(1, 0, 0);
  no.addScaledVector(t[0], -no.dot(t[0])).normalize();
  const N = [no.clone()];
  for (let i = 1; i < n; i++) { no = no.clone().addScaledVector(t[i], -no.dot(t[i])).normalize(); N.push(no); }
  return { t, n: N, b: t.map((x, i) => x.clone().cross(N[i])) };
}
const circulo = (m) => Array.from({ length: m }, (_, j) => [Math.cos(2 * PI * j / m), Math.sin(2 * PI * j / m)]);
/** Varre uma seção pela curva. r: número ou função(t); esc(t): [escala em Z, escala no plano]; uv: [voltas em volta, giro ao longo]. */
function varre(ps, r, m, { fechado = false, secao = null, lados = 14, esc = null, uv = [1, 1], tampa = true } = {}) {
  const Q = quadros(ps, fechado), S = secao || circulo(lados), k = S.length, n = ps.length, pos = [], tex = [], idx = [];
  const aneis = fechado ? n + 1 : n;
  for (let i = 0; i < aneis; i++) {
    const c = i % n, tt = i / (aneis - 1), R = typeof r === 'function' ? r(tt) : r, e = esc ? esc(tt) : [1, 1];
    for (let j = 0; j <= k; j++) {
      const [a, b] = S[j % k], p = ps[c];
      pos.push(p.x + R * (a * e[0] * Q.n[c].x + b * e[1] * Q.b[c].x), p.y + R * (a * e[0] * Q.n[c].y + b * e[1] * Q.b[c].y), p.z + R * (a * e[0] * Q.n[c].z + b * e[1] * Q.b[c].z));
      tex.push(uv[0] * j / k + uv[1] * tt, uv[2] ? uv[2] * tt : tt);
      if (i < aneis - 1 && j < k) { const A = i * (k + 1) + j, B = A + k + 1; idx.push(A, A + 1, B, B, A + 1, B + 1); }
    }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(tex, 2)); g.setIndex(idx); g.computeVertexNormals();
  const nn = g.attributes.normal; // emenda da seção
  for (let i = 0; i < aneis; i++) { const A = i * (k + 1), B = A + k; const x = nn.getX(A) + nn.getX(B), y = nn.getY(A) + nn.getY(B), z = nn.getZ(A) + nn.getZ(B), l = Math.hypot(x, y, z) || 1; for (const q of [A, B]) nn.setXYZ(q, x / l, y / l, z / l); }
  const o = malha(g, m);
  if (fechado || !tampa || secao) return o;
  const pontas = [[0, 0], [n - 1, 1]].map(([i, tt]) => { const R = typeof r === 'function' ? r(tt) : r, e = esc ? esc(tt) : [1, 1]; const s = malha(new T.SphereGeometry(1, lados, 10), m); s.position.copy(ps[i]); s.scale.set(R * e[1], R * e[1], R * e[0]); return s; });
  return grupo(o, pontas);
}
const cil = (r, h, m, r2 = r, s = 48) => malha(new T.CylinderGeometry(r2, r, h, s), m);
// eixo X (r na ponta +X, r2 na ponta -X) e eixo Z, dentro de um grupo para poder posicionar
const cilX = (r, h, m, r2 = r) => grupo(poe(cil(r, h, m, r2), 0, 0, 0, 0, 0, PI / 2));
const cilZ = (r, h, m, r2 = r) => grupo(poe(cil(r, h, m, r2), 0, 0, 0, PI / 2));
const toro = (R, r, m) => malha(new T.TorusGeometry(R, r, 20, 72), m);
/** Extrusão centrada em Z com bordas quebradas. furos: [x,y,r] ou { pts }. */
function ext(pts, h, m, bis = 0.06, furos = []) {
  const s = pts instanceof T.Shape ? pts : new T.Shape(pts.map((p) => new T.Vector2(p.x ?? p[0], p.y ?? p[1])));
  furos.forEach((u) => { const c = new T.Path(); if (u.pts) c.setFromPoints(u.pts.map((q) => new T.Vector2(q.x, q.y))); else c.absarc(u[0], u[1], u[2], 0, 2 * PI, true); s.holes.push(c); });
  const g = new T.ExtrudeGeometry(s, { depth: Math.max(0.01, h - 2 * bis), bevelEnabled: bis > 0, bevelSize: bis, bevelThickness: bis, bevelOffset: -bis, bevelSegments: 3, curveSegments: 40 });
  g.translate(0, 0, -(h - 2 * bis) / 2); return malha(macio(g), m);
}
/** Suaviza as normais entre faces quase alinhadas: curvas lisas, quinas vivas. */
function macio(g, quina = 0.62) {
  const p = g.attributes.position.array, n = p.length / 3, fn = new Float32Array(n), fc = [], por = new Map(), lim2 = Math.cos(quina), nor = new Float32Array(p.length);
  for (let i = 0; i < n; i += 3) { const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, d = Math.hypot(x, y, z) || 1; fc.push([x, y, z, x / d, y / d, z / d]); }
  const ch = (i) => `${Math.round(p[i * 3] * 1e3)}|${Math.round(p[i * 3 + 1] * 1e3)}|${Math.round(p[i * 3 + 2] * 1e3)}`;
  for (let i = 0; i < n; i++) { const k = ch(i); (por.get(k) || por.set(k, []).get(k)).push((i / 3) | 0); }
  for (let i = 0; i < n; i++) { const f0 = fc[(i / 3) | 0]; let x = 0, y = 0, z = 0; for (const j of por.get(ch(i))) { const f = fc[j]; if (f[3] * f0[3] + f[4] * f0[4] + f[5] * f0[5] >= lim2) { x += f[0]; y += f[1]; z += f[2]; } } const d = Math.hypot(x, y, z) || 1; nor[i * 3] = x / d; nor[i * 3 + 1] = y / d; nor[i * 3 + 2] = z / d; }
  g.setAttribute('normal', new T.BufferAttribute(nor, 3)); return g;
}
const retArr = (w, h, r) => { const s = new T.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, PI / 2, PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, PI, 1.5 * PI); return s; };
const caixa = (w, h, d, m, r = 0.12) => ext(retArr(w, h, Math.min(r, w / 2.01, h / 2.01)), d, m, Math.min(0.08, d / 4, r));
const sext = (r, h, m, furo = 0) => ext(Array.from({ length: 6 }, (_, i) => [r * Math.cos(PI * i / 3), r * Math.sin(PI * i / 3)]), h, m, h * 0.1, furo ? [[0, 0, furo]] : []); // eixo Z
const deitaX = (o) => grupo(poe(o, 0, 0, 0, 0, PI / 2)), dePe = (o) => grupo(poe(o, 0, 0, 0, PI / 2));
/** Barra roscada com eixo em Y: núcleo liso e filete helicoidal. */
function rosca(r, h, m, passo = r * 0.34) {
  const n = Math.max(3, h / passo), k = Math.round(n * 30), f = passo * 0.4, H = h - 2 * f;
  const fio = Array.from({ length: k + 1 }, (_, i) => { const a = 2 * PI * n * i / k; return V((r - f) * Math.cos(a), -H / 2 + H * i / k, -(r - f) * Math.sin(a)); });
  const p = [[0, -h / 2], [r * 0.78, -h / 2], [r * 0.88, -h / 2 + f], [r * 0.88, h / 2 - f], [r * 0.78, h / 2], [0, h / 2]].map((x) => new T.Vector2(...x));
  return grupo(malha(new T.LatheGeometry(p, 40), m), varre(fio, f, m, { lados: 8 }));
}
const estadio = (w, h, n = 96) => { const r = w / 2, s = Math.max(0, h / 2 - r); return suave([...arco(0, s, r, 0, PI, 16), ...arco(0, -s, r, PI, 2 * PI, 16)], n, true); }; // eixo maior em Y
const elo = (w, h, d, m) => varre(estadio(w + d, h + d), d / 2, m, { fechado: true, lados: 18 }); // medidas internas
/** Gota: bico na origem e arco em (c,0). */
const gota = (c, l, n = 80, ini = 0.35) => Array.from({ length: n + 1 }, (_, i) => { const a = ini + (2 * PI - 2 * ini) * i / n; return V(c * (1 - Math.cos(a)) / 2, l * 0.77 * Math.sin(a) * Math.sin(a / 2)); });

/** Cabo de aço: k pernas helicoidais em volta da alma. mao: 1 direita, -1 esquerda. */
function cabo(ps, R, m, { k = 6, mao = 1, lang = false, passo = 12, fechado = false, alma = null, lados = 9, fios = 9, fino = 0.42, mats = null } = {}) {
  const L = compr(ps) + (fechado ? ps[0].distanceTo(ps[ps.length - 1]) : 0), n = Math.min(900, Math.max(24, Math.round(L / (R * fino))));
  const q = suave(ps, n, fechado), Q = quadros(q, fechado), s = Math.sin(PI / k), r = R * s / (1 + s) * 1.03, d = R - r;
  let voltas = L / (passo * R); if (fechado) voltas = Math.round(voltas);
  const mf = comFios(m), pernas = [];
  for (let j = 0; j < k; j++) {
    const c = q.map((p, i) => { const a = 2 * PI * j / k + mao * 2 * PI * voltas * i / (fechado ? n : q.length - 1); return p.clone().addScaledVector(Q.n[i], d * Math.cos(a)).addScaledVector(Q.b[i], d * Math.sin(a)); });
    pernas.push(varre(c, r, mats ? comFios(mats[j % mats.length]) : mf, { fechado, lados, uv: [fios, (lang ? -1 : 1) * mao * fios * L * 0.36 / (2 * PI * r)], tampa: false }));
  }
  pernas.push(varre(q, Math.max(0.02, R - 1.85 * r), alma || m, { fechado, lados: 10 }));
  return grupo(pernas);
}
const presilha = (R, c, m) => { const p = [[0, -c / 2], [R * 1.25, -c / 2], [R * 1.75, -c / 2 + R * 0.7], [R * 1.8, 0], [R * 1.75, c / 2 - R * 0.7], [R * 1.25, c / 2], [0, c / 2]].map((a) => new T.Vector2(...a)); const o = malha(new T.LatheGeometry(p, 40), m); o.scale.z = 0.8; return grupo(poe(o, 0, 0, 0, 0, 0, PI / 2)); }; // eixo X
const calha = (r, e, abre = 0.05) => { const S = []; for (let i = 0; i <= 12; i++) { const a = -abre + (PI + 2 * abre) * i / 12; S.push([(r + e) * Math.cos(a), (r + e) * Math.sin(a)]); } for (let i = 12; i >= 0; i--) { const a = -abre + (PI + 2 * abre) * i / 12; S.push([r * Math.cos(a), r * Math.sin(a)]); } return S; };
const sapatilho = (c, l, r, e, m) => varre(suave(gota(c, l, 80, 0.12), 110, false), 1, m, { secao: calha(r, e) });
/** Olhal de cabo a partir de (0,0) para +X, com sapatilho opcional. */
function olhalCabo(R, m, { tam = 6, sap = false, opc = {}, mp = ACO() } = {}) {
  const c = tam * R * 2, l = c * (sap ? 0.56 : 0.44); // com sapatilho o olhal é curto; sem, comprido (catálogo, p. 26)
  return grupo(cabo(gota(c, l, 80, 0.42), R, m, opc), sap && poe(sapatilho(c - 2.3 * R, l - 2.1 * R, R * 1.06, R * 0.3, mp), R * 1.25, 0), poe(presilha(R, R * 6.5, mp), R * 0.6, 0));
}
/** Corrente ao longo da curva; d = bitola, passo = passo interno do elo. */
function corrente(ps, d, m, passo = 3 * d, larg = 1.35 * d) {
  const L = compr(ps), n = Math.max(2, Math.round(L / passo)), c = suave(ps, n * 2, false), g = grupo(), geo = varre(estadio(larg + d, passo + d, 56), d / 2, m, { fechado: true, lados: 14 }).geometry;
  const Q = quadros(c, false);
  for (let i = 0; i < n; i++) { const o = malha(geo, m), k = 2 * i + 1, a = i % 2 ? PI / 4 : -PI / 4; const x = Q.n[k].clone().multiplyScalar(Math.cos(a)).addScaledVector(Q.b[k], Math.sin(a)); o.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x, Q.t[k], x.clone().cross(Q.t[k]))); o.position.copy(c[k]); g.add(o); }
  return g;
}
/** Gancho com a ponta de fixação em (0,0) e corpo para baixo. */
function gancho(m, { trava = 'COMUM', topo = 'OLHAL' } = {}) {
  const g = grupo(), mt = metalCor(0xc3cad0, 0.35);
  if (trava === 'ENCURTADOR') { // rasgo estreito inclinado e berço lateral para o elo
    g.add(ext(suave([[-0.55, -0.6], [-0.8, -1.8], [-1.75, -3.0], [-2.1, -4.3], [-1.6, -5.7], [-0.2, -6.3], [1.25, -5.9], [2.05, -4.6], [2.1, -3.0], [1.8, -1.75], [1.4, -2.15], [0.95, -3.2], [0.38, -4.3], [-0.12, -4.5], [-0.28, -4.0], [0.25, -2.9], [0.62, -1.8], [0.55, -0.6]], 170, true), 1.15, m, 0.3), poe(caixa(1.5, 0.95, 2.1, m, 0.35), 0.1, -5.3));
  } else if (trava === 'AUTOMATICA') {
    g.add(varre(suave([[0.15, -1.3], [1.3, -2.0], [2.1, -3.4], [1.9, -5.1], [0.4, -6.2], [-1.2, -5.8], [-2.0, -4.6], [-1.95, -3.3], [-1.25, -2.3]]), (t) => 0.5 + 0.34 * Math.sin(PI * Math.min(1, t * 1.05)) - 0.12 * t, m, { esc: () => [0.8, 1] }));
    g.add(ext(suave([[-0.75, -0.9], [0.7, -0.9], [1.25, -1.75], [0.8, -2.5], [0, -2.35], [-1.0, -2.75], [-1.75, -2.3]], 60, true), 1.25, m, 0.2), poe(cilZ(0.27, 1.5, mt), 0.62, -1.75), poe(caixa(0.32, 0.95, 0.42, mt), 1.42, -1.55, 0, 0, 0, -0.5));
  } else {
    g.add(varre(suave([[0, -1.2], [0.25, -1.9], [1.45, -2.75], [2.05, -4.0], [1.65, -5.5], [0.2, -6.25], [-1.25, -5.75], [-1.95, -4.6], [-2.2, -3.6]]), (t) => 0.5 + 0.42 * Math.sin(PI * Math.min(1, t * 1.02)) ** 1.2 - 0.22 * t, m, { esc: () => [0.78, 1] }));
    g.add(varre(linha(V(0.55, -1.95), V(-1.78, -3.62), 10), 1, mt, { secao: [[-0.3, -0.05], [0.3, -0.05], [0.3, 0.05], [-0.3, 0.05]] }), poe(cilZ(0.17, 1.15, mt), 0.6, -1.95), poe(toro(0.2, 0.05, mt), 0.6, -1.95, 0.42), poe(toro(0.2, 0.05, mt), 0.6, -1.95, -0.42));
  }
  if (topo === 'CLEVIS') g.add(varre(suave([[-0.95, 0.2], [-0.95, -0.55], [-0.5, -1.15], [0, -1.3], [0.5, -1.15], [0.95, -0.55], [0.95, 0.2]], 50), 0.42, m, { esc: () => [1.35, 0.9] }), poe(cilX(0.72, 0.62, m), -0.95, 0.3), poe(cilX(0.72, 0.62, m), 0.95, 0.3), poe(cilX(0.34, 3.0, mt), 0, 0.3), poe(cilX(0.5, 0.22, mt), 1.5, 0.3));
  else if (topo === 'GIRATORIO') g.add(poe(cil(0.62, 0.75, m), 0, -1.05), poe(cil(0.95, 0.42, m), 0, -0.45), poe(cil(0.5, 0.5, mt), 0, -0.1), poe(varre(suave([[-0.95, 0], [-1.35, 0.9], [-0.95, 1.95], [0, 2.4], [0.95, 1.95], [1.35, 0.9], [0.95, 0]], 60), 0.36, m), 0, 0.1), poe(cilX(0.62, 2.3, m), 0, 0.15));
  else if (topo === 'OLHAL') g.add(poe(toro(1.0, 0.44, m), 0, 0.05), poe(cil(0.58, 0.6, m), 0, -1.15));
  return g;
}
/** Pontas do esticador/destorcedor, apontando para +X a partir da origem. */
function ponta(tipo, m, redondo = false) {
  if (tipo === 'G') return grupo(varre(suave([[-0.4, 0], [0.5, 0], [1.1, -0.55], [2.2, -0.85], [3.1, -0.1], [2.75, 0.85], [1.75, 1.1]]), (t) => 0.36 - 0.12 * t, m));
  if (tipo === 'M') return grupo(varre(suave([[2.35, 0, -0.78], [1.4, 0, -0.78], [0.55, 0, -0.55], [0.2, 0, 0], [0.55, 0, 0.55], [1.4, 0, 0.78], [2.35, 0, 0.78]], 60), 0.3, m), [-0.78, 0.78].map((z) => poe(cilZ(0.56, 0.42, m), 2.35, 0, z)), poe(cilZ(0.27, 2.7, m), 2.35, 0), poe(sext(0.46, 0.34, m), 2.35, 0, 1.25), poe(sext(0.46, 0.3, m), 2.35, 0, -1.2));
  if (redondo) return grupo(poe(toro(0.88, 0.36, m), 1.65, 0), poe(cilX(0.36, 1.1, m), 0.3));
  return grupo(varre(suave(gota(2.9, 1.5, 70, 0.3), 90, false), 0.33, m), poe(cilX(0.36, 0.9, m), 0.15));
}
/** Manilha com o pino em (0,0) e o arco para cima. */
function manilha(m, mp, mod) {
  const g = grupo(), d = /TIPO D|PADRAO D/.test(mod), reta = d || /RETA/.test(mod), larga = /LARGO/.test(mod), rov = /ROV/.test(mod), porca = /PORCA/.test(mod) || larga, r = d ? 0.48 : 0.56, h = d ? 3.2 : 2.6;
  const p = reta ? [...linha(V(-1.42, 0), V(-1.42, h), 14), ...arco(0, h, 1.42, PI, 0, 40).slice(1), ...linha(V(1.42, h), V(1.42, 0), 14).slice(1)] : suave([V(-1.42, 0), V(-1.5, 0.7), V(-1.85, 1.5), ...arco(0, 2.85, 2.2, PI + 0.2, -0.2, 14), V(1.85, 1.5), V(1.5, 0.7), V(1.42, 0)], 120);
  g.add(varre(p, r, m, { lados: 22, esc: larga ? (t) => { const q = Math.sin(PI * t) ** 3; return [1 + 2.1 * q, 1 - 0.1 * q]; } : null }));
  [-1.42, 1.42].forEach((x) => g.add(poe(grupo(poe(toro(0.7, 0.44, m), 0, 0, 0, 0, PI / 2)), x, 0), poe(cilX(0.8, 0.62, m), x, 0))); // olhais arredondados
  g.add(cilX(0.56, 4.4, mp));
  if (porca) g.add(larga ? poe(cilX(0.95, 0.55, mp), -2.25, 0) : poe(deitaX(sext(0.98, 0.6, mp)), -2.25, 0), poe(deitaX(sext(1.0, 0.75, mp)), 2.35, 0), poe(grupo(poe(rosca(0.54, 1.5, mp), 0, 0, 0, 0, 0, PI / 2)), 2.9, 0), poe(varre(suave([[0.1, 1.05], [0, 0.6], [0, -0.75], [0.35, -1.0]], 20), 0.08, ACO()), 3.3, 0), poe(toro(0.2, 0.08, ACO()), 3.32, 1.15));
  else if (rov) g.add(poe(cilX(0.85, 0.3, mp), 2.2, 0), poe(varre(suave([[0, 0.45], [1.3, 1.5], [2.5, 1.1], [2.5, -1.1], [1.3, -1.5], [0, -0.45]], 60), 0.26, pintura(0xf07a1a)), 2.4, 0), poe(cilX(0.4, 0.8, mp), 2.6, 0), poe(cilX(0.66, 0.6, mp), -2.3, 0));
  else g.add(poe(cilX(0.8, 0.3, mp), 2.08, 0), poe(ext([...arco(1.15, 0, 0.86, -2.2, 2.2, 40), V(0, 0.42), V(0, -0.42)], 0.5, mp, 0.1, [[1.2, 0, 0.34]]), 2.15, 0));
  return g;
}
/** Soquete com o olhal para -X e o cabo entrando por +X. */
function soquete(tipo, m, comCabo = true) {
  const g = grupo(), mc = ACO(), cone = (h, a, b) => grupo(poe(malha(new T.LatheGeometry([[0, 0], [a, 0], [a, 0.45], [a * 0.95, 0.7], [b, h - 0.2], [b * 0.8, h], [0.5, h]].map((q) => new T.Vector2(...q)), 48), m), 0, 0, 0, 0, 0, -PI / 2));
  if (tipo === 'PEE') { g.add(cone(2.6, 1.25, 0.8), (() => { const o = poe(toro(1.22, 0.52, m), -1.75, 0); o.scale.z = 1.5; return o; })(), poe(caixa(1.1, 1.9, 1.5, m, 0.4), -0.1, 0)); if (comCabo) g.add(cabo(linha(V(2.4, 0), V(7, 0), 30), 0.55, mc)); return g; }
  g.add(cone(3.4, 1.4, 0.85)); if (comCabo) g.add(cabo(linha(V(3.1, 0), V(8.3, 0), 30), 0.55, mc));
  if (tipo === 'ABERTO') g.add([-0.95, 0.95].map((z) => poe(ext([...arco(-3.1, 0, 1.12, PI / 2 - 0.15, 1.5 * PI + 0.15, 36), V(-1.6, -0.86), V(0.3, -1.0), V(0.3, 1.0), V(-1.6, 0.86)], 0.62, m, 0.16), 0, 0, z)), poe(cilZ(0.5, 3.2, mc), -3.1, 0), poe(sext(0.8, 0.4, mc), -3.1, 0, 1.5), poe(caixa(1.0, 2.1, 2.5, m, 0.45), 0.15, 0));
  else g.add(varre(suave([V(0.3, 1.0), V(-1.4, 1.2), V(-2.7, 1.25), ...arco(-3.0, 0, 1.25, PI / 2 + 0.1, 1.5 * PI - 0.1, 12), V(-2.7, -1.25), V(-1.4, -1.2), V(0.3, -1.0)], 90), 0.52, m, { esc: () => [1.3, 1] }));
  return g;
}
const pontas2 = (s) => { const x = /\b([OMG])\s*X\s*([OMG])\b/.exec(s); return x ? [x[1], x[2]] : ['O', 'O']; };

// --------------------------------------------------------------- cintas
const CORES = { VIOLETA: 0x8d7fc4, VERDE: 0x0a9b4b, AMAREL: 0xf7d908, CINZA: 0x8f9296, VERMELH: 0xe01b24, MARROM: 0x86593a, MARRON: 0x86593a, AZUL: 0x0b84d0, LARANJA: 0xf47a1c, PRET: 0x232427, BRANC: 0xdedcd3 }; // tabela de cores das cintas (catálogo, p. 49)
const LARG_CINTA = { VIOLETA: 30, VERDE: 60, AMAREL: 90, CINZA: 120, VERMELH: 150, MARROM: 180, AZUL: 240, LARANJA: 300 };
const corDe = (s, padrao) => { for (const k in CORES) if (s.includes(k)) return CORES[k]; return padrao; };
const fita = (w, e) => { const S = []; for (const [x, a] of [[1, -PI / 2], [-1, PI / 2]]) for (let i = 0; i <= 4; i++) { const q = a + PI * i / 4; S.push([x * (w / 2 - e / 2) + e / 2 * Math.cos(q), e / 2 * Math.sin(q)]); } return S; };
const fitaPor = (ps, w, e, m, o = {}) => varre(ps, 1, m, { secao: o.face ? fita(w, e).map(([a, b]) => [-b, a]) : fita(w, e), uv: [2, 0, compr(ps) / 2.2], ...o });
const tubularPor = (ps, w, m, o = {}) => varre(ps, w / 2, m, { lados: 22, esc: () => [1, 0.62], uv: [2, 0, compr(ps) / 2], ...o });
const costura = (x, w, c, m) => grupo(Array.from({ length: 7 }, (_, i) => poe(caixa(c, 0.03, 0.045, m, 0.01), x, 0, (i / 6 - 0.5) * w * 0.8)));

// --------------------------------------------------------------- modelos
const num = (s) => { const m = /\d+(?:[.,]\d+)?/.exec(s || ''); return m ? parseFloat(m[0].replace(',', '.')) : 0; };
/** Polegadas da lista ("1.1/4", "1/2") ou mm digitado → mm. */
const bitola = (f, r) => { const mm = num(f(`${r} (MM)`)); if (mm) return mm; const x = /(?:(\d+)[. ])?(\d+)\/(\d+)/.exec(f(r)); return x ? 25.4 * ((+x[1] || 0) + x[2] / x[3]) : num(f(r)) * 25.4; };
const lim = (x, a, b) => Math.min(b, Math.max(a, x));
const pernasLinga = (n, ang = 0.42) => (n === 1 ? [[0, 0]] : n === 2 ? [[-ang, 0], [ang, 0]] : n === 3 ? [[-ang, 0.12], [0.04, -ang], [ang, 0.12]] : [[-ang, 0.2], [-ang * 0.42, -ang * 0.8], [ang * 0.42, ang * 0.8], [ang, -0.2]]);
const direcao = ([a, b]) => V(Math.sin(a), -Math.cos(a), Math.sin(b)).normalize();
const pendura = (o, p, dir) => { o.position.copy(p); o.quaternion.setFromUnitVectors(V(0, -1, 0), dir); return o; };

/** Fios por camada em cada perna (catálogo, p. 9 a 14): Seale 1+9+9, Filler 1+6+12, Warrington-Seale 1+7+14+14... */
// Referência: Catálogo Técnico Acro Cabos. As páginas citadas são as do leitor on-line (82 páginas); a numeração impressa é 2 a menos.
const elipse = (x, y, a, b) => ({ pts: Array.from({ length: 48 }, (_, i) => V(x + a * Math.cos(PI * i / 24), y + b * Math.sin(PI * i / 24))) });
const FIOS = { 7: [1, 6], 19: [1, 9, 9], 25: [1, 6, 12], 36: [1, 7, 14, 14], 37: [1, 6, 12, 18], 41: [1, 8, 16, 16], 47: [1, 8, 16, 16], 49: [1, 8, 16, 16], 52: [1, 9, 18, 18], 63: [1, 9, 18, 18], '8X26': [1, 5, 10, 10], '8X31': [1, 6, 12, 12] };
/** Laços do catálogo (p. 18 a 22). n: pernas no anel; fim: G gancho, M manilha; sap: sapatilho [superior, inferior] usado se o campo estiver vazio. */
const LACOS = { A2: { cesto: true }, A4: { n: 2, sap: [0, 1], corre: true }, A5: { n: 2, fim: 'G', sap: [0, 1] }, A6: { n: 2, fim: 'M', sap: [0, 1] }, A7: { n: 4, fim: 'G', sap: [1, 1] }, A9: { n: 4, fim: 'M', sap: [1, 1] }, A8: { fim: 'G', sap: [0, 1] }, A10: { fim: 'G', sap: [1, 1] }, A11: { fim: 'M', sap: [1, 1] }, A13: { soq: ['ABERTO', 'ABERTO'] }, A14: { soq: ['FECHADO', 'FECHADO'] }, A15: { soq: ['FECHADO', 'ABERTO'] } };
/** Medidas dos grampos em mm (catálogo, p. 30 e 43): bitola em polegadas → [A altura, B base, C vão, D haste, E sela, F profundidade]. */
const GRAMPOS = {
  LEVE: { 0.125: [22, 20, 5, 4, 9, 10], 0.1875: [28, 23, 7, 5, 10, 11], 0.25: [30, 25, 9, 5, 11, 12], 0.3125: [37, 28, 10, 6, 14, 14], 0.375: [45, 33, 12, 8, 17, 18], 0.5: [57, 42, 15, 10, 21, 23], 0.625: [66, 49, 17, 12, 25, 26], 0.75: [72, 54, 21, 12, 30, 30], 0.875: [80, 61, 23, 14, 34, 34], 1: [90, 66, 28, 14, 36, 36], 1.125: [106, 74, 33, 15, 43, 37], 1.25: [110, 80, 36, 15, 50, 40], 1.5: [125, 87, 43, 15, 54, 43], 1.625: [137, 99, 46, 17, 58, 47], 1.75: [150, 112, 50, 20, 63, 52], 2: [168, 123, 56, 22, 73, 61] },
  PESADO: { 0.125: [25, 25, 7, 5, 10, 21], 0.1875: [28, 30, 11, 6, 11, 23], 0.25: [35, 38, 12, 7, 12, 30], 0.3125: [42, 43, 14, 9, 20, 34], 0.375: [50, 50, 16, 11, 22, 40], 0.5: [60, 60, 20, 12, 28, 48], 0.625: [75, 63, 20, 14, 34, 52], 0.75: [83, 72, 25, 15, 37, 57], 0.875: [100, 80, 28, 18, 42, 62], 1: [108, 88, 30, 18, 44, 67], 1.125: [117, 90, 33, 18, 45, 71], 1.25: [128, 104, 39, 21, 53, 79], 1.375: [139, 105, 42, 22, 52, 79], 1.5: [145, 111, 47, 22, 61, 84], 1.625: [160, 120, 46, 24, 64, 91], 1.75: [174, 133, 47, 28, 68, 95], 2: [188, 148, 55, 31, 79, 111] },
};
const MODELOS = {
  'CABO DE AÇO': (f) => {
    const [, a, b] = /(\d+)\s*X\s*(\d+)/.exec(f('CONSTRUÇÃO')) || [0, 6, 19], multi = +a > 8, k = multi ? ({ 19: 12, 27: 16, 35: 17, 40: 18 }[a] || 14) : +a;
    const m = metal(f), t = f('TIPO E SENTIDO DE TORÇÃO'), mao = /ESQUERDA|\bZS\b|\bSS\b/.test(t) ? -1 : 1, alma = f('TIPO DE ALMA'), comp = multi ? [1, 6] : FIOS[`${a}X${b}`] || FIOS[b] || [1, 6, 12];
    const ma = /FIBRA|\bAF\b/.test(alma) ? fosco(0xc9a86a) : /PLASTIF|\bPI\b/.test(alma) ? pintura(0x2f8f5b, 0.4) : m;
    const R = 1.5, o = { k, mao, lang: /LANG/.test(t), alma: ma, lados: 28, fios: comp[comp.length - 1], passo: 12, fino: 0.12 };
    const p = suave([[-9, -1.2, -2], [-4, -0.2, 0], [1, 0, 0.6], [5.5, 0, 0]], 160), s = Math.sin(PI / k), r = R * s / (1 + s), rc = R - 1.9 * r;
    const g = grupo(cabo(p, R, m, o)), fim = p[p.length - 1], ant = p[p.length - 3], d = fim.clone().sub(ant).normalize();
    // ponta: seção de cada perna com os fios e a alma saliente
    const Q = quadros(suave(p, 200, false), false), N = Q.n[199], B = Q.b[199], L = compr(p), giro = mao * 2 * PI * L / (o.passo * R);
    const face = (raio, c, camadas, mt) => { // cada camada de fios encosta na de fora, como na seção do catálogo
      const q = grupo(malha(new T.CylinderGeometry(raio, raio, 0.05, 28), metalCor(0x45494d, 0.6))); let livre = raio;
      for (const n of [...camadas].reverse()) { const z = Math.sin(PI / n), rf = n === 1 ? livre : livre * z / (1 + z), d0 = n === 1 ? 0 : livre - rf; for (let i = 0; i < n; i++) q.add(poe(cil(rf * 0.97, 0.12, mt, rf * 0.97, 14), Math.cos(2 * PI * i / n) * d0, 0.03, Math.sin(2 * PI * i / n) * d0)); livre -= 2 * rf; }
      q.position.copy(c); q.quaternion.setFromUnitVectors(V(0, 1, 0), d); return q; };
    for (let j = 0; j < k; j++) { const an = 2 * PI * j / k + giro; g.add(face(r, fim.clone().addScaledVector(N, (R - r) * Math.cos(an)).addScaledVector(B, (R - r) * Math.sin(an)), comp, m)); }
    const ini = fim.clone().addScaledVector(d, -0.3), ate = fim.clone().addScaledVector(d, 2.3);
    if (ma === m) { g.add(cabo(linha(ini, ate, 12), rc * 1.02, m, { k: 6, passo: 11, lados: 16, fino: 0.2 })); for (let j = 0; j < 7; j++) { const an = 2 * PI * j / 6, q = j < 6 ? rc * 0.66 : 0; g.add(face(rc * 0.31, ate.clone().addScaledVector(N, q * Math.cos(an)).addScaledVector(B, q * Math.sin(an)), [1, 6], m)); } }
    else if (/PLASTIF|\bPI\b/.test(alma)) g.add(varre(linha(ini, ate, 6), rc, ma, { tampa: false }), face(rc * 0.96, ate, [1, 6, 12], m));
    else g.add(cabo(linha(ini, ate, 14), rc, ma, { k: 3, passo: 5, lados: 12, fios: 7, alma: ma }));
    return Object.assign(g, { vista: [0.62, 0.3] });
  },
  'LAÇOS / LINGAS DE CABO DE AÇO': (f) => {
    const m = metal(f), t = f('TIPO'), R = 0.36, cx = /\bA\d{1,2}\b/.exec(t), tipo = (cx && LACOS[cx[0]]) || {}, ver = VERMELHO(), cinza = metalCor(0xa3a9ad, 0.5);
    if (/GROMMET/.test(t)) return Object.assign(grupo(poe(cabo(suave([[-7, 0], [-5, 2.6], [0, 2.9], [5, 2.5], [7, 0], [5, -2.6], [0, -2.8], [-5, -2.5]], 200, true), /ALEMAO/.test(t) ? 0.62 : 0.5, m, { fechado: true }), 0, 0, 0, -1.05)), { vista: [0.25, 0.25] });
    if (tipo.soq) return Object.assign(grupo(cabo(suave([[-5, 0], [-1.7, -0.12], [1.7, 0.12], [5, 0]], 70), 0.5, m), tipo.soq.map((q, i) => poe(soquete(q, metal(f, cinza), false), i ? 5.4 : -5.4, 0, 0, 0, i ? PI : 0, 0, 0.92))), { vista: [0.3, 0.42] });
    // tamanho do olhal em diâmetros do cabo: normal bem maior que com sapatilho
    const lados = [['OLHAL SUPERIOR', 'SAPATILHO NO OLHAL SUPERIOR'], ['OLHAL INFERIOR', 'SAPATILHO NO OLHAL INFERIOR']].map(([ro, rs], i) => { const o = f(ro), sap = f(rs) ? f.sim(rs) : !!(tipo.sap && tipo.sap[i]); return { sap, tam: /LIVRE/.test(o) ? 0 : sap ? 5.6 : /MINIMO/.test(o) ? 6 : /REDUZIDO/.test(o) ? 7.8 : 10 }; });
    const fim = (k, e = 0.5) => (k === 'G' ? poe(gancho(ver), 0, -0.45 * e, 0, 0, 0, 0, e) : k === 'M' ? poe(manilha(cinza, cinza, 'PORCA'), 0, -4.55 * e, 0, 0, 0, 0, e) : null);
    if (tipo.cesto) { // A2: dois laços em cesto no anel
      const g = grupo(poe(elo(2.1, 3.5, 0.62, ver), 0, 2.0));
      [-1, 1].forEach((l) => { const x = (a) => l * a; g.add(cabo(suave([[x(0.62), -1.9], [x(0.75), -4], [x(0.85), -6.3], [x(2.1), -7.6], [x(3.7), -6.9], [x(3.5), -5.2], [x(2.2), -3.2], [x(1.35), -1.75]], 110), 0.27, m), [[0.62, -1.75, 0.02], [1.3, -1.65, 0.45]].map(([a, y, q]) => poe(grupo(poe(olhalCabo(0.27, m, { tam: 3.6 }), 0, 0, 0, 0, 0, PI / 2)), x(a), y, l * 0.15, 0, 0.5, x(q)))); });
      return Object.assign(g, { vista: [0.25, 0.1] });
    }
    if (tipo.n) {
      const n = tipo.n, sub = n > 2, g = grupo(poe(elo(2.1, 3.5, 0.62, ver), 0, 1.9)), r0 = 0.25;
      if (sub) [-0.5, 0.5].forEach((x) => g.add(poe(elo(0.9, 1.5, 0.36, ver), x, -0.65, 0, 0, 0.9, x * 0.5)));
      pernasLinga(n, sub ? 0.5 : 0.46).forEach((q, i) => {
        const dir = direcao(q), a = V(sub ? (i < n / 2 ? -0.7 : 0.7) : (i ? 0.32 : -0.32), sub ? -1.25 : -0.15), cT = (lados[0].sap ? 5.6 : 7) * 2 * r0, cB = (lados[1].sap ? 5.6 : 8) * 2 * r0, L = 10.4, pe = grupo();
        pe.add(poe(olhalCabo(r0, m, { tam: cT / 2 / r0, sap: lados[0].sap }), 0, -cT, 0, 0, 0, PI / 2), cabo(linha(V(0, -cT), V(0, -L + cB), 40), r0, m, { lados: 7 }), poe(grupo(poe(olhalCabo(r0, m, { tam: cB / 2 / r0, sap: lados[1].sap }), 0, 0, 0, 0, 0, -PI / 2)), 0, -L + cB, 0, 0, tipo.fim ? -0.6 : 0));
        if (tipo.fim) pe.add(poe(grupo(fim(tipo.fim, tipo.fim === 'G' ? 0.42 : 0.4)), 0, -L + 0.35, 0, 0, 0.75));
        if (tipo.corre) pe.add(poe(gancho(ver, { trava: 'ENCURTADOR', topo: '' }), 0.1, -L * 0.42, 0.1, 0, 0, i ? 0.35 : -0.35, 0.26), poe(cil(0.42, 0.75, ver), 0, -L * 0.45));
        g.add(pendura(pe, a, dir));
      });
      return Object.assign(g, { vista: [0.25, 0.1] });
    }
    const L = 5.2, g = grupo(cabo(suave([[-L, 0], [-L * 0.45, -0.25], [0, -0.1], [L * 0.45, 0.2], [L, 0]], 80), R, m));
    lados.forEach(({ sap, tam }, i) => {
      const l = i ? 1 : -1, lado = grupo(), x = tam * 2 * R;
      if (/TIRFOR/.test(t) && l === 1) lado.add(poe(cilX(R * 1.05, 1.4, ACO(), R * 0.5), 0.6)); // ponta afilada
      else if (!tam) lado.add(poe(cilX(R * 1.1, 0.9, ESCURO()), 0.1));
      else {
        lado.add(olhalCabo(R, m, { tam, sap }));
        const ponto = (o, e) => poe(grupo(poe(grupo(o), 0, 0, 0, 0, 0, PI / 2)), x + e, 0, 0, l * -0.95);
        if (/TIRFOR/.test(t)) lado.add(ponto(fim('G', 0.6), -R * 1.2));
        else if (tipo.fim && l === 1) lado.add(ponto(fim(tipo.fim, 0.62), -R * 1.3));
        else if (f.sim('ANÉIS')) lado.add(poe(elo(2.3, 3.9, 0.62, ver), x + 1.05, 0, 0, PI / 2, 0, PI / 2));
      }
      g.add(poe(lado, l * L, 0, 0, 0, l < 0 ? PI : 0));
    });
    return Object.assign(g, { vista: [0.18, 0.42] });
  },
  CORRENTES: (f) => {
    const m = metal(f, ESCURO()), geral = /USO GERAL|AMARRA/.test(f('GRAU / TIPO'));
    return Object.assign(grupo(corrente(suave([[-9, 0.2, -2.6], [-5, 0, 0.2], [-1, 0, 1.2], [3, 0, 0.2], [6.5, 0, -1.4], [9.5, 0.1, -0.6]], 120), 1.05, m, geral ? 3.9 : 3.15, geral ? 1.7 : 1.45)), { vista: [0.3, 0.55] });
  },
  'LINGAS DE CORRENTE': (f) => {
    const t = f('TIPO'), m = ESCURO(), k = grau(f), ms = k === 10 ? G10() : k === 12 ? PRETO() : G8(), d = 0.36, g = grupo(), n = lim(num(/(\d)\s*PERNA/.exec(t)?.[1]) || 2, 1, 4);
    if (/SEM FIM/.test(t)) return Object.assign(grupo(poe(corrente([...suave([[-6.5, 0], [-4.6, 2.3], [0, 2.7], [4.6, 2.3], [6.5, 0], [4.6, -2.3], [0, -2.7], [-4.6, -2.3]], 200, true), V(-6.5, 0)], 0.6, m), 0, 0, 0, -1)), { vista: [0.25, 0.25] });
    if (/AMARRACAO/.test(t)) return Object.assign(grupo(corrente(suave([[-6, 0], [-3, -0.7], [0, -0.9], [3, -0.7], [6, 0]], 80), 0.48, m), poe(gancho(ms, { trava: 'ENCURTADOR' }), -6.4, 0.05, 0, 0, 0, -PI / 2, 0.6), poe(gancho(ms, { trava: 'ENCURTADOR' }), 6.4, 0.05, 0, 0, 0, PI / 2, 0.6)), { vista: [0.2, 0.3] });
    const enc = f.sim('ENCURTADORES');
    if (f.sim('ANEL SUPERIOR') || n > 1) { g.add(poe(elo(2.1, 3.5, 0.62, ms), 0, 1.95)); if (n > 2) [-0.55, 0.55].forEach((x) => g.add(poe(elo(0.95, 1.7, 0.42, ms), x, -0.75, 0, 0, 0.9, x * 0.5))); }
    const ini = n > 2 ? -1.6 : -0.2, L = n === 1 ? 7.2 : 5.2;
    pernasLinga(n, 0.58).forEach((p, i) => {
      const dir = direcao(p), a = V(n > 2 ? (i < n / 2 ? -0.75 : 0.75) : (n === 2 ? (i ? 0.35 : -0.35) : 0), ini), b = a.clone().addScaledVector(dir, L);
      g.add(pendura(elo(0.62, 0.95, 0.3, ms), a.clone().addScaledVector(dir, 0.2), dir), corrente(linha(a.clone().addScaledVector(dir, 0.7), b, 40), d, m));
      if (enc) { g.add(pendura(poe(gancho(ms, { trava: 'ENCURTADOR' }), 0, 0, 0, 0, 0, 0, 0.36), a.clone().addScaledVector(dir, 1.3).add(V(0.35, 0, 0.35)), dir)); }
      if (f.sim('GANCHOS')) g.add(pendura(poe(gancho(ms), 0, 0, 0, 0, 0, 0, 0.42), b.clone().addScaledVector(dir, 0.42), dir));
      else if (f.sim('ANEL INFERIOR')) g.add(pendura(elo(1.3, 2.1, 0.42, ms), b.clone().addScaledVector(dir, 1.1), dir));
    });
    return Object.assign(n === 1 ? grupo(poe(g, 0, 0, 0, 0, 0, PI / 2)) : g, { vista: n === 1 ? [0.2, 0.3] : [0.3, 0.12] });
  },
  'CINTAS / PROTETORES': (f) => {
    const mod = f('MODELO') || 'SLING', nc = f('COR (SUGERIDA PELA CAPACIDADE)'), cor = corDe(nc, CORES.VERDE), m = tecido(cor), mm = num(f('OUTRAS LARGURAS (MM)')) || LARG_CINTA[Object.keys(LARG_CINTA).find((q) => nc.includes(q))] || 90, vermelho = VERMELHO(), olhalP = tecido(0x2a2b2e), cam = f('Nº DE CAMADAS');
    const e = /QUADR/.test(cam) ? 0.62 : /TRIPLA/.test(cam) ? 0.5 : /DUPLA/.test(cam) ? 0.38 : 0.26, w = lim(0.25 + 0.175 * Math.sqrt(mm), 0.9, 3.4), linhaC = fosco(0xf4efe0);
    const prot = f('PROTEÇÃO'), temProt = prot && !/SEM PROT/.test(prot) && /COURO|PES|POLIURETANO|PU|CAPA/.test(prot), onde = f('LOCAL DA PROTEÇÃO');
    const mp = /COURO/.test(prot) ? fosco(0xe3bd93) : /POLIURETANO|PU\b/.test(prot) ? mat('pu', () => new T.MeshPhysicalMaterial({ color: 0x12a37a, roughness: 0.25, transparent: true, opacity: 0.72, clearcoat: 1 })) : /CAPA/.test(prot) ? tecido(cor) : fosco(0x5f5558);
    const pc = temProt && !/OLHAIS/.test(onde) ? (/TOTAL/.test(onde) ? 0.96 : 0.42) : 0, po = temProt && /OLHAIS/.test(onde), g = grupo();
    const trecho = (ps, a, b) => ps.slice(Math.floor(ps.length * a), Math.ceil(ps.length * b));
    const reb = /REBOQUE/.test(mod), tub = /TUB/.test(mod);
    const garra = /GRAB\s*(\d)/.exec(mod), bag = /\bBAG\b/.test(mod);
    if (garra || bag) {
      const n = bag ? 4 : +garra[1], ma = bag ? ACO() : vermelho, sub = n > 2; g.add(poe(elo(2.1, 3.4, 0.6, ma), 0, sub ? 3.6 : 2.0)); if (sub) [-0.75, 0.75].forEach((x) => g.add(poe(elo(1.2, 1.9, 0.42, ma), x, 1.0, 0, 0, 0.5, x * 0.45)));
      pernasLinga(n, 0.62).forEach((p, i) => {
        const dir = direcao(p), a = V(sub ? (i < n / 2 ? -1 : 1) * 1.05 + p[0] * 0.3 : (i - (n - 1) / 2) * 0.42, -0.15, p[1]), b = a.clone().addScaledVector(dir, 5);
        const ps = linha(a, b, 30), face = { face: true }; g.add(fitaPor(ps, 1.05, e * 0.7, m, face), pendura(grupo(poe(fitaPor(gota(1.5, 1.2, 40, 0.25), 0.6, 0.16, m), 0, 0, 0, 0, 0, PI / 2)), a, dir));
        if (pc) g.add(fitaPor(trecho(ps, 0.5 - pc / 2, 0.5 + pc / 2), 1.25, e * 0.7 + 0.18, mp, face));
        if (bag) g.add(pendura(grupo(poe(fitaPor(gota(2.6, 2.1, 50, 0.2), 0.7, 0.2, m), 0, 0, 0, 0, 0, -PI / 2)), b.clone().addScaledVector(dir, -0.1), dir));
        else g.add(pendura(grupo(poe(fitaPor(gota(1.3, 1.1, 40, 0.25), 0.6, 0.16, m), 0, 0, 0, 0, 0, -PI / 2)), b, dir), pendura(poe(gancho(vermelho), 0, 0, 0, 0, 0, 0, 0.42), b.clone().addScaledVector(dir, 1.45), dir));
      });
      return Object.assign(n === 1 ? grupo(poe(g, 0, 0, 0, 0, 0, PI / 2)) : g, { vista: n === 1 ? [0.2, 0.3] : [0.35, 0.12] });
    }
    if (/AMARRACAO/.test(mod)) {
      const ma = metalCor(0xc9a650, 0.36), cabV = pintura(0x0f7a45), ps = suave([[-7.6, 0], [-5, 0.05], [-1.4, 0.1]], 40), p2 = suave([[1.4, 0.1], [4, 0], [7.6, 0]], 40);
      g.add(fitaPor(ps, 1.5, 0.2, m), fitaPor(p2, 1.5, 0.2, m), [-0.95, 0.95].map((z) => poe(caixa(3.6, 0.75, 0.12, ma, 0.3), 0, 0.3, z)), poe(cilZ(0.42, 1.9, m), 0.2, 0.42), poe(cilZ(0.16, 2.2, ma), -1.4, 0.3), poe(cilZ(0.16, 2.2, ma), 1.45, 0.3));
      [-0.98, 0.98].forEach((z) => g.add(poe(ext(Array.from({ length: 28 }, (_, i) => { const r = i % 2 ? 0.72 : 0.92; return [r * Math.cos(PI * i / 14), r * Math.sin(PI * i / 14)]; }), 0.12, ma, 0.02), 0.2, 0.45, z * 0.86), poe(caixa(3.1, 0.55, 0.12, ma, 0.25), 1.35, 1.25, z * 1.06, 0, 0, 0.62)));
      g.add(poe(cilZ(0.27, 2.2, cabV), 2.55, 2.12));
      [-1, 1].forEach((l) => g.add(poe(grupo(varre([V(0, 0, -0.85), V(0, 0, 0.85)], 0.14, ma), [-0.5, 0.5].map((z) => varre(suave([[0, 0, z], [0.8, 0, z * 0.8], [1.7, -0.05, z * 0.6], [2.2, -0.6, z * 0.5], [1.7, -1.05, z * 0.5], [1.15, -0.8, z * 0.5]], 40), 0.15, ma))), l * 7.6, 0, 0, 0, l < 0 ? PI : 0)));
      return Object.assign(g, { vista: [0.42, 0.5] });
    }
    if (/\bFLAT\b/.test(mod)) { // cinta com anel oblongo metálico nas duas pontas
      const ps = suave([[-5.2, 0], [-2.6, 0.2], [0, 0], [2.6, -0.12], [5.2, 0]], 60), an = ACO(), wf = w * 0.8;
      g.add(fitaPor(ps, wf, e * 1.5, m)); [-1, 1].forEach((l) => g.add(poe(costura(0, wf, 1.4, linhaC), l * 3.9, e * 0.75 + 0.03), poe(fitaPor(gota(1.7, 1.15, 40, 0.3), wf, e, m), l * 5.0, 0, 0, 0, l < 0 ? PI : 0), poe(elo(wf * 1.05, wf * 1.05 + 1.5, 0.5, an), l * (6.4 + wf * 0.5 + 0.55), 0, 0, PI / 2, 0, PI / 2)));
      if (pc) g.add(fitaPor(trecho(ps, 0.5 - pc / 2, 0.5 + pc / 2), wf * 1.14, e * 1.5 + 0.2, mp));
      return Object.assign(g, { vista: [0.35, 0.5] });
    }
    if (/ANEL/.test(mod) || (tub && !/SLING/.test(mod))) {
      const ps = suave([[-6.4, 0], [-5.4, 1.5], [-2, 1.75], [2, 1.55], [5.4, 1.4], [6.4, 0], [5.4, -1.35], [2, -1.35], [-2, -1.25], [-5.4, -1.4]], 180, true), faz = tub ? tubularPor : fitaPor;
      g.add(tub ? tubularPor(ps, reb ? 1.5 : 1.25, m, { fechado: true }) : fitaPor(ps, w, e, m, { fechado: true }));
      if (!tub) g.add(poe(costura(0, w, 2.4, linhaC), 0, 1.68 + e / 2 + 0.02));
      if (pc) g.add(tub ? tubularPor(trecho(ps, 0.27 - pc * 0.2, 0.27 + pc * 0.2), 1.55, mp) : fitaPor(trecho(ps, 0.27 - pc * 0.2, 0.27 + pc * 0.2), w * 1.12, e + 0.2, mp));
      if (po) [[0.94, 1], [0, 0.06], [0.47, 0.57]].forEach(([a, b]) => g.add(faz(trecho(ps, a, b), tub ? 1.55 : w * 1.12, e + 0.2, tub ? undefined : mp)));
      return Object.assign(grupo(poe(g, 0, 0, 0, tub ? -1.05 : 0)), { vista: tub ? [0.2, 0.25] : [0.55, 0.32] });
    }
    // olhal com olhal (SLING, TUBULAR SLING e reboque)
    const L = reb ? 5.6 : 4.6, ps = linha(V(-L, 0), V(L, 0), 40), c = 3.6, lo = 2.5;
    g.add(tub ? varre(ps, 0.85, m, { lados: 26, esc: () => [1.15, 0.6], uv: [2, 0, 6] }) : fitaPor(ps, w, e * 1.6, m));
    if (!tub) [-1, 1].forEach((l) => g.add(poe(costura(0, w, 1.7, linhaC), l * (L - 1.2), e * 0.8 + 0.02)));
    [-1, 1].forEach((l) => {
      const q = gota(c, lo, 70, 0.22), mo = tub || reb ? olhalP : m; // olhal dobrado: mais estreito na curva; preto nos modelos tubulares e de reboque
      const o = grupo(varre(q, 1, mo, { secao: fita(1, tub ? 0.5 : e), esc: (t) => [w * (0.52 + 0.4 * Math.abs(2 * t - 1) ** 2.5), 1], uv: [2, 0, 4] }));
      if (po) o.add(varre(q.slice(18, 53), 1, mp, { secao: fita(1, (tub ? 0.5 : e) + 0.16), esc: () => [w * 0.6, 1], uv: [2, 0, 2] }));
      g.add(poe(o, l * (L - 0.14), 0, 0, 0, l < 0 ? PI : 0));
    });
    if (tub) [-1, 1].forEach((l) => g.add(varre(linha(V(l * (L - 0.75), 0), V(l * (L + 0.35), 0), 6), 0.94, olhalP, { lados: 26, esc: () => [1.15, 0.62] })));
    if (pc) g.add(tub ? varre(linha(V(-L * pc, 0), V(L * pc, 0), 10), 0.98, mp, { lados: 26, esc: () => [1.15, 0.6] }) : fitaPor(linha(V(-L * pc, 0), V(L * pc, 0), 10), w * 1.14, e * 1.6 + 0.2, mp));
    return Object.assign(g, { vista: [0.42, 0.42] });
  },
  CORDAS: (f) => { // cores e construção do catálogo (p. 72 e 73)
    const s = f('INFORMAÇÕES'), cor = corDe(s, /SISAL|MANILA|JUTA|ALGODAO|NATURA/.test(s) ? 0xc6a56a : /POLIETILENO/.test(s) ? 0x2f97d3 : /HMPE|DYNEEMA/.test(s) ? 0xf0ae25 : /NR.?18|BOMBEIRO/.test(s) ? 0xe9d9ae : /RAPEL|SEMI.?ESTATICA/.test(s) ? 0xd12a1e : /POLIAMIDA|NYLON|\bPA\b/.test(s) ? 0xefe6d3 : 0xf3f2ee), m = fosco(cor), R = 0.62;
    const tranca = /TRANCAD|HMPE|DYNEEMA|RAPEL|SEMI.?ESTATICA|NR.?18|BOMBEIRO/.test(s), fio = /RAPEL|SEMI.?ESTATICA/.test(s) ? fosco(0x1d1e20) : /NR.?18|BOMBEIRO/.test(s) ? fosco(0x2a4c9b) : null;
    const ps = []; for (let i = 0; i <= 420; i++) { const a = 2 * PI * i / 100, v = i / 100, q = 4.1 + 0.5 * Math.sin(v * 2.1); ps.push(V(q * Math.cos(a), 0.62 + v * 0.62, q * Math.sin(a))); }
    ps.push(...suave([ps[420], [5.6, 2.6, 3.0], [6.3, 1.2, 4.6], [7.6, 0.64, 5.2], [10, 0.62, 4.4]], 60).slice(1));
    return Object.assign(grupo(cabo(ps, R, m, tranca ? { k: 12, passo: 7, fios: 4, mats: fio ? [m, m, fio, m, m, m] : null } : { k: 3, passo: 5.2, fios: 11, lados: 14 })), { vista: [0.35, 0.5] });
  },
  // ------------------------------------------------------------ acessórios
  SAPATILHO: (f) => {
    const m = metal(f), mod = f('MODELO');
    if (/COMPACT/.test(mod)) { const p = suave(gota(7.4, 5.6, 80, 0.1), 120, false); return Object.assign(grupo(ext(p.map((q) => [q.x, q.y]), 1.1, m, 0.1, [[4.9, 0, 1.25], elipse(2.35, 0, 0.72, 0.42)]), varre(p, 1, m, { secao: calha(0.75, 0.2) })), { vista: [0.5, 0.25] }); }
    const pes = /PESAD/.test(mod); return Object.assign(grupo(sapatilho(7.4, 5.4, pes ? 1.0 : 0.85, pes ? 0.42 : 0.16, m)), { vista: [0.55, 0.28] });
  },
  GRAMPO: (f) => { // U para cima, sela com abas e porcas embaixo, nas proporções da tabela
    const pes = /PESAD/.test(f('MODELO')), tab = GRAMPOS[pes ? 'PESADO' : 'LEVE'], pol = (bitola(f, 'DIÂMETRO / DIMENSÃO') || 12.7) / 25.4, ch = Object.keys(tab).reduce((a, b) => (Math.abs(b - pol) < Math.abs(a - pol) ? b : a)), [A, B, C, D, E, F] = tab[ch].map((x) => x * 7 / tab[ch][0]);
    const inox = /INOX/.test(f('MATERIAL')), m = metal(f, metalCor(pes ? 0xa3a9ad : 0xc3cad0, pes ? 0.56 : 0.38)), h = inox || pes === false ? m : metal((q) => (q === 'ACABAMENTO' && /FOGO/.test(f(q)) ? 'ELETROLITICO' : f(q)), ACO()), g = grupo(), r = D / 2, ax = (C + D) / 2;
    const hn = D * 0.8, cauda = D * 0.85, yb = cauda + hn, tf = E * (pes ? 0.24 : 0.2), y1 = yb + tf, topo = yb + E, ya = A - r - ax, c2 = C / 2 * 1.04;
    g.add(varre([...linha(V(-ax, yb * 0.6), V(-ax, ya), 10), ...arco(0, ya, ax, PI, 0, 48).slice(1), ...linha(V(ax, ya), V(ax, yb * 0.6), 10).slice(1)], r, h, { lados: 28 }));
    [-ax, ax].forEach((x) => g.add(poe(rosca(r, yb + E * 0.3, h), x, (yb + E * 0.3) / 2), poe(dePe(sext(D * 0.95, hn, h)), x, yb - hn / 2)));
    // abas: pé largo na flange, ponta arredondada na frente da haste e rasgo em U para o cabo
    const pe = ax + r * (pes ? 0.95 : 1.05), px = ax + r * 0.05, yn = y1 + E * 0.03, hr = topo - E * 0.16 - yn, tw = Math.max(D * 0.34, (F - D * 1.15) / 2), y0 = yb;
    const meia = [[pe - r * 0.3, y0], [pe, y0 + E * 0.08], [pe * 0.99, y1 + E * 0.04], [px + r * 0.62, yn + hr * 0.62], [px + r * 0.42, topo - E * 0.1], [px, topo], [px - r * 0.42, topo - E * 0.07]].map(([x, y]) => V(Math.max(x, c2 + 0.02), y));
    const fundo = [90, 72, 54, 36, 18, 0].map((q) => { const t = q * PI / 180; return V(c2 * Math.sin(t), yn + hr * (1 - Math.cos(t))); });
    const aba = suave([...meia, ...fundo, ...fundo.slice(0, -1).reverse().map((q) => V(-q.x, q.y)), ...[...meia].reverse().map((q) => V(-q.x, q.y))], 150);
    [-1, 1].forEach((z) => { const o = ext(aba, tw, m, Math.min(0.16, tw * 0.3)), q = o.geometry.attributes.position; for (let k = 0; k < q.count; k++) if (q.getZ(k) * z > 0) q.setZ(k, q.getZ(k) - z * tw * 0.42 * lim((q.getY(k) - y0) / (topo - y0), 0, 1)); macio(o.geometry); g.add(poe(o, 0, 0, z * (F - tw) / 2)); });
    const fl = pes ? F * 0.7 : F; g.add(poe(grupo(poe(ext(retArr(B, fl, pes ? fl * 0.47 : Math.min(0.5, F * 0.12)), pes ? tf : tf * 1.05, m, tf * (pes ? 0.32 : 0.12)), 0, 0, 0, PI / 2)), 0, yb + tf / 2), poe(caixa(c2 * 1.9, yn - yb, F * 0.8, m, 0.06), 0, (yn + yb) / 2));
    return Object.assign(g, { vista: [0.5, 0.26] });
  },
  ESTICADOR: (f) => { // forjado DIN 1480: corpo de barras chatas e olhal redondo; EFF: corpo longo e olhal alongado; leve: corpo de barras redondas
    const m = metal(f), mod = f('MODELO'), [a, b] = pontas2(mod), g = grupo(), leve = /LEVE|MALEAVEL/.test(mod), eff = /\bEFF\b|ALTA CAPACIDADE/.test(mod), L = eff ? 5.2 : 4.1, h = leve ? 0.95 : eff ? 0.72 : 0.85;
    [-1, 1].forEach((s) => g.add(varre(suave([[-L, s * 0.2], [-L + 0.7, s * h * 0.8], [-L + 1.5, s * h], [0, s * h], [L - 1.5, s * h], [L - 0.7, s * h * 0.8], [L, s * 0.2]], 70), leve ? 0.24 : 0.36, m, { esc: () => (leve ? [1, 1] : [1.5, 0.72]) })));
    [-1, 1].forEach((l) => g.add(poe(cilX(leve ? 0.6 : 0.76, 1.3, m), l * (L - 0.1), 0), poe(grupo(poe(rosca(0.36, L * 1.2, m), 0, 0, 0, 0, 0, PI / 2)), l * (L * 0.74 + 0.35), 0), poe(ponta(l < 0 ? a : b, m, !eff), l * (L + 0.9), 0, 0, 0, l < 0 ? PI : 0)));
    return Object.assign(g, { vista: [0.4, 0.4] });
  },
  MANILHA: (f) => { // corpo galvanizado com pino de aço liga preto; corpo largo com pino verde; tipo D e inox na mesma cor
    const m = metal(f, metalCor(0xa3a9ad, 0.52)), mod = f('MODELO'), igual = /INOX|COBRE|ALUMINIO/.test(f('MATERIAL')) || /TIPO D/.test(mod);
    return Object.assign(manilha(m, igual ? m : /LARGO/.test(mod) ? pintura(0x2c8a55, 0.4) : PRETO(), mod), { vista: [0.55, 0.2] });
  },
  GANCHO: (f) => { const a = f('TIPO DE OLHAL'), t = f('TIPO DE TRAVA'); return Object.assign(grupo(gancho(metal(f, grau(f) === 10 ? G10() : grau(f) === 8 ? G8() : VERMELHO()), { topo: /CLEVIS/.test(a) ? 'CLEVIS' : /GIRATORIO/.test(a) ? 'GIRATORIO' : 'OLHAL', trava: /AUTOMATIC/.test(t) ? 'AUTOMATICA' : /ENCURTADOR/.test(t) ? 'ENCURTADOR' : 'COMUM' })), { vista: [0.5, 0.15] }); },
  MOSQUETÃO: (f) => {
    const m = metal(f), mod = f('MODELO'), oval = /TIPO O|OVAL/.test(mod), ilhos = /C\/\s*ILHOS|COM ILHOS/.test(mod), g = grupo(), mt = metalCor(0xb4babf, 0.3);
    const p = suave(oval ? [V(1.6, 1.35), ...arco(0, 2.0, 1.6, 0, PI, 14), V(-1.6, 0), ...arco(0, -2.0, 1.6, PI, 2 * PI, 14), V(1.6, -1.35)] : [V(1.86, 1.5), ...arco(0, 2.1, 1.95, 0, PI, 14), V(-1.62, 0.3), V(-1.12, -2.0), ...(ilhos ? [V(-0.72, -3.1)] : [V(-0.8, -3.1), V(-0.35, -3.75), V(0.35, -3.75), V(0.8, -3.1)]), ...(ilhos ? [] : [V(0.95, -2.55)])], 150);
    const b = p[0], a = oval || !ilhos ? p[p.length - 1] : V(0.95, -2.55);
    g.add(varre(p, 0.42, m, { lados: 20 }), varre(linha(a, b, 10), 0.33, mt), poe(cilZ(0.16, 0.95, mt), a.x, a.y + 0.14));
    if (ilhos) g.add(poe(toro(0.86, 0.36, m), 0.08, -3.55), poe(toro(0.6, 0.16, mt), 0.08, -3.55), varre(linha(V(0.72, -3.05), a, 6), 0.4, m)); // olhal com ilhós na ponta estreita
    if (oval || /ROSCAD/.test(mod)) { const d = b.clone().sub(a), o = grupo(cil(0.58, 1.5, mt), Array.from({ length: 26 }, (_, i) => poe(caixa(0.055, 1.3, 0.08, mt, 0.02), 0.58 * Math.cos(PI * i / 13), 0, 0.58 * Math.sin(PI * i / 13), 0, -PI * i / 13))); o.position.copy(a.clone().lerp(b, oval ? 0.55 : 0.72)); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); g.add(o); }
    return Object.assign(g, { vista: [0.45, 0.18] });
  },
  TENSIONADOR: (f) => {
    const m = metal(f, VERMELHO()), g = grupo(), cat = /CATRACA/.test(f('MODELO')), ma = cat ? m : ACO(), gan = (l) => poe(grupo(corrente(linha(V(0.1, 0), V(2.1, 0), 10), 0.3, ma, 0.9), poe(gancho(m, { trava: 'ENCURTADOR' }), 2.5, 0, 0, 0, 0, PI / 2, 0.5)), l * 4.2, 0, 0, 0, l < 0 ? PI : 0);
    if (cat) g.add(cilX(0.72, 4.8, m), [-1, 1].map((l) => [poe(grupo(poe(rosca(0.46, 1.9, ma), 0, 0, 0, 0, 0, PI / 2)), l * 3.2, 0), poe(toro(0.45, 0.2, ma), l * 4.3, 0)]), cilX(1.12, 0.85, m), poe(ext([[-0.62, 0.4], [0.62, 0.4], [0.5, 2.4], [0.24, 3.2], [0.2, 6.6], [-0.2, 6.6], [-0.24, 3.2], [-0.5, 2.4]], 0.42, m, 0.08), 0, 0));
    else g.add(poe(ext([[-2.6, -0.35], [2.2, -0.55], [2.7, 0.1], [2.2, 0.6], [-2.6, 0.35]], 0.34, m, 0.06), 0, 0, 0.45), poe(ext([[-2.6, -0.35], [2.2, -0.55], [2.7, 0.1], [2.2, 0.6], [-2.6, 0.35]], 0.34, m, 0.06), 0, 0, -0.45), poe(cilZ(0.3, 1.6, ma), 2.1, 0), poe(cilZ(0.3, 1.6, ma), 0.9, 0.05), poe(caixa(6.6, 0.55, 0.5, m, 0.25), -0.7, 1.5, 0, 0, 0, -0.42), poe(cilX(0.38, 1.7, fosco(0x222428)), -3.35, 2.68, 0, 0, 0, -0.42), [-1, 1].map((l) => [poe(cilX(0.42, 1.5, ma), l * 3.2, 0), poe(toro(0.45, 0.2, ma), l * 4.2, 0)]));
    return Object.assign(g.add(gan(-1), gan(1)), { vista: [0.35, 0.28] });
  },
  DESTORCEDOR: (f) => { // alça oblonga com a porca por dentro e o outro terminal girando no pescoço
    const m = metal(f, metalCor(0xa3a9ad, 0.5)), [a, b] = pontas2(f('MODELO')), g = grupo(), jj = a === 'M' && b === 'M';
    if (jj) g.add(cilX(0.95, 1.5, m), poe(cilX(0.99, 0.1, ESCURO()), 0.2, 0), poe(ponta('M', m), -1.1, 0, 0, 0, PI), poe(ponta('M', m), 1.2, 0));
    else g.add(varre(suave([[0, 0.75], [-1.1, 1.32], [-2.9, 1.42], [-4.1, 0.95], [-4.55, 0], [-4.1, -0.95], [-2.9, -1.42], [-1.1, -1.32], [0, -0.75]], 90), 0.42, m), ext([[-0.45, -0.95], [0.4, -0.75], [0.4, 0.75], [-0.45, 0.95]], 1.3, m, 0.22), poe(deitaX(sext(0.72, 0.75, m)), -0.9, 0), poe(cilX(0.4, 1.6, m), 0.5, 0), poe(cilX(0.72, 0.4, m, 0.6), 0.75, 0), poe(b === 'M' || a === 'M' ? ponta('M', m) : grupo(poe(toro(1.12, 0.42, m), 1.4, 0)), 0.95, 0));
    return Object.assign(g, { vista: [0.45, 0.35] });
  },
  OLHAL: (f) => {
    const m = metal(f), mod = f('MODELO'), g = grupo();
    if (/ARTICULAD/.test(mod)) { // alça forjada laranja girando em volta do cubo
      const al = [[0, 6.4], [1.5, 5.85], [2.0, 4.4], [1.5, 2.6], [1.75, 1.0], [1.95, -0.1], [1.5, -0.35], [1.2, 0.5], [0.95, 1.5], [0, 1.95]], c = suave([...al, ...al.slice(1, -1).reverse().map(([x, y]) => [-x, y])], 150, true), tin = metal(f, G10(), G10());
      g.add(ext(c, 1.1, tin, 0.3, [elipse(0, 4.15, 1.0, 1.4)]), cil(1.0, 0.9, ACO(), 1.15).translateY(0.05), poe(cil(1.15, 0.5, ACO(), 0.95), 0, 0.7), poe(dePe(sext(0.7, 0.5, ACO())), 0, 1.2), poe(cil(1.2, 0.18, ACO()), 0, -0.45), poe(rosca(0.55, 2.0, ACO()), 0, -1.5));
    } else if (/SOLDAVEL/.test(mod)) g.add(poe(elo(2.7, 3.7, 0.95, metal(f, VERMELHO())), 0, 1.75), deitaX(ext([...arco(0, 0.05, 1.05, 0.1, PI - 0.1, 24), V(-1.25, -0.95), V(1.25, -0.95)], 2.35, metalCor(0xd5d8da, 0.5), 0.1)));
    else if (/444/.test(mod)) g.add(poe(ext([...arco(0, 0, 1.25, -1.05, PI + 1.05, 50), V(-0.5, -1.7), V(0.5, -1.7)], 1.0, m, 0.08, [[0, 0, 0.62]]), 0, 2.6), poe(cil(0.5, 1.8, m), 0, 0.5), poe(rosca(0.5, 3.6, m), 0, -2.0));
    else if (/PORCA/.test(mod)) g.add(poe(toro(1.6, 0.46, m), 0, 2.0), poe(cil(1.12, 0.95, m), 0, 0.1), poe(malha(new T.TorusGeometry(0.6, 0.1, 12, 40), ESCURO()), 0, -0.38, 0, PI / 2));
    else g.add(poe(toro(1.6, 0.46, m), 0, 2.0), poe(cil(1.12, 0.8, m), 0, 0.2), poe(cil(0.5, 0.3, m), 0, -0.3), poe(rosca(0.6, 1.9, m), 0, -1.3));
    return Object.assign(g, { vista: [0.5, 0.2] });
  },
  SOQUETE: (f) => {
    const m = metal(f, AZUL(), AZUL()), mod = f('MODELO'), g = grupo(), mc = ACO(), ca = (x) => cabo(linha(V(x, 0), V(x + 5.2, 0), 30), 0.55, mc);
    if (/PEE/.test(mod)) g.add(soquete('PEE', m));
    else if (/BOTAO/.test(mod)) g.add(ca(1.2), cilX(1.05, 2.4, m), poe(cilX(1.0, 0.25, m, 1.05), -1.3, 0), poe(cilX(0.62, 0.3, m, 1.05), 1.35, 0));
    else if (/CUNHA/.test(mod)) {
      const c = [[-2.6, 0.95], [1.9, 1.75], [1.9, -1.55], [-2.6, -0.75]]; // corpo afunilado aberto
      [-0.72, 0.72].forEach((z) => g.add(poe(ext(c, 0.3, m, 0.08), 0, 0, z)));
      g.add(poe(ext([[-2.6, 1.0], [1.9, 1.8], [1.9, 1.45], [-2.6, 0.65]], 1.6, m, 0.05), 0, 0), poe(ext([[-2.6, -0.8], [1.9, -1.6], [1.9, -1.25], [-2.6, -0.45]], 1.6, m, 0.05), 0, 0));
      g.add(cabo(suave([[-6.2, 0.35], [-2.6, 0.42], [0.6, 0.95], [1.9, 0.75], [2.3, 0.05], [1.9, -0.65], [0.4, -0.75], [-2.6, -0.25], [-4.6, -0.7]], 90), 0.4, mc), poe(ext([[-1.2, 0.18], [1.3, 0.55], [1.75, 0.05], [1.3, -0.4], [-1.2, 0.0]], 0.8, ESCURO(), 0.06), 0, 0));
      g.add([-0.72, 0.72].map((z) => poe(ext([...arco(3.9, 0.1, 0.95, -PI / 2, PI / 2, 30), V(1.7, 1.55), V(1.7, -1.35)], 0.42, m, 0.08), 0, 0, z)), poe(cilZ(0.45, 2.8, mc), 3.9, 0.1), poe(sext(0.75, 0.4, mc), 3.9, 0.1, 1.3));
    } else g.add(soquete(/ABERT/.test(mod) ? 'ABERTO' : 'FECHADO', m));
    return Object.assign(g, { vista: [-0.5, 0.32] });
  },
  ANELÃO: (f) => {
    const m = metal(f, G8(), G8()), d = bitola(f, 'DIÂMETRO / DIMENSÃO') || 22, c = num(f('COMPRIMENTO DO ANEL (MM)')) || d * 8, l = num(f('LARGURA DO ANEL (MM)')) || c * 0.6, W = 5 * lim(l / c, 0.25, 1), H = 5, g = grupo(elo(W, H, lim(5 * d / c, 0.3, 1.3), m));
    if (/SOLDAD/.test(f('MODELO'))) g.add(poe(varre(linha(V(0, -0.12), V(0, 0.12), 4), lim(5 * d / c, 0.3, 1.3) * 0.54, m), W / 2 + lim(5 * d / c, 0.3, 1.3) / 2, 0));
    return Object.assign(g, { vista: [0.55, 0.2] });
  },
  'ANEL C/ SUB ELO': (f) => {
    const m = metal(f, G8(), G8()), d = bitola(f, 'DIÂMETRO / DIMENSÃO') || 22, c = num(f('COMPRIMENTO DO ANEL (MM)')) || d * 8, l = num(f('LARGURA DO ANEL (MM)')) || c * 0.55, cs = num(f('COMPRIMENTO DOS SUB ELOS (MM)')) || c * 0.55, ls = num(f('LARGURA DOS SUB ELOS (MM)')) || cs * 0.5, e = 5 / c;
    const D = lim(d * e, 0.3, 1.1), W = 5 * lim(l / c, 0.3, 1), h = 5 * lim(cs / c, 0.25, 0.9), w = 5 * lim(ls / c, 0.14, 0.6), ds = Math.min(D * 0.8, w * 0.6);
    return Object.assign(grupo(elo(W, 5, D, m), [-1, 1].map((s) => poe(elo(w, h, ds, m), s * Math.max(ds * 1.05, W * 0.2), -2.5 - h / 2 + ds * 0.2, 0, 0, PI / 2 - s * 0.35, s * 0.2))), { vista: [0.5, 0.15] });
  },
  // ----------------------------------------------------------- equipamentos
  TALHA: (f) => { // manual e de alavanca em laranja; elétrica em amarelo com recolhedor preto
    const el = /ELETRIC/.test(f('DESCRIÇÃO')), al = /ALAVANCA|CATRACA/.test(f('DESCRIÇÃO')), mc = el ? G8() : G10(), pr = fosco(0x25282b), ma = ACO(), esc = metalCor(0x3b3f43, 0.5), g = grupo();
    if (el) g.add(caixa(3.4, 2.7, 2.4, mc, 0.4), poe(cilX(1.2, 1.9, mc), 2.5, 0), Array.from({ length: 6 }, (_, i) => poe(cilX(1.27, 0.08, mc), 1.95 + i * 0.27, 0)), poe(caixa(1.7, 2.4, 1.7, pr, 0.35), -1.3, -2.4, 0.5));
    else g.add(caixa(al ? 2.7 : 3.7, 3.1, 1.7, mc, 0.75), poe(cilZ(1.15, 0.4, mc), 0, 0, 0.95), poe(cilZ(0.75, 0.3, pr), 0, 0, 1.15), [-1, 1].map((x) => [-1, 1].map((y) => poe(cilZ(0.14, 0.2, ma), x * (al ? 0.95 : 1.4), y * 1.1, 0.88))));
    if (al) g.add(poe(ext([[-0.5, 0.4], [0.5, 0.4], [0.62, -3.4], [0.42, -4.2], [-0.42, -4.2], [-0.62, -3.4]], 0.5, mc, 0.12), 0.5, -0.4, 1.5, 0, 0, 0.55), poe(cil(0.42, 1.7, pr), 3.2, -4.75, 1.5, 0, 0, 0.55));
    g.add(poe(gancho(mc, { topo: '' }), 0, el ? 0.3 : 0.6, 0, PI, 0, 0, 0.55), corrente(linha(V(0.4, -1.4), V(0.4, -6.2), 30), 0.26, esc), poe(caixa(1.1, 0.9, 0.9, mc, 0.25), 0.4, -6.4), poe(gancho(mc, { topo: '' }), 0.4, -6.2, 0, 0, 0, 0, 0.55));
    if (!el && !al) g.add([-1.25, 1.25].map((x) => corrente(linha(V(x, -0.2, -1.2), V(x * 0.9, -5.6, -1.2), 30), 0.17, ma)), corrente(suave([[-1.12, -5.6, -1.2], [-0.6, -6.4, -1.2], [0.6, -6.4, -1.2], [1.12, -5.6, -1.2]], 20), 0.17, ma));
    if (el) g.add(varre(suave([[1.9, -1.2, 0.9], [2.0, -3, 1.2], [2.1, -5, 1.2]], 30), 0.09, pr), poe(caixa(0.75, 1.9, 0.5, mc, 0.2), 2.1, -5.8, 1.2), [-5.4, -6.0].map((y, i) => poe(cilZ(0.2, 0.62, i ? pr : VERMELHO()), 2.1, y, 1.2)));
    return Object.assign(g, { vista: [0.5, 0.12] });
  },
  POLIA: (f, n, abre, mc = LIMAO(), oval = false) => {
    const ma = mc, pr = ESCURO(), g = grupo(), e = 0.62, tot = n * e + (n + 1) * 0.2;
    const roda = () => malha(new T.LatheGeometry([[0.4, -0.3], [2.2, -0.3], [2.3, -0.26], [1.9, 0], [2.3, 0.26], [2.2, 0.3], [0.4, 0.3]].map((p) => new T.Vector2(...p)), 72), pr);
    for (let i = 0; i < n; i++) g.add(poe(roda(), 0, 0, (i - (n - 1) / 2) * (e + 0.2), PI / 2));
    const placa = [...arco(0, 0, 2.05, PI + 0.5, 2 * PI - 0.5, 30), V(0.95, 2.9), V(-0.95, 2.9)];
    for (let i = 0; i <= n; i++) g.add(poe(ext(placa, 0.2, mc, 0.05), 0, 0, -tot / 2 + 0.1 + i * (e + 0.2), 0, 0, abre && i === n ? -0.55 : 0));
    g.add(cilZ(0.5, tot + 0.5, ACO()), poe(sext(0.72, 0.35, ACO()), 0, 0, tot / 2 + 0.25), poe(cilZ(0.32, tot + 0.4, ma), 0, 2.4), poe(caixa(1.3, 0.8, Math.max(0.6, tot - 0.35), mc, 0.2), 0, 2.75));
    g.add(oval ? poe(elo(1.3, 2.3, 0.62, ma), 0, 4.7) : poe(gancho(ma, { topo: '' }), 0, 2.4, 0, PI, 0, 0, 0.62), poe(cil(0.6, 0.6, ma), 0, 3.3));
    return Object.assign(g, { vista: [0.6, 0.12] });
  },
  PATESCA: (f) => MODELOS.POLIA(f, 1, false, LIMAO(), /OLHAL/.test(f('DESCRIÇÃO'))),
  MOITÃO: (f) => { // par de blocos em linha, com as roldanas pretas e um gancho em cada ponta
    const n = /\b3\b|TRES/.test(f('DESCRIÇÃO')) ? 3 : /\b1\b|UMA/.test(f('DESCRIÇÃO')) ? 1 : 2, me = metalCor(0x9aa0a5, 0.45), co = fosco(0xe9e2d0);
    return Object.assign(grupo([-1, 1].map((l) => poe(MODELOS.POLIA(f, n, false, me), l * 3.6, 0, 0, 0, 0, l * -PI / 2)), Array.from({ length: n }, (_, i) => [-1, 1].map((y) => cabo(linha(V(-3.6, y * 1.95, (i - (n - 1) / 2) * 0.82), V(3.6, y * 1.95, (i - (n - 1) / 2) * 0.82), 30), 0.2, co, { k: 3, passo: 6 })))), { vista: [0.3, 0.35] });
  },
  CADERNAL: (f) => MODELOS.POLIA(f, /\b3\b|TRES/.test(f('DESCRIÇÃO')) ? 3 : 2, false, LIMAO(), /OLHAL/.test(f('DESCRIÇÃO'))),
  TIRFOR: () => { // guincho de alavanca: corpo cinza de alumínio, duas alavancas curtas, cabo com gancho vermelho
    const mc = metalCor(0xa9adb0, 0.55, 0.7), ma = ACO(), pr = fosco(0x25282b), g = grupo();
    g.add(ext([[-4.4, -0.55], [-4.2, 0.25], [-1.9, 1.35], [2.5, 1.5], [3.5, 1.15], [3.8, -1.05], [-2.9, -1.4], [-4.1, -1.1]], 1.45, mc, 0.18), poe(caixa(2.6, 0.75, 0.1, pr, 0.08), 1.6, -0.3, 0.74), [[-3.6, -0.35], [-2.6, 0.2], [3.1, 0.7], [3.2, -0.7], [-1.6, -0.9]].map(([x, y]) => poe(sext(0.2, 0.12, ma), x, y, 0.76)), poe(cilZ(0.3, 2.0, ma), -3.75, -0.4));
    g.add(poe(caixa(0.55, 2.5, 0.4, mc, 0.2), 0.7, 2.1, 0, 0, 0, -0.75), poe(caixa(0.5, 1.8, 0.4, mc, 0.2), -0.9, 1.8, 0, 0, 0, -0.75), cabo(linha(V(3.6, 0.1), V(8.2, 0.1), 40), 0.28, ma), poe(gancho(VERMELHO(), { topo: '' }), 7.9, 0.1, 0, 0, 0, PI / 2, 0.42), poe(cil(0.24, 7.2, ma), -0.4, -1.0, 2.2, 0, 0, PI / 2 - 0.12), poe(cil(0.32, 1.7, pr), 3.2, -0.57, 2.2, 0, 0, PI / 2 - 0.12));
    return Object.assign(g, { vista: [0.3, 0.3] });
  },
  GUINCHO: () => {
    const mc = LIMAO(), ma = ACO(), pr = fosco(0x25282b), g = grupo(poe(caixa(9.4, 0.4, 4, mc, 0.1), 0, -2.5), poe(cilX(0.95, 4.4, ma), 0.4, 0));
    g.add([-1.9, 2.7].map((x) => [poe(cilX(2.05, 0.22, mc), x, 0), poe(deitaX(ext([[-1.7, -2.4], [1.7, -2.4], [0.7, 0.6], [-0.7, 0.6]], 0.3, mc, 0.05)), x < 0 ? x - 0.4 : x + 0.4, 0)]), poe(cilX(1.35, 2.9, pr), -4.0, 0), Array.from({ length: 9 }, (_, i) => poe(cilX(1.45, 0.08, pr), -5.1 + i * 0.28, 0)), poe(caixa(1.2, 2.6, 2.6, mc, 0.4), 3.9, -0.2));
    const h = []; for (let i = 0; i <= 13 * 28; i++) { const a = 2 * PI * i / 28; h.push(V(-1.6 + 4 * i / (13 * 28), 1.18 * Math.cos(a), 1.18 * Math.sin(a))); }
    const u = h[h.length - 1]; h.push(V(u.x, u.y, u.z + 0.6)); g.add(cabo(h.slice(0, -1), 0.17, ma, { lados: 6 }), cabo(linha(V(2.4, 1.2, 0), V(2.5, 0.75, 3), 20), 0.17, ma, { lados: 6 }));
    return Object.assign(g, { vista: [0.55, 0.38] });
  },
  'BARRA DE CARGA': () => {
    const mc = LIMAO(), ma = ACO(), g = grupo(caixa(13, 1.1, 0.9, mc, 0.12), poe(ext([[-1.6, 0], [1.6, 0], [0.75, 2.0], [-0.75, 2.0]], 0.5, mc, 0.06, [[0, 1.3, 0.42]]), 0, 0.5));
    [-5.6, -2.8, 2.8, 5.6].forEach((x) => g.add(poe(ext([[-0.6, 0], [0.6, 0], [0.5, -1.1], [-0.5, -1.1]], 0.4, mc, 0.05, [[0, -0.65, 0.26]]), x, -0.5), Math.abs(x) > 5 && poe(gancho(ma), x, -1.7, 0, 0, PI / 2, 0, 0.45)));
    return Object.assign(g.add(poe(elo(1.5, 2.3, 0.42, ma), 0, 2.75, 0, 0, PI / 2)), { vista: [0.45, 0.2] });
  },
  BALANCIM: () => { // balancim fixo: viga I com olhal central e olhais nas pontas
    const mc = LIMAO(), g = grupo(poe(caixa(13, 0.22, 1.7, mc, 0.05), 0, 0.72), poe(caixa(13, 0.22, 1.7, mc, 0.05), 0, -0.72), caixa(13, 1.4, 0.26, mc, 0.05), [-1, 1].map((l) => poe(caixa(0.22, 1.4, 1.6, mc, 0.05), l * 6.35, 0)));
    g.add(poe(ext([V(-1.75, 0), ...arco(0, 1.9, 0.95, PI - 0.25, 0.25, 24), V(1.75, 0)], 0.5, mc, 0.07, [elipse(0, 1.65, 0.48, 0.78)]), 0, 0.8), [-1, 1].map((l) => poe(ext([V(-1.0, 0), ...arco(0, -0.75, 0.7, PI + 0.2, 2 * PI - 0.2, 20), V(1.0, 0)], 0.45, mc, 0.06, [[0, -0.75, 0.3]]), l * 5.3, -0.8)));
    [-1, 1].forEach((l) => Array.from({ length: 6 }, (_, i) => g.add(poe(ext([[0, 0], [0.24, 0], [0.42, 0.42], [0.18, 0.42]], 0.03, PRETO(), 0), l * 4.6 + (i - 3) * 0.44, -0.5, 0.15))));
    return Object.assign(g, { vista: [0.4, 0.2] });
  },
  TENAZ: () => {
    const mc = LIMAO(), ma = ACO(), g = grupo(poe(elo(1.6, 2.4, 0.5, ma), 0, 6.0));
    [-1, 1].forEach((l) => g.add(poe(varre(suave([[l * -1.75, 2.35], [l * -0.9, 1.2], [0, 0], [l * 1.9, -1.3], [l * 2.6, -3.0], [l * 1.6, -4.7]], 80), (t) => 0.42 - 0.06 * t, mc, { esc: () => [0.8, 1.35] }), 0, 0, l * 0.34), poe(caixa(0.55, 1.1, 1.8, ma, 0.12), l * 1.35, -4.75, 0, 0, 0, l * -0.25), varre(linha(V(l * -1.75, 2.35, l * 0.34), V(0, 4.75), 8), 0.24, ma), poe(cilZ(0.34, 1.0, ma), l * -1.75, 2.35, l * 0.2)));
    return Object.assign(g.add(cilZ(0.55, 1.7, ma)), { vista: [0.45, 0.12] });
  },
  'PEGA - CLAMP': () => {
    const mc = G8(), ver = VERMELHO(), ma = ACO(), g = grupo(), s = suave([[-2.4, -2.9], [-2.4, 0.4], [-1.5, 2.2], [0, 2.7], [1.5, 2.2], [2.3, 0.6], [2.3, -2.9], [0.75, -2.9], [0.55, -0.6], [0, 0], [-0.55, -0.6], [-0.75, -2.9]], 140, true);
    g.add([-0.62, 0.62].map((z) => poe(ext(s, 0.42, mc, 0.1), 0, 0, z)), caixa(3.2, 1.2, 0.9, mc, 0.2).translateY(1.3), poe(cilZ(0.95, 0.95, ma), 1.25, -1.6), poe(cilZ(0.62, 0.95, ma), -1.05, -1.7), poe(cilZ(0.32, 1.9, ma), 1.55, -0.5), poe(cilZ(0.32, 1.9, ma), 0, 1.7), poe(caixa(0.55, 2.3, 0.3, ver, 0.24), 1.55, 0.6, 1.0, 0, 0, 0.5), poe(toro(1.15, 0.36, ver), 0, 5.0), poe(caixa(1.05, 2.5, 0.6, ver, 0.18), 0, 2.75), poe(caixa(0.4, 4.2, 6.4, metalCor(0x8d9499, 0.55), 0.03), 0.12, -3.4));
    return Object.assign(g, { vista: [0.6, 0.16] });
  },
  'LEVANTADOR MAGNÉTICO': () => {
    const mc = G8(), ma = ACO(), pr = fosco(0x25282b), g = grupo(caixa(7.4, 2.4, 2.8, mc, 0.25), poe(caixa(7.4, 0.7, 3.0, ma, 0.08), 0, -1.5), poe(caixa(7.6, 0.72, 0.5, metalCor(0xc9a24a, 0.4), 0.05), 0, -1.5), poe(cilX(1.0, 0.7, ma), 3.95, 0.1), poe(caixa(0.45, 4.6, 0.5, ma, 0.2), 4.45, 2.0, 0.6, 0.35), poe(cil(0.34, 1.4, pr), 4.45, 4.35, 1.45, 0.35));
    return Object.assign(g.add(poe(ext([[-1.1, 0], [1.1, 0], [0.7, 1.1], [-0.7, 1.1]], 0.9, mc, 0.08, [[0, 0.65, 0.3]]), 0, 1.15), poe(varre(suave([[0, 0, -0.75], [0, 1.4, -0.95], [0, 2.4, 0], [0, 1.4, 0.95], [0, 0, 0.75]], 60), 0.3, ma), 0, 1.8), poe(cilZ(0.28, 2.1, ma), 0, 1.8), poe(caixa(8.6, 0.35, 4.6, metalCor(0x8d9499, 0.6), 0.05), 0, -2.05)), { vista: [0.55, 0.3] });
  },
};

// ------------------------------------------------------ escolha do modelo
const limpo = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
/** Palavras → modelo, da mais específica para a mais geral (texto sem acento). */
const PALAVRAS = [
  [/LINGAS? (DE |EM )?CORRENTE|CORRENTE.*\b[1-4] PERNAS?/, 'LINGAS DE CORRENTE'], [/LEVANTADOR|MAGNETIC/, 'LEVANTADOR MAGNÉTICO'], [/BALANCIM/, 'BALANCIM'], [/BARRA DE CARGA/, 'BARRA DE CARGA'],
  [/\bCINTAS?\b/, 'CINTAS / PROTETORES'], [/\bLINGAS?\b|\bLACOS?\b|\bESTROPOS?\b|GROMMET/, 'LAÇOS / LINGAS DE CABO DE AÇO'],
  [/\bTALHAS?\b/, 'TALHA'], [/PATESCA/, 'PATESCA'], [/MOITAO|MOITOES/, 'MOITÃO'], [/CADERNA/, 'CADERNAL'], [/TIRFOR/, 'TIRFOR'], [/GUINCHO/, 'GUINCHO'], [/TENAZ/, 'TENAZ'], [/CLAMP|PEGA[- ]CHAPA/, 'PEGA - CLAMP'],
  [/SUB[- ]?ELO/, 'ANEL C/ SUB ELO'], [/ANELAO|ANEL DE CARGA/, 'ANELÃO'], [/MANILHA/, 'MANILHA'], [/MOSQUETAO/, 'MOSQUETÃO'], [/ESTICADOR/, 'ESTICADOR'], [/TENSIONADOR/, 'TENSIONADOR'], [/DESTORCEDOR|DISTORCEDOR/, 'DESTORCEDOR'], [/SOQUETE/, 'SOQUETE'],
  [/SAPATILH[OA]/, 'SAPATILHO'], [/GRAMPO|\bCLIPS?\b/, 'GRAMPO'], [/GANCHO/, 'GANCHO'], [/OLHAL/, 'OLHAL'], [/\bCORDAS?\b/, 'CORDAS'], [/CORRENTE/, 'CORRENTES'], [/\bCABOS?\b/, 'CABO DE AÇO'],
];
const EQUIP = ['TALHA', 'PATESCA', 'MOITÃO', 'CADERNAL', 'TIRFOR', 'GUINCHO', 'BARRA DE CARGA', 'BALANCIM', 'TENAZ', 'PEGA - CLAMP', 'LEVANTADOR MAGNÉTICO'];

/** Define o desenho do item: { modelo, valores, texto } ou null quando não há modelo. */
export function escolher({ material = '', valores = {}, texto = '' }) {
  if (material === 'EQUIPAMENTOS DIVERSOS') { if (EQUIP.includes(valores.TIPO)) return { modelo: valores.TIPO, valores, texto: '' }; texto = `${valores['DESCRIÇÃO'] || ''} ${texto}`; }
  else if (material !== 'POLIA' && MODELOS[material]) return { modelo: material, valores, texto: '' };
  else texto = `${Object.values(valores).join(' ')} ${texto}`;
  const t = limpo(texto), achado = PALAVRAS.find(([re]) => re.test(t));
  return achado ? { modelo: achado[1], valores: {}, texto: t } : null;
}
/** Leitor de campos: valor do campo (sem acento) ou, no texto livre, o próprio texto. */
function leitor({ valores, texto }) {
  const f = (r) => (texto ? (/\(MM\)$/.test(r) ? '' : texto) : limpo(valores[r])); // medidas em mm só vêm de campo próprio
  f.sim = (r) => (texto ? texto.includes(limpo(r).split(' ')[0].replace(/(ES|IS|S)$/, '')) : limpo(valores[r]) === 'SIM');
  return f;
}

// ------------------------------------------------------------ renderização
async function preparar() {
  if (motor && (await motor).r.getContext().isContextLost()) motor = null; // placa de vídeo reiniciada
  motor ||= montarEstudio().catch((e) => { motor = null; throw e; });
  return motor;
}
async function montarEstudio() {
  T ||= await import(LIB3D);
  const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(LARG * 1.5, ALT * 1.5, false); r.setClearColor(0xffffff, 0);
  r.toneMapping = T.LinearToneMapping; r.toneMappingExposure = 1.0; // linear: não lava as cores das cintas e pinturas
  r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
  // estúdio: paredes claras, caixas de luz e faixas escuras para o reflexo dos metais
  const est = new T.Scene(), painel = (cor, w, h, x, y, z) => { const o = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(cor[0], cor[1], cor[2]), side: T.DoubleSide })); o.position.set(x, y, z); o.lookAt(0, 0, 0); est.add(o); };
  est.add(new T.Mesh(new T.SphereGeometry(40, 32, 16), new T.MeshBasicMaterial({ color: new T.Color(0.52, 0.525, 0.535), side: T.BackSide })));
  painel([5, 5, 5], 22, 12, 0, 24, 4); painel([3.6, 3.6, 3.8], 9, 22, -22, 8, 12); painel([2.6, 2.6, 2.6], 7, 20, 23, 5, 9); painel([0.05, 0.05, 0.06], 40, 7, 0, -4, 25); painel([0.06, 0.06, 0.07], 9, 26, 14, 4, 22); painel([0.22, 0.22, 0.22], 60, 60, 0, -26, 0);
  const pm = new T.PMREMGenerator(r), env = pm.fromScene(est, 0.02).texture; pm.dispose();
  return { r, env };
}
/** Sombra de contato: silhueta vista de cima, desfocada por redução. */
function sombra(r, cena, caixaB) {
  const c = caixaB.getCenter(V(0, 0)), t = caixaB.getSize(V(0, 0)), l = Math.max(t.x, t.z) * 1.5 + 2, cam = new T.OrthographicCamera(-l / 2, l / 2, l / 2, -l / 2, 0.01, t.y + 4);
  cam.position.set(c.x, caixaB.max.y + 1, c.z); cam.up.set(0, 0, -1); cam.lookAt(c.x, caixaB.min.y, c.z);
  const env = cena.environment; cena.overrideMaterial = new T.MeshBasicMaterial({ color: 0x000000 }); cena.environment = null; r.clear(); r.render(cena, cam); cena.overrideMaterial = null; cena.environment = env;
  const q = document.createElement('canvas'); q.width = q.height = 256; const a = document.createElement('canvas'); a.width = a.height = 30;
  a.getContext('2d').drawImage(r.domElement, 2, 2, 26, 26); const g = q.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, 256, 256);
  const p = new T.Mesh(new T.PlaneGeometry(l * 30 / 26, l * 30 / 26), new T.MeshBasicMaterial({ map: new T.CanvasTexture(q), transparent: true, opacity: 0.24, depthWrite: false, toneMapped: false }));
  p.rotation.x = -PI / 2; p.position.set(c.x, caixaB.min.y - 0.02, c.z); return p;
}
function fotografar({ r, env }, alvo) {
  const cena = new T.Scene(); cena.environment = env; cena.add(alvo); alvo.updateMatrixWorld(true);
  const b = new T.Box3().setFromObject(alvo, true), c = b.getCenter(V(0, 0)), raio = b.getSize(V(0, 0)).length() / 2, [az, el] = alvo.vista || [0.5, 0.25];
  const piso = sombra(r, cena, b); cena.add(piso);
  const luz = new T.DirectionalLight(0xffffff, 1.7); luz.position.copy(c).add(V(-0.55, 1.3, 0.8).multiplyScalar(raio * 2)); luz.target.position.copy(c); luz.castShadow = true;
  Object.assign(luz.shadow.camera, { left: -raio, right: raio, top: raio, bottom: -raio, near: 0.1, far: raio * 6 }); luz.shadow.mapSize.set(2048, 2048); luz.shadow.normalBias = raio * 0.004; luz.shadow.bias = -0.0005; luz.shadow.radius = 5; cena.add(luz, luz.target);
  const cam = new T.PerspectiveCamera(24, LARG / ALT, 0.1, raio * 60), dir = V(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  // enquadra pelos vértices reais, deixando espaço para a legenda embaixo
  const ps = []; alvo.traverse((o) => { if (!o.isMesh) return; const a = o.geometry.attributes.position, passo = Math.max(1, Math.floor(a.count / 160)); for (let i = 0; i < a.count; i += passo) ps.push(V(0, 0).fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld)); });
  let mira = c.clone(), dist = raio * 5;
  for (let k = 0; k < 7; k++) {
    cam.position.copy(mira).addScaledVector(dir, dist); cam.lookAt(mira); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const p of ps) { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const h = Math.tan(cam.fov * PI / 360) * dist, dx = (x0 + x1) / 2, dy = (y0 + y1) / 2 - 0.09;
    mira.addScaledVector(V(1, 0, 0).applyQuaternion(cam.quaternion), dx * h * cam.aspect).addScaledVector(V(0, 1, 0).applyQuaternion(cam.quaternion), dy * h);
    dist *= Math.max((x1 - x0) / 1.84, (y1 - y0) / 1.6);
  }
  cam.position.copy(mira).addScaledVector(dir, dist); cam.lookAt(mira); cam.updateMatrixWorld(); r.clear(); r.render(cena, cam);
  const q = document.createElement('canvas'); q.width = LARG; q.height = ALT; const g = q.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, LARG, ALT); g.imageSmoothingQuality = 'high'; g.drawImage(r.domElement, 0, 0, LARG, ALT);
  g.font = '44px Arial, Helvetica, sans-serif'; g.fillStyle = '#6b746f'; g.textAlign = 'center'; g.fillText('Imagem ilustrativa', LARG / 2, ALT - 20);
  alvo.traverse((o) => o.isMesh && o.geometry.dispose()); piso.material.map.dispose(); luz.shadow.map?.dispose();
  return q.toDataURL('image/png');
}
const prontas = new Map();
/** Gera a imagem (PNG em data URL) do item. null = item sem modelo; lança erro se o navegador não tiver 3D. */
export async function imagemDoItem(item) {
  const e = escolher(item); if (!e) return null;
  const chave = JSON.stringify(e); if (prontas.has(chave)) return prontas.get(chave);
  const mt = await preparar(), url = fotografar(mt, MODELOS[e.modelo](leitor(e)));
  const x = { dataUrl: url, modelo: e.modelo }; if (prontas.size > 40) prontas.clear(); prontas.set(chave, x); return x;
}
/** Faixa branca de 1 px: mantém a posição das imagens no Word quando um item não tem desenho. */
export const vazio = () => { const c = document.createElement('canvas'); c.width = 1800; c.height = 1; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1800, 1); return c.toDataURL('image/png'); };
export const MODELOS_DISPONIVEIS = Object.keys(MODELOS).filter((k) => k !== 'POLIA');
