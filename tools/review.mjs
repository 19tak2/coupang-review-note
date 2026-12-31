// 리뷰 작업 명령 도구. 사용법: node tools/review.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readData, writeData, newRecord, publishProblem, DATA_FILE, PHOTO_DIR } from './store.mjs';

const USAGE = `node tools/review.mjs <명령>
  status                        상태별 건수
  import <파일.json> [...]      collect.js로 읽은 상품을 추가 (이미 있는 상품은 그대로 둠)
  memos [id]                    초안이 아직 없는 상품의 별점, 메모, 답변, 사진 경로 (id를 주면 그 상품)
  draft <파일.json> [--replace] 초안 저장: [{"id","headline","comment"}]. 이미 있는 글은 --replace일 때만 바꿈
  next                          승인됐고 완료 표시가 없는 리뷰 목록
  next <id>                     그 리뷰의 등록 자료
  done <id> [...]               쿠팡에 등록된 것을 확인한 리뷰를 완료로 표시
  check <파일.json>             written.js 결과와 기록을 대조`;

const hash = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex').slice(0, 16);
const fail = (m) => { throw new Error(m); };
const readJson = (f) => JSON.parse(fs.readFileSync(f ?? fail('파일 경로가 필요합니다.'), 'utf8').replace(/^\uFEFF/, ''));
const entries = (d) => d.review_items.map((item) => ({ item, rec: d[`review_item_${item.id}`] }));
const recOf = (d, id) => d[`review_item_${id}`] ?? fail(`없는 상품입니다: ${id}`);
const print = (v) => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));

function status(d) {
  const all = entries(d);
  const n = (f) => all.filter(({ rec }) => f(rec)).length;
  print({
    data: DATA_FILE,
    total: all.length,
    done: n((r) => r.done),
    approved: n((r) => !r.done && r.approved),
    waitingApproval: n((r) => !r.done && !r.approved && r.comment.trim()),
    readyToDraft: n((r) => !r.done && !r.comment.trim() && r.rating && r.memo.trim()),
    needsUserInput: n((r) => !r.done && !r.comment.trim() && !(r.rating && r.memo.trim())),
  });
}

// 브라우저 결과를 옮겨 적다 틀린 값이 섞이는 것을 막는다. collect.js의 sum과 같은 방식이어야 한다.
const itemSum = (i) => hash(JSON.stringify([i.id, i.productId, i.vendorItemId, i.date, i.name, i.seller, i.image, i.survey]));

function importItems(d, files) {
  const items = (files.length ? files : [undefined]).flatMap(readJson);
  let added = 0;
  for (const i of items) {
    if (itemSum(i) !== i.sum) fail(`값이 원본과 다릅니다. 다시 옮겨 주세요: ${i.id} ${i.name}`);
    if (![i.id, i.productId, i.vendorItemId].every((v) => /^\d+$/.test(v)) || !/^\d{4}-\d{2}-\d{2}$/.test(i.date)) fail(`번호나 날짜 형식이 다릅니다: ${i.id}`);
    if (d[`review_item_${i.id}`]) continue;
    for (const [q, question, answers] of i.survey) {
      const known = (d.survey_questions[q] ??= { question, answers: [] });
      for (const [id, text] of answers) if (!known.answers.some((a) => a.id === id)) known.answers.push({ id, text });
    }
    d.review_items.push({
      id: i.id, productId: i.productId, name: i.name, date: i.date, delivery: '배송 완료',
      vendorItemId: i.vendorItemId, seller: i.seller, image: i.image, questions: i.survey.map((s) => s[0]),
    });
    d[`review_item_${i.id}`] = newRecord();
    added++;
  }
  writeData(d);
  print(`추가 ${added}건, 이미 있던 상품 ${items.length - added}건, 전체 ${d.review_items.length}건`);
}

const answersOf = (d, rec) => Object.entries(rec.survey).map(([q, a]) => {
  const s = d.survey_questions[q];
  return { target: `answer:${q}:${a}`, question: s.question, answer: s.answers.find((x) => x.id === a).text };
});
const photosOf = (item, rec) => rec.photos.map((p) => path.join(PHOTO_DIR, item.id, p));

function memos(d, only) {
  if (only) recOf(d, only);
  print(entries(d).filter(({ item, rec }) => (only ? item.id === only : !rec.done && !rec.comment.trim() && rec.rating && rec.memo.trim())).map(({ item, rec }) => ({
    id: item.id, name: item.name, date: item.date, rating: rec.rating, memo: rec.memo,
    answers: answersOf(d, rec).map((a) => `${a.question} ${a.answer}`), photos: photosOf(item, rec),
    draft: rec.comment ? { headline: rec.headline, comment: rec.comment } : null,
  })));
}

function draft(d, file, replace) {
  const list = readJson(file);
  if (!Array.isArray(list) || !list.length) fail('초안 배열이 아닙니다.');
  for (const { id, headline, comment } of list) {
    const rec = recOf(d, id);
    if (rec.done) fail(`이미 등록한 리뷰입니다: ${id}`);
    if (!rec.rating || !rec.memo.trim()) fail(`사용자가 남긴 별점과 메모가 없습니다: ${id}`);
    if (rec.comment.trim() && !replace) fail(`이미 글이 있습니다. 사용자가 고쳐 달라고 한 경우에만 --replace로 바꾸세요: ${id}`);
    if (typeof headline !== 'string' || typeof comment !== 'string') fail(`headline과 comment가 필요합니다: ${id}`);
    const problem = publishProblem({ rating: rec.rating, headline, comment });
    if (problem) fail(`${problem} (${id})`);
    Object.assign(rec, { headline, comment: comment.replace(/\r\n/g, '\n').trim(), approved: false });
  }
  writeData(d);
  print(`초안 ${list.length}건을 저장했습니다. 사용자가 읽고 승인해야 등록할 수 있습니다.`);
}

function next(d, only) {
  const list = entries(d).filter(({ item, rec }) => rec.approved && !rec.done && (!only || item.id === only));
  if (!only) return print(list.map(({ item }) => ({ id: item.id, name: item.name, date: item.date })));
  if (!list.length) fail(`승인되지 않았거나 이미 등록한 리뷰입니다: ${only}`);
  print(list.map(({ item, rec }) => {
    const problem = publishProblem(rec);
    if (problem) fail(`${problem} 사용자가 고쳐서 다시 승인해야 합니다: ${item.id}`);
    const photos = photosOf(item, rec);
    for (const p of photos) if (!fs.existsSync(p)) fail(`사진 파일이 없습니다: ${p}`);
    const q = new URLSearchParams({ completedOrderVendorItemId: item.id, productId: item.productId, deliveryDate: item.date, vendorItemId: item.vendorItemId });
    return {
      id: item.id, name: item.name,
      url: `https://my.coupang.com/productreview/register?${q}`,
      productPage: `https://www.coupang.com/vp/products/${item.productId}?vendorItemId=${item.vendorItemId}`,
      clicks: [`star:${rec.rating}`, ...(rec.sellerRating ? [`seller:${rec.sellerRating}`] : []), ...answersOf(d, rec).map((a) => a.target)],
      answers: answersOf(d, rec).map((a) => `${a.question} ${a.answer}`),
      comment: rec.comment, headline: rec.headline, photos,
      verify: `await RK.verify(${JSON.stringify({
        id: item.id, star: rec.rating, seller: rec.sellerRating, survey: Object.entries(rec.survey).map((e) => e.join(':')).sort().join(' '),
        comment: hash(rec.comment), headline: hash(rec.headline), photos: photos.length,
      })})`,
    };
  })[0]);
}

function done(d, ids) {
  if (!ids.length) fail('id가 필요합니다.');
  for (const id of ids) {
    const rec = recOf(d, id);
    if (!rec.approved) fail(`승인되지 않은 리뷰입니다: ${id}`);
    rec.done = true;
  }
  writeData(d);
  print(`등록 완료 ${entries(d).filter(({ rec }) => rec.done).length} / ${d.review_items.length}`);
}

function check(d, file) {
  const live = readJson(file);
  // 같은 본문이 여러 번 쓰였을 수 있어, 한 번 짝지은 것은 뺀다
  const take = (rec) => {
    const i = live.findIndex((x) => x.comment === hash(rec.comment));
    return i < 0 ? null : live.splice(i, 1)[0];
  };
  const all = entries(d), doneRows = all.filter(({ rec }) => rec.done);
  const problems = doneRows.map(({ item, rec }) => {
    const hit = take(rec);
    const result = !hit ? '목록에서 같은 본문을 찾지 못함 (다시 올리지 말고 쿠팡에서 확인)' : hit.photos !== rec.photos.length ? `사진 ${hit.photos}장 (기록은 ${rec.photos.length}장)` : null;
    return result && { id: item.id, name: item.name, result };
  }).filter(Boolean);
  print({
    done: doneRows.length, ok: doneRows.length - problems.length, problems,
    // 등록 직후 작업이 끊겨 완료 표시가 빠진 것
    postedButNotMarked: all.filter(({ rec }) => !rec.done && rec.comment.trim() && take(rec)).map(({ item }) => ({ id: item.id, name: item.name })),
  });
}

const [cmd, ...rest] = process.argv.slice(2);
const replace = rest.includes('--replace'), args = rest.filter((a) => a !== '--replace');
const commands = { status, import: (d) => importItems(d, args), memos: (d) => memos(d, args[0]), draft: (d) => draft(d, args[0], replace), next: (d) => next(d, args[0]), done: (d) => done(d, args), check: (d) => check(d, args[0]) };
try {
  if (!Object.hasOwn(commands, cmd ?? '')) { print(USAGE); process.exitCode = cmd ? 1 : 0; } else commands[cmd](readData());
} catch (e) {
  console.error(`실패: ${e.message}`);
  process.exitCode = 1;
}
