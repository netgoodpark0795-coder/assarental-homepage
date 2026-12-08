// 네이버 블로그 최근 글 6개를 가져와 index.html의 "블로그 소식" 칸을 새로 채운다.
// 실행: node scripts/fetch-blog.mjs   (Node.js 18 이상, 따로 깔 것 없음)
//
// - 글 목록은 네이버 블로그 RSS에서 가져온다.
// - 대표 사진은 images/blog/ 에 내려받는다 (네이버 사진은 다른 사이트에서 바로 띄우면 막힐 수 있어서).
// - index.html 의 <!-- BLOG:START --> 와 <!-- BLOG:END --> 사이만 바꾼다.

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BLOG_ID = 'djpark_kr';
const COUNT = 6;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HTML = path.join(ROOT, 'index.html');
const IMG_DIR = path.join(ROOT, 'images', 'blog');
const UA = 'Mozilla/5.0 (compatible; homepage-blog-fetch)';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))\\s*</${name}>`));
  return m ? unesc((m[1] ?? m[2] ?? '').trim()) : '';
};

// 날짜를 "2026.12.04" 처럼 (한국 시간 기준)
function koDate(pubDate) {
  const d = new Date(pubDate);
  const k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${k.getUTCFullYear()}.${p(k.getUTCMonth() + 1)}.${p(k.getUTCDate())}`;
}

async function getText(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.text();
}

async function saveImage(url, file) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Referer: 'https://blog.naver.com/' } });
  if (!r.ok) return false;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 500) return false;
  await fs.writeFile(file, buf);
  return true;
}

async function main() {
  const xml = await getText(`https://rss.blog.naver.com/${BLOG_ID}.xml`);
  const items = xml.split('<item>').slice(1, COUNT + 1);
  if (items.length === 0) throw new Error('RSS에 글이 없습니다.');

  await fs.mkdir(IMG_DIR, { recursive: true });
  const posts = [];
  for (const it of items) {
    const link = tag(it, 'guid') || tag(it, 'link').split('?')[0];
    const logNo = (link.match(/(\d+)\s*$/) || [])[1] || String(posts.length);
    const desc = tag(it, 'description');
    const thumb = (desc.match(/<img[^>]+src="([^"]+)"/) || [])[1];
    let img = 'images/logo/logo.svg';
    if (thumb) {
      const big = thumb.replace(/\?type=\w+$/, '') + '?type=w773';
      const file = path.join(IMG_DIR, `${logNo}.jpg`);
      if ((await saveImage(big, file)) || (await saveImage(thumb, file))) img = `images/blog/${logNo}.jpg`;
    }
    posts.push({ title: tag(it, 'title'), link, date: koDate(tag(it, 'pubDate')), img, logNo });
  }

  // 지난번 사진 중 이번에 안 쓰는 것은 지운다 (폴더가 계속 커지지 않게)
  const keep = new Set(posts.map((p) => `${p.logNo}.jpg`));
  for (const f of await fs.readdir(IMG_DIR)) if (!keep.has(f)) await fs.rm(path.join(IMG_DIR, f));

  const cards = posts.map((p) => `      <li class="blog-card"><a href="${esc(p.link)}" target="_blank" rel="noopener">
        <img src="${p.img}" alt="${esc(p.title)}" loading="lazy" width="365" height="365">
        <p class="blog-title">${esc(p.title)}</p>
        <p class="blog-date">${p.date}</p>
      </a></li>`).join('\n');
  const block = `<!-- BLOG:START (scripts/fetch-blog.mjs가 자동으로 채우는 곳: 손으로 고치지 마세요) -->\n    <ul class="blog-list">\n${cards}\n    </ul>\n    <!-- BLOG:END -->`;

  const html = await fs.readFile(HTML, 'utf8');
  const re = /<!-- BLOG:START[\s\S]*?<!-- BLOG:END -->/;
  if (!re.test(html)) throw new Error('index.html에 BLOG:START / BLOG:END 표시가 없습니다.');
  const next = html.replace(re, block);
  if (next !== html) await fs.writeFile(HTML, next);
  console.log(`블로그 글 ${posts.length}개 ${next !== html ? '새로 넣음' : '바뀐 것 없음'}`);
  for (const p of posts) console.log(`- ${p.date} ${p.title}`);
}

main().catch((e) => { console.error('블로그 글을 가져오지 못했습니다:', e.message); process.exit(1); });
