// 홈페이지 도우미(chatbot.js)의 찾기 규칙 점검: node scripts/chatbot-test.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { search, norm } = createRequire(import.meta.url)('../chatbot.js');

const c = (text, extra = '') => ({ text, key: norm(text + ' ' + extra) });
const chunks = [
  c('문서세단기 · 대진코스탈 KS-1310CL (120리터 대형) — 월 70,000원', '세단기 파쇄기 가격 요금 얼마 렌탈료 임대료'),
  c('잉크젯복합기 · 캐논 A4칼라잉크젯복합기 GX7192 3년약정 — 월 30,000원', '잉크젯 복합기 가격 요금 얼마 렌탈료 임대료'),
  c('레이저복합기 · 삼성 A3칼라복합기 SL-X5230NR 임대 3년약정 — 월 50,000원', '레이저 복합기 가격 요금 얼마 렌탈료 임대료'),
  c('직영 지사 · 양평지사: 경기도 양평군 용문면 광탄문화마을2길 10', '주소 위치 어디 오시는길 지점 지사'),
  c('직영 지사 · 남양주다산지사: 경기 남양주시 다산지금로 202', '주소 위치 어디 오시는길 지점 지사'),
  c('영업시간: 월요일~금요일, 오전 9시~오후 5시, 쉬는 날: 법정공휴일', '시간 몇시 언제 쉬는날 휴무 주말 토요일'),
  c('A/S가 빠릅니다: 당일 방문 24시간 이내 처리 / A/S 지역 서울 전 지역', 'AS 수리 고장 방문'),
];
const first = (q) => search(q, chunks).found[0]?.text ?? '';

assert.match(first('양평지사 주소 알려줘'), /양평지사/);
assert.match(first('세단기는 얼마예요?'), /세단기/);
assert.match(first('파쇄기 있어요'), /세단기/);
assert.match(first('토요일에도 해요?'), /영업시간/);
assert.match(first('gx7192'), /GX7192/);
assert.match(first('X5230'), /X5230/);
assert.match(first('복합기 고장났어요'), /A\/S/);
assert.match(first('영업시간이 어떻게 돼요'), /영업시간/);
// 홈페이지에 없는 질문은 아무것도 찾지 않아야 한다 (홈페이지에 있는 낱말이 섞여도)
for (const q of ['오늘 날씨 어때?', '비트코인 시세', '점심 메뉴 추천해줘', '서울 맛집', '아이폰 수리해 주나요']) {
  const r = search(q, chunks);
  assert.equal(r.found.length, 0, q);
}
assert.deepEqual(search('서울 맛집', chunks).missing, ['맛집']);
console.log('도우미 점검 통과');
