/* 아싸챗봇: 이 페이지에 적힌 글만 찾아서 답한다 (AI 아님, 돈 안 듦).
   상품·가격·주소를 index.html에서 고치면 도우미 답도 저절로 바뀐다. */
(function () {
  'use strict';

  function norm(s) { return String(s).toLowerCase().replace(/[\s\-·,.()/]/g, ''); }

  /* 묻는 말을 낱말로 자르고, 낱말마다 홈페이지 글에 있는 가장 긴 앞부분을 찾는다.
     ("세단기는" → "세단기", "얼마예요" → "얼마") */
  /* 질문 끝말("어떻게 돼요", "알려줘")처럼 내용이 아닌 낱말 */
  var FILLER = /(요|까|줘|나|니|죠|야|때|게|지|냐|해|임|듯)$|^(추천|알려|궁금|혹시|제일|가장|얼마나|정도|무슨|어떤|어디|어디서|뭐|좀|그리고|있는|하는|되는|싶은|싶어|정보|내용|홈페이지|문의)$/;
  function terms(q, chunks) {
    var words = String(q).toLowerCase().replace(/[?!.,~'"“”‘’]/g, ' ').split(/\s+/);
    var out = [], missing = [];
    words.forEach(function (raw) {
      var w = norm(raw);
      for (var len = w.length; len >= 2; len--) {
        var t = w.slice(0, len);
        var hits = chunks.filter(function (c) { return c.key.indexOf(t) > -1; }).length;
        if (hits) { if (out.indexOf(t) < 0) out.push(t); return; }
      }
      if (w.length >= 2 && !FILLER.test(w)) missing.push(raw);
    });
    return { found: out, missing: missing };
  }

  /* 답 찾기. 돌려주는 값: {found: [글 조각...], total: 찾은 수, vague: 너무 흔한 말만 있었는지} */
  function search(q, chunks) {
    var tm = terms(q, chunks), ts = tm.found;
    /* "아이폰 수리", "서울 맛집"처럼 홈페이지에 없는 말이 섞이면 엉뚱한 답 대신 없다고 한다 */
    if (tm.missing.length) return { found: [], total: 0, vague: false, missing: tm.missing };
    /* 거의 모든 조각에 들어 있는 말(렌탈, 임대, 월 …)은 아무것도 가려 주지 못하므로 뺀다 */
    var common = ts.filter(function (t) {
      return chunks.filter(function (c) { return c.key.indexOf(t) > -1; }).length > chunks.length * 0.4;
    });
    var useful = ts.filter(function (t) { return common.indexOf(t) < 0; });
    var hits = useful.map(function (t) { return chunks.filter(function (c) { return c.key.indexOf(t) > -1; }).length; });
    var scored = chunks.map(function (c) {
      var s = 0;
      /* 드물게 나오는 말일수록(양평지사, GX7192) 점수를 크게 준다 */
      useful.forEach(function (t, i) { if (c.key.indexOf(t) > -1) s += t.length / hits[i]; });
      return { c: c, s: s };
    }).filter(function (x) { return x.s > 0; });
    if (!scored.length) return { found: [], total: 0, vague: common.length > 0, missing: [] };
    var best = Math.max.apply(null, scored.map(function (x) { return x.s; }));
    /* 가장 잘 맞는 것과 비슷하게 맞는 것만 남긴다 */
    var top = scored.filter(function (x) { return x.s >= best * 0.75; })
      .sort(function (a, b) { return b.s - a.s; })
      .map(function (x) { return x.c; });
    return { found: top.slice(0, 5), total: top.length, vague: false, missing: [] };
  }

  /* ───── 이 아래는 화면(브라우저)에서만 ───── */
  if (typeof document === 'undefined') { module.exports = { search: search, norm: norm }; return; }

  function txt(el) { return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; }
  function chunk(text, extra, el) { return { text: text, key: norm(text + ' ' + (extra || '')), el: el }; }

  /* 홈페이지에서 글 조각을 모은다. extra는 손님이 쓸 법한 다른 말(찾기용, 화면에는 안 나옴) */
  var CAT_WORDS = {
    inkjet: '잉크젯 복합기 프린터 복사기 무한잉크',
    laser: '레이저 복합기 프린터 복사기',
    shredder: '세단기 파쇄기 문서파쇄기',
    computer: '컴퓨터 노트북 PC 피시 데스크탑',
    tv: 'TV 티비 텔레비전 모니터',
    plotter: '플로터 대형출력 도면',
    medical: '의료기기 재활'
  };
  function collect() {
    var list = [];
    document.querySelectorAll('section.products').forEach(function (sec) {
      var cat = txt(sec.querySelector('h2')).replace(/\s*\d+종$/, '');
      sec.querySelectorAll('.card').forEach(function (card) {
        var name = txt(card.querySelector('.card-name')), price = txt(card.querySelector('.card-price'));
        list.push(chunk(cat + ' · ' + name + ' — ' + price, (CAT_WORDS[sec.id] || '') + ' 가격 요금 비용 얼마 렌탈료 임대료 월세 약정 상품 종류 기종 모델', card));
      });
    });
    var as = document.querySelector('.as');
    if (as) list.push(chunk(txt(as.querySelector('h2')) + ': ' + Array.prototype.map.call(as.querySelectorAll('li'), txt).join(' / '),
      'AS 에이에스 수리 고장 방문 출장 접수', as));
    document.querySelectorAll('.banner-slide:not([aria-hidden]) img').forEach(function (img) {
      list.push(chunk(img.alt, '', img.closest('section')));
    });
    document.querySelectorAll('.service-grid img').forEach(function (img) {
      list.push(chunk(img.alt, '서비스 혜택 장점', img));
    });
    document.querySelectorAll('.branch').forEach(function (b) {
      var link = b.querySelector('.branch-map');
      var c = chunk(txt(b.querySelector('.badge')) + ' · ' + txt(b.querySelector('.branch-name')) + ': ' + txt(b.querySelector('.branch-addr')),
        '주소 위치 어디 오시는길 찾아가는길 지점 지사 방문', b);
      if (link) c.href = link.href;
      list.push(c);
    });
    var common = document.querySelector('.branch-common');
    if (common) {
      var note = txt(document.querySelector('.branch-note'));
      common.querySelectorAll('div').forEach(function (d) {
        var dt = txt(d.querySelector('dt'));
        list.push(chunk(dt + ': ' + d.querySelector('dd').innerText.replace(/\n/g, ', ') + (note ? ' (' + note + ')' : ''),
          /전화/.test(dt) ? '전화 번호 전화번호 연락처 상담 문의' : '시간 몇시 언제 쉬는날 휴무 주말 토요일 일요일 공휴일 문여는 문닫는 퇴근 점심', common));
      });
    }
    document.querySelectorAll('.review').forEach(function (r) {
      list.push(chunk('설치 후기 · ' + txt(r.querySelector('.review-tag')) + ': ' + txt(r.querySelector('.review-title')), '후기 사례 설치', r));
    });
    document.querySelectorAll('.blog-card').forEach(function (b) {
      var c = chunk('블로그 · ' + txt(b.querySelector('.blog-title')) + ' (' + txt(b.querySelector('.blog-date')) + ')', '블로그 소식 글', b);
      c.href = b.querySelector('a').href;
      list.push(c);
    });
    ['faq', 'event'].forEach(function (id) {
      var s = document.getElementById(id);
      if (s) list.push(chunk(txt(s.querySelector('h2')) + ': ' + txt(s.querySelector('p')), id === 'event' ? '이벤트 행사 할인 특가' : '자주묻는질문 질문', s));
    });
    var foot = document.querySelector('.foot');
    if (foot) list.push(chunk('회사 정보: ' + Array.prototype.map.call(foot.querySelectorAll('p:not(.copy)'), txt).join(' / '),
      '회사 회사명 대표 사장 사업자 등록번호 통신판매 본사', foot));
    return list;
  }

  var chunks = null;
  var EX = ['양평지사 주소', '세단기 가격', '영업시간', 'A/S'];

  var css = document.createElement('style');
  css.textContent =
    '.cb-open{position:fixed;right:12px;bottom:76px;z-index:40;display:flex;align-items:center;padding:0;border:0;background:none;font:inherit;cursor:pointer}' +
    '.cb-open[hidden]{display:none}' +
    '.cb-label{margin-right:-10px;padding:7px 18px 7px 12px;border-radius:999px 0 0 999px;background:var(--green,#80bb0f);color:#fff;font-size:15px;font-weight:900;box-shadow:0 4px 12px rgba(0,0,0,.18)}' +
    '.cb-robot{position:relative;display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:var(--navy,#0242a3);border:3px solid #fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}' +
    '.cb-robot svg{width:46px;height:46px}' +
    '.cb-open:hover .cb-robot,.cb-open:focus-visible .cb-robot{transform:scale(1.06)}' +
    '.cb-antenna{transform-origin:32px 17px;animation:cb-wave 2.4s ease-in-out infinite}' +
    '@keyframes cb-wave{0%,100%{transform:rotate(0)}25%{transform:rotate(-12deg)}75%{transform:rotate(12deg)}}' +
    '@media (prefers-reduced-motion:reduce){.cb-antenna{animation:none}}' +
    '.cb-head-robot{display:grid;place-items:center;width:38px;height:38px;flex:none;border-radius:50%;background:#fff}.cb-head-robot svg{width:30px;height:30px}' +
    '.cb-head-l{display:flex;align-items:center;gap:10px}' +
    '.cb-panel{position:fixed;left:0;right:0;bottom:0;z-index:50;display:flex;flex-direction:column;height:min(80vh,560px);background:#fff;border-radius:16px 16px 0 0;box-shadow:0 -4px 24px rgba(0,0,0,.25)}' +
    '.cb-panel[hidden]{display:none}' +
    '.cb-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:var(--navy,#0242a3);color:#fff;border-radius:16px 16px 0 0}' +
    '.cb-head strong{font-size:16px}.cb-head small{display:block;font-size:12px;opacity:.85;font-weight:400}' +
    '.cb-x{border:0;background:none;color:#fff;font-size:26px;line-height:1;cursor:pointer;padding:4px 8px}' +
    '.cb-log{flex:1;overflow-y:auto;padding:14px;background:var(--bg,#f5f7fa);display:flex;flex-direction:column;gap:8px}' +
    '.cb-msg{max-width:88%;padding:10px 12px;border-radius:12px;font-size:14px;line-height:1.5;word-break:keep-all;overflow-wrap:anywhere}' +
    '.cb-bot{align-self:flex-start;background:#fff;border:1px solid var(--line,#e6e8ec)}' +
    '.cb-me{align-self:flex-end;background:var(--navy,#0242a3);color:#fff}' +
    '.cb-msg ul{margin:6px 0 0;padding-left:18px}.cb-msg li{margin:4px 0}' +
    '.cb-msg a,.cb-go{color:var(--navy,#0242a3);font-weight:700}' +
    '.cb-go{border:0;background:none;padding:0;font:inherit;font-size:13px;text-decoration:underline;cursor:pointer}' +
    '.cb-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}' +
    '.cb-chips button{border:1px solid var(--navy,#0242a3);background:#fff;color:var(--navy,#0242a3);border-radius:999px;padding:5px 10px;font:inherit;font-size:13px;cursor:pointer}' +
    '.cb-form{display:flex;gap:8px;padding:10px;border-top:1px solid var(--line,#e6e8ec)}' +
    '.cb-form input{flex:1;min-width:0;height:44px;padding:0 12px;border:1px solid var(--line,#e6e8ec);border-radius:10px;font:inherit;font-size:16px}' +
    '.cb-form button{height:44px;padding:0 16px;border:0;border-radius:10px;background:var(--navy,#0242a3);color:#fff;font:inherit;font-weight:800;cursor:pointer}' +
    '@media (min-width:900px){.cb-open{bottom:24px;right:24px}.cb-robot{width:72px;height:72px}.cb-robot svg{width:52px;height:52px}.cb-panel{left:auto;right:24px;bottom:24px;width:380px;border-radius:16px}}';
  document.head.appendChild(css);

  /* 아싸챗봇 로봇 얼굴 (회사 색: 남색·연두·노랑). light=true는 남색 바탕 위에 쓰는 흰 로봇 */
  function robot(light) {
    var face = light ? '#fff' : 'var(--navy,#0242a3)';
    return '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<g class="cb-antenna"><line x1="32" y1="7" x2="32" y2="17" stroke="' + face + '" stroke-width="3" stroke-linecap="round"/><circle cx="32" cy="6" r="4.5" fill="#ffd400"/></g>' +
      '<rect x="6" y="28" width="7" height="14" rx="3.5" fill="' + face + '"/><rect x="51" y="28" width="7" height="14" rx="3.5" fill="' + face + '"/>' +
      '<rect x="11" y="17" width="42" height="36" rx="13" fill="' + face + '"/>' +
      '<rect x="17" y="24" width="30" height="17" rx="8.5" fill="#011131"/>' +
      '<circle cx="25.5" cy="32.5" r="4" fill="#80bb0f"/><circle cx="38.5" cy="32.5" r="4" fill="#80bb0f"/>' +
      '<circle cx="27" cy="31" r="1.3" fill="#fff"/><circle cx="40" cy="31" r="1.3" fill="#fff"/>' +
      '<path d="M26 46q6 4 12 0" stroke="' + (light ? 'var(--navy,#0242a3)' : '#fff') + '" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }

  var openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'cb-open';
  openBtn.setAttribute('aria-controls', 'cb-panel');
  openBtn.setAttribute('aria-expanded', 'false');
  openBtn.setAttribute('aria-label', '아싸챗봇 열기');
  openBtn.innerHTML = '<span class="cb-label" aria-hidden="true">아싸챗봇</span><span class="cb-robot">' + robot(true) + '</span>';

  var panel = document.createElement('div');
  panel.id = 'cb-panel';
  panel.className = 'cb-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', '아싸챗봇');
  panel.innerHTML =
    '<div class="cb-head"><div class="cb-head-l"><span class="cb-head-robot">' + robot(false) + '</span><div><strong>아싸챗봇</strong><small>이 홈페이지에 적힌 내용만 찾아 드려요</small></div></div>' +
    '<button type="button" class="cb-x" aria-label="닫기">×</button></div>' +
    '<div class="cb-log" aria-live="polite"></div>' +
    '<form class="cb-form"><label class="sr-only" for="cb-q">질문</label>' +
    '<input id="cb-q" type="text" placeholder="예: 양평지사 주소" autocomplete="off" enterkeyhint="send">' +
    '<button type="submit">보내기</button></form>';

  document.body.appendChild(openBtn);
  document.body.appendChild(panel);
  var log = panel.querySelector('.cb-log'), input = panel.querySelector('input');

  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
  function say(html, who) {
    var m = document.createElement('div');
    m.className = 'cb-msg ' + (who === 'me' ? 'cb-me' : 'cb-bot');
    m.innerHTML = html;
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    return m;
  }
  function chips() {
    return '<div class="cb-chips">' + EX.map(function (e) { return '<button type="button" data-q="' + esc(e) + '">' + esc(e) + '</button>'; }).join('') + '</div>';
  }
  var CALL = '정확한 내용은 대표 전화 <a href="tel:1800-0795">1800-0795</a>로 문의해 주세요.';

  function reply(q) {
    if (!chunks) chunks = collect();
    var r = search(q, chunks);
    if (!r.found.length) {
      if (r.missing.length) { say('죄송해요, ‘' + esc(r.missing.join(' ')) + '’에 대한 내용은 <strong>홈페이지에 없는 내용</strong>이에요. ' + CALL); return; }
      say(r.vague
        ? '조금 더 자세히 물어봐 주세요. 예를 들어 상품 이름이나 지사 이름을 함께 써 주시면 찾아 드릴게요.' + chips()
        : '죄송해요, <strong>홈페이지에 없는 내용</strong>이에요. ' + CALL);
      return;
    }
    var html = (r.total > r.found.length ? '홈페이지에서 ' + r.total + '개를 찾았어요. 그중 ' + r.found.length + '개를 보여 드려요.' : '홈페이지에서 찾은 내용이에요.') + '<ul>';
    r.found.forEach(function (c) {
      var i = chunks.indexOf(c);
      html += '<li>' + esc(c.text) + ' ' +
        (c.href ? '<a href="' + esc(c.href) + '" target="_blank" rel="noopener">열어 보기</a>' : '<button type="button" class="cb-go" data-i="' + i + '">자리로 가기</button>') + '</li>';
    });
    say(html + '</ul>');
  }

  function goTo(el) {
    var d = el.closest('details'); if (d) d.open = true;
    document.querySelectorAll('.found').forEach(function (c) { c.classList.remove('found'); });
    if (el.classList.contains('card')) el.classList.add('found');
    if (window.matchMedia('(max-width: 899px)').matches) close();
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  var greeted = false;
  function open() {
    panel.hidden = false;
    openBtn.hidden = true;
    openBtn.setAttribute('aria-expanded', 'true');
    if (!greeted) { greeted = true; say('안녕하세요! 저는 아싸챗봇이에요. 아싸렌탈 홈페이지에 적힌 내용 중에서 찾아 드려요. 궁금한 것을 짧게 써 주세요.' + chips()); }
    input.focus();
  }
  function close() {
    panel.hidden = true;
    openBtn.hidden = false;
    openBtn.setAttribute('aria-expanded', 'false');
    openBtn.focus();
  }

  openBtn.addEventListener('click', open);
  panel.querySelector('.cb-x').addEventListener('click', close);
  panel.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  panel.querySelector('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = input.value.trim();
    if (!q) return;
    say(esc(q), 'me');
    input.value = '';
    reply(q);
  });
  log.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.q) { say(esc(b.dataset.q), 'me'); reply(b.dataset.q); }
    else if (b.dataset.i) goTo(chunks[+b.dataset.i].el);
  });
})();
