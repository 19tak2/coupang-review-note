// reviews.json 읽기/쓰기. 서버와 review.mjs가 함께 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = path.resolve(process.env.REVIEW_DIR || APP_DIR);
export const DATA_FILE = path.join(DATA_DIR, 'reviews.json');
export const PHOTO_DIR = path.join(DATA_DIR, 'photos');
export const HEADLINE_MAX = 30; // 쿠팡 제한

export const newRecord = () => ({
  rating: null, sellerRating: null, survey: {}, memo: '', photos: [], headline: '', comment: '', approved: false, done: false,
});

// 이대로는 쿠팡에 올릴 수 없는 이유. 문제가 없으면 null.
export function publishProblem({ rating, headline, comment }) {
  if (!rating) return '별점이 없습니다.';
  if (!headline.trim() || headline.length > HEADLINE_MAX) return `한줄요약은 1~${HEADLINE_MAX}자여야 합니다.`;
  if (!comment.trim() || comment.length > 5000) return '상세리뷰는 1~5000자여야 합니다.';
  const lost = [...(headline + comment)].filter((c) => c.codePointAt(0) > 0xffff);
  if (lost.length) return `쿠팡이 지우는 이모지가 있습니다. 빼거나 바꿔 주세요: ${[...new Set(lost)].join(' ')}`;
  return null;
}

export function readData() {
  if (!fs.existsSync(DATA_FILE)) return { review_items: [], survey_questions: {} };
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

// fs.rmSync는 쓰지 않는다. Windows의 Node 24에서 경로에 한글이 있으면 프로그램이 그대로 꺼진다.
export function removeFile(file) {
  try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

export function writeData(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  // Windows에서는 백신/색인이 파일을 잠깐 잡고 있으면 교체가 실패할 수 있어 몇 번 재시도한다
  for (let i = 0; ; i++) {
    try { fs.renameSync(tmp, DATA_FILE); return; } catch (e) {
      if (i >= 5) { removeFile(tmp); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    }
  }
}
