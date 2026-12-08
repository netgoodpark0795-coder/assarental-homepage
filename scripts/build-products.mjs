// 상품 상세페이지 자료 만들기: node scripts/build-products.mjs [--download-images]
//
// 1) index.html의 상품 칸(이름·가격·사진)을 읽고
// 2) assarental.kr에서 같은 이름의 상품 상세 페이지를 찾아 설명·사양·요금제를 뽑아
// 3) data/products.json에 저장하고, index.html 상품 칸을 product.html?id=… 로 연결한다.
// 상세 사진은 기본으로 받지 않고 목록만 보여 준다. 받을 때만 --download-images를 붙인다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = 'https://assarental.kr';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOWNLOAD = process.argv.includes('--download-images');
const CACHE = process.env.ASSA_CACHE; // (선택) 받아 둔 상세 페이지 폴더
const UA = { headers: { 'User-Agent': 'Mozilla/5.0' } };
const SHARED_IMG = '20dda0aedf834ee5e47a8856f9475edb'; // 모든 상품에 똑같이 붙는 후기·별점 그림: 넣지 않음
const FORBIDDEN = /판매|구매|010-?\d{3,4}-?\d{4}/; // 홈페이지 규칙: 넣지 않는 말
// 넣지 않는 사진 (2026-12-08 한 장씩 보고 정함)
//  - 문서세단기 상세 그림: 제조사가 만든 그림이라 "제조/판매·구입" 글자, 트럭 번호판, 제조사 전화번호,
//    "무단 사용 시 민·형사상 책임" 경고가 들어 있음
//  - 의료기기 사진 2·3번: 사람 얼굴이 보임
const SKIP_DETAIL_CATS = ['shredder'];
const SKIP_IMAGES = ['thumb-K20P_2_540x540.png', 'thumb-K20P_3_540x540.png'];

const get = async (url) => { const r = await fetch(url, UA); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.text(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&');
const strip = (s) => decode(String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
  .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
const key = (s) => decode(s).replace(/[\s()]/g, '').toLowerCase();
const all = (s, re) => [...s.matchAll(re)];

// ── 1) index.html 상품 칸 ──
const indexPath = path.join(ROOT, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
const cards = [];
for (const sec of all(html, /<section class="section products" id="(\w+)">\s*<h2>([^<]*)[\s\S]*?<\/section>/g)) {
  for (const c of all(sec[0], /<li class="card">([\s\S]*?)<\/li>/g)) {
    const name = decode(c[1].match(/<p class="card-name">([^<]*)<\/p>/)[1]);
    cards.push({
      name,
      price: strip(c[1].match(/<p class="card-price">([\s\S]*?)<\/p>/)[1]),
      img: c[1].match(/<img src="([^"]+)"/)[1],
      cat: sec[1],
      catName: sec[2].trim(),
    });
  }
}

// ── 2) assarental.kr 상품 목록에서 같은 이름 찾기 ──
const siteItems = new Map();
for (const ca of ['10', '20', '30', '40', '50', '60', '70']) {
  for (let page = 1; page <= 10; page++) {
    const h = await get(`${SITE}/shop/list.php?ca_id=${ca}&page=${page}`);
    let added = 0;
    for (const m of all(h, /item\.php\?it_id=(\d+)"[^>]*>([\s\S]*?)<\/a>/g)) {
      const name = strip(m[2]);
      if (name && !siteItems.has(key(name))) { siteItems.set(key(name), m[1]); added++; }
    }
    if (!added) break;
  }
}

async function itemPage(id) {
  const f = CACHE && path.join(CACHE, `${id}.html`);
  if (f && fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  await sleep(300);
  return get(`${SITE}/shop/item.php?it_id=${id}`);
}

// ── 3) 상세 페이지에서 뽑기 ──
function parse(h, id) {
  const desc = strip((h.match(/id="sit_desc">([\s\S]*?)<\/p>/) || [])[1]);
  const options = all(h, /<label for="it_option_\d+" class="label-title">([^<]+)<\/label>[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/g)
    .map((m) => ({ label: strip(m[1]), values: all(m[2], /<option value="([^"]+)"/g).map((o) => decode(o[1])) }))
    .filter((o) => o.values.length);
  const start = h.indexOf('class="prd_cont"');
  const ends = ['class="prd_planSelect"', 'class="prd_review"', 'class="prd_service"'].map((e) => h.indexOf(e, start)).filter((i) => i > 0);
  const seg = start > 0 ? h.slice(start, Math.min(...ends)) : '';
  const headline = strip((seg.match(/class="prd_info_inner">[\s\S]*?class="text">[\s\S]*?<p>([\s\S]*?)<\/p>/) || [])[1]);
  const features = all(seg, /class="prd_info_items">[\s\S]*?<span>([\s\S]*?)<\/span>/g).map((m) => strip(m[1]));
  const specs = all(seg, /class="prd_spec_items[^"]*">\s*<p>([\s\S]*?)<\/p>[\s\S]*?<span>([\s\S]*?)<\/span>/g)
    .map((m) => ({ label: strip(m[2]), value: strip(m[1]) }));
  const rentalNote = strip((seg.match(/class="rental_top">[\s\S]*?<span>([\s\S]*?)<\/span>\s*<\/div>/) || [])[1]);
  const rental = all(seg, /class="commPos">([\s\S]*?)<\/div>\s*<ul[^>]*>([\s\S]*?)<\/ul>/g).map((g) => ({
    title: strip(g[1]),
    rows: all(g[2], /<li>\s*<span>([\s\S]*?)<\/span>([\s\S]*?)<\/li>/g).map((r) => ({
      label: strip(r[1]),
      // 원래 사이트 아이콘: prd_plan_icon1 = 흑백, prd_plan_icon2 = 칼라
      value: strip(r[2].replace(/<i class="plan_div prd_plan_icon1"><\/i>/g, '흑백 ').replace(/<i class="plan_div prd_plan_icon2"><\/i>/g, '칼라 ')
        .replace(/<\/sub>\s*<sub>/g, ' / ')).replace(/\n/g, ' '),
    })),
  }));
  const photos = [...new Set(all(h, new RegExp(`/data/item/${id}/thumb-[^"']+?_540x540\\.(?:png|jpe?g)`, 'g')).map((m) => m[0]))];
  // btmPos는 회사 로고(EPSON, Canon …)뿐이라 뺀다
  const details = [...new Set(all(seg.replace(/<div class="btmPos">[\s\S]*?<\/div>/g, ''), /\/data\/editor\/[^"']+?\.(?:png|jpe?g|gif|webp)/g).map((m) => m[0]))]
    .filter((u) => !u.includes(SHARED_IMG));
  return { desc, options, headline, features, specs, rentalNote, rental, remoteImages: [...photos, ...details] };
}

function parseCommon(h) {
  return {
    steps: all(h, /class="serv_items">\s*<p>([^<]*)<\/p>\s*<span>([\s\S]*?)<\/span>/g).map((m) => ({ num: m[1].trim(), text: strip(m[2]).replace(/\n/g, ' ') })),
    rentTitle: strip((h.match(/class="rent_tit">\s*<p>([\s\S]*?)<\/p>/) || [])[1]),
    rentSub: strip((h.match(/class="rent_tit">[\s\S]*?<span>([\s\S]*?)<\/span>/) || [])[1]).replace(/\n/g, ' '),
    notices: all(h, /class="rent_items">[\s\S]*?class="tit">([\s\S]*?)<\/div>\s*<div class="desc">([\s\S]*?)<\/div>/g)
      .map((m) => ({ title: strip(m[1]), text: strip(m[2]) })),
  };
}

const products = {};
let common = null;
const missing = [];
const imageList = [];
for (const c of cards) {
  const id = siteItems.get(key(c.name));
  if (!id) { missing.push(c.name); continue; }
  const h = await itemPage(id);
  if (!common) common = parseCommon(h);
  const p = parse(h, id);
  const local = [];
  for (const u of p.remoteImages) {
    const file = path.join('images', 'detail', id, path.basename(u));
    if (SKIP_IMAGES.includes(path.basename(u)) || (SKIP_DETAIL_CATS.includes(c.cat) && !u.includes('/thumb-'))) continue;
    imageList.push({ id, url: SITE + u, file });
    if (DOWNLOAD && !fs.existsSync(path.join(ROOT, file))) {
      fs.mkdirSync(path.join(ROOT, 'images', 'detail', id), { recursive: true });
      const r = await fetch(SITE + encodeURI(u), UA);
      if (r.ok) fs.writeFileSync(path.join(ROOT, file), Buffer.from(await r.arrayBuffer()));
    }
    const abs = path.join(ROOT, file);
    if (!fs.existsSync(abs)) continue;
    const head = fs.readFileSync(abs).subarray(0, 24);
    // 아주 작은 그림(가로 300px 미만 PNG: 흰 글씨 로고 등)은 상세 설명에 쓸모가 없어 뺀다
    if (head.toString('ascii', 1, 4) === 'PNG' && head.readUInt32BE(16) < 300) continue;
    local.push(file.split(path.sep).join('/'));
  }
  delete p.remoteImages;
  products[id] = { ...c, ...p, images: local };
}

// 규칙 점검: 넣지 않는 말이 들어 있으면 멈춘다
const json = JSON.stringify({ common, products }, null, 1);
const bad = json.match(FORBIDDEN);
if (bad) { console.error(`멈춤: 넣지 않는 말 "${bad[0]}"이(가) 들어 있어요.`); process.exit(1); }
if (missing.length) console.warn('원래 사이트에서 못 찾은 상품:', missing);

fs.mkdirSync(path.join(ROOT, 'data'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'data', 'products.json'), json + '\n');

// ── 4) index.html 상품 칸을 상세페이지로 연결 (여러 번 돌려도 한 번만 감싼다) ──
const idByName = Object.fromEntries(Object.entries(products).map(([id, p]) => [p.name, id]));
html = html.replace(/<li class="card">(?!<a class="card-link")([\s\S]*?)<\/li>/g, (all0, inner) => {
  const name = decode(inner.match(/<p class="card-name">([^<]*)<\/p>/)[1]);
  const id = idByName[name];
  return id ? `<li class="card"><a class="card-link" href="product.html?id=${id}">${inner}</a></li>` : all0;
});
fs.writeFileSync(indexPath, html);

console.log(`상품 ${Object.keys(products).length}개 저장 → data/products.json`);
const used = Object.values(products).reduce((n, p) => n + p.images.length, 0);
console.log(`상세 사진 ${imageList.length}장 중 ${used}장 들어감` + (used < imageList.length && !DOWNLOAD ? ' (안 받은 사진은 --download-images로 받기)' : ''));
if (process.argv.includes('--list-images')) imageList.forEach((i) => console.log(i.id, i.url));
