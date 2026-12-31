// 쿠팡 리뷰 노트 - 이 PC(127.0.0.1)에서만 접속되는 저장용 서버
// 실행: node server.mjs [--open]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { APP_DIR, DATA_DIR, PHOTO_DIR, HEADLINE_MAX, publishProblem, readData, removeFile, writeData } from './tools/store.mjs';

const PORT = Number(process.env.PORT) || 5178;
const URL_BASE = `http://127.0.0.1:${PORT}`;

const MAX_PHOTOS = 10; // 쿠팡 제한
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 등록에 쓰는 업로드 도구의 장당 한도
const MAX_JSON_BYTES = 100 * 1024;
const PHOTO_NAME = /^[0-9]+-[0-9a-f]{8}\.(jpg|gif)$/;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function findItem(data, id) {
  const item = data.review_items.find((i) => i.id === id);
  if (!item) throw new HttpError(404, '상품을 찾을 수 없습니다.');
  return { item, key: `review_item_${id}`, rec: data[`review_item_${id}`] };
}

function assertEditable(rec) {
  if (rec.done) throw new HttpError(409, '이미 쿠팡에 등록한 리뷰라 여기서는 고칠 수 없습니다.');
}

const text = (max, label) => (v) => {
  if (typeof v !== 'string') throw new HttpError(400, `${label} 형식이 올바르지 않습니다.`);
  if (v.length > max) throw new HttpError(400, `${label}은(는) ${max}자까지 쓸 수 있습니다.`);
  return v;
};

const VALIDATE = {
  rating: (v) => {
    if (v !== null && !(Number.isInteger(v) && v >= 1 && v <= 5)) throw new HttpError(400, '별점은 1~5점이어야 합니다.');
    return v;
  },
  sellerRating: (v) => {
    if (![null, 'up', 'down'].includes(v)) throw new HttpError(400, '서비스 만족도 값이 올바르지 않습니다.');
    return v;
  },
  survey: (v, item, data) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, '질문 답변 형식이 올바르지 않습니다.');
    for (const [q, a] of Object.entries(v)) {
      if (!item.questions.includes(q) || !data.survey_questions[q].answers.some((x) => x.id === a)) {
        throw new HttpError(400, '이 상품에 없는 질문이나 답변입니다.');
      }
    }
    return v;
  },
  memo: text(5000, '메모'),
  headline: text(HEADLINE_MAX, '한줄요약'),
  comment: text(5000, '리뷰'),
};
// 쿠팡에 올라가는 내용. 바뀌면 승인을 취소해 다시 확인받는다.
const PUBLISHED = ['rating', 'sellerRating', 'survey', 'headline', 'comment'];

function patchItem(id, body) {
  const data = readData();
  const { item, key, rec } = findItem(data, id);
  assertEditable(rec);
  const next = { ...rec };
  for (const [field, value] of Object.entries(body)) {
    if (field === 'approved') continue;
    if (!Object.hasOwn(VALIDATE, field)) throw new HttpError(400, `바꿀 수 없는 항목입니다: ${field}`);
    next[field] = VALIDATE[field](value, item, data);
  }
  if (PUBLISHED.some((f) => JSON.stringify(next[f]) !== JSON.stringify(rec[f]))) next.approved = false;
  if ('approved' in body) {
    if (typeof body.approved !== 'boolean') throw new HttpError(400, '승인 값이 올바르지 않습니다.');
    const problem = body.approved && publishProblem(next);
    if (problem) throw new HttpError(400, `승인할 수 없습니다. ${problem}`);
    next.approved = body.approved;
  }
  data[key] = next;
  writeData(data);
  return next;
}

// 촬영 위치 같은 숨은 정보(EXIF, XMP)는 JPG의 APP1 구역에 들어 있다. 화면에서 올린 사진은 이미 지워져 있다.
function hasHiddenInfo(jpg) {
  for (let i = 2; i + 4 <= jpg.length && jpg[i] === 0xff && jpg[i + 1] !== 0xda; i += 2 + jpg.readUInt16BE(i + 2)) {
    if (jpg[i + 1] === 0xe1) return true;
  }
  return false;
}

function addPhoto(id, bytes) {
  const isJpg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isGif = ['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('latin1'));
  if (!isJpg && !isGif) throw new HttpError(415, 'JPG 또는 GIF 사진만 저장할 수 있습니다.');
  if (isJpg && hasHiddenInfo(bytes)) throw new HttpError(415, '촬영 위치 등 숨은 정보가 남아 있는 사진입니다. 정보를 지운 JPG로 다시 올려 주세요.');
  const data = readData();
  const { key, rec } = findItem(data, id);
  assertEditable(rec);
  if (rec.photos.length >= MAX_PHOTOS) throw new HttpError(400, `사진은 ${MAX_PHOTOS}장까지 올릴 수 있습니다.`);
  const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${isJpg ? 'jpg' : 'gif'}`;
  const dir = path.join(PHOTO_DIR, id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), bytes);
  data[key] = { ...rec, photos: [...rec.photos, name], approved: false };
  writeData(data);
  return data[key];
}

function removePhoto(id, name) {
  const data = readData();
  const { key, rec } = findItem(data, id);
  assertEditable(rec);
  if (!rec.photos.includes(name)) throw new HttpError(404, '사진을 찾을 수 없습니다.');
  data[key] = { ...rec, photos: rec.photos.filter((p) => p !== name), approved: false };
  writeData(data);
  removeFile(path.join(PHOTO_DIR, id, name));
  return data[key];
}

function readBody(req, limit, tooLarge) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size <= limit) chunks.push(c); // 한도를 넘으면 버리면서 끝까지 받아, 오류 응답이 전달되게 한다
    });
    req.on('end', () => (size > limit ? reject(new HttpError(413, tooLarge)) : resolve(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

const send = (res, status, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(status, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' blob: https://thumbnail.coupangcdn.com; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'self'",
  });
  res.end(body);
};
const sendJson = (res, value) => send(res, 200, JSON.stringify(value));

async function handle(req, res) {
  // 다른 웹사이트가 이 서버를 몰래 호출하지 못하게 막는다
  const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
  if (!hosts.includes(req.headers.host)) throw new HttpError(403, '허용되지 않은 접속입니다.');
  const { origin } = req.headers;
  if (origin && !hosts.some((h) => origin === `http://${h}`)) throw new HttpError(403, '허용되지 않은 접속입니다.');

  const { pathname } = new URL(req.url, URL_BASE);
  const route = `${req.method} ${pathname}`;
  let m;

  if (route === 'GET /') return send(res, 200, fs.readFileSync(path.join(APP_DIR, 'index.html')), 'text/html; charset=utf-8');
  if (route === 'GET /api/state') return sendJson(res, readData());

  if ((m = route.match(/^PATCH \/api\/items\/(\d+)$/))) {
    const raw = await readBody(req, MAX_JSON_BYTES, '내용이 너무 깁니다.');
    let body;
    // 깨진 글자가 그대로 저장되지 않게, UTF-8이 아니면 거절한다
    try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { throw new HttpError(400, '요청 형식이 올바르지 않습니다. UTF-8로 된 JSON이어야 합니다.'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, '요청 형식이 올바르지 않습니다.');
    return sendJson(res, patchItem(m[1], body));
  }
  if ((m = route.match(/^POST \/api\/items\/(\d+)\/photos$/))) {
    return sendJson(res, addPhoto(m[1], await readBody(req, MAX_PHOTO_BYTES, '사진은 장당 10MB까지 올릴 수 있습니다.')));
  }
  if ((m = route.match(/^DELETE \/api\/items\/(\d+)\/photos\/([^/]+)$/)) && PHOTO_NAME.test(m[2])) {
    return sendJson(res, removePhoto(m[1], m[2]));
  }
  if ((m = route.match(/^GET \/photos\/(\d+)\/([^/]+)$/)) && PHOTO_NAME.test(m[2])) {
    const file = path.join(PHOTO_DIR, m[1], m[2]);
    if (fs.existsSync(file)) return send(res, 200, fs.readFileSync(file), m[2].endsWith('.gif') ? 'image/gif' : 'image/jpeg');
  }
  throw new HttpError(404, '찾을 수 없습니다.');
}

const openBrowser = () => {
  if (!process.argv.includes('--open')) return;
  const [cmd, ...args] = { win32: ['cmd', '/c', 'start', ''], darwin: ['open'] }[process.platform] || ['xdg-open'];
  spawn(cmd, [...args, URL_BASE], { stdio: 'ignore' }).on('error', () => console.log(`브라우저에서 ${URL_BASE} 를 열어 주세요.`));
};

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (!e.status) console.error(e);
    send(res, e.status || 500, JSON.stringify({ error: e.status ? e.message : '저장 중 문제가 생겼습니다. 서버 창의 메시지를 확인해 주세요.' }));
  });
});
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`${PORT}번 포트를 이미 쓰고 있습니다: ${URL_BASE}\n이 폴더의 리뷰노트가 켜져 있는 것이면 그대로 쓰면 됩니다. 다른 폴더의 것이면 그쪽을 끄거나 PORT를 바꿔 실행하세요.`);
  openBrowser();
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`쿠팡 리뷰 노트: ${URL_BASE}  (끄려면 이 창을 닫으세요)`);
  if (DATA_DIR !== APP_DIR) console.log(`데이터 폴더: ${DATA_DIR}`);
  openBrowser();
});
