// 실행 위치: 리뷰 등록 화면(https://my.coupang.com/productreview/register?...). 화면을 새로 열 때마다 다시 실행한다.
// 값을 넣거나 누르지는 않는다. 누를 위치를 알려주고, 입력된 값을 읽어 대조하기만 한다.
window.RK = {
  // 대상 이름 → CSS 선택자, 몇 번째 요소인지
  target(t) {
    const [kind, a, b] = t.split(':');
    const css = {
      star: ['.js_reviewModifyStarBtn', a - 1], seller: [`._thumbs-${a}`, 0], answer: [`input[data-question-id="${a}"][data-answer-id="${b}"]`, 0],
      comment: ['.js_reviewModifyTextArea', 0], headline: ['.js_reviewModifyHeadLine', 0], photo: ['#myReviewModifyFileButton', 0], submit: ['._review-submit', 0],
    }[kind];
    const el = css && document.querySelectorAll(css[0])[css[1]];
    if (!el) throw new Error('화면에서 찾을 수 없습니다: ' + t);
    return { el, selector: css[0], index: css[1] };
  },
  // 화면 가운데로 옮기고 누를 좌표(CSS 픽셀)를 돌려준다
  async at(t) {
    const { el, selector, index } = this.target(t);
    if (t === 'photo') return { target: t, selector, note: '숨겨진 파일 입력칸이라 누르지 않고 업로드 도구로 파일을 넣는다' };
    el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    await new Promise((r) => setTimeout(r, 600));
    const r = el.getBoundingClientRect(), x = Math.round(r.x + Math.min(r.width / 2, 60)), y = Math.round(r.y + r.height / 2);
    const hit = document.elementFromPoint(x, y);
    if (hit !== el && !el.contains(hit)) throw new Error('다른 요소에 가려져 있습니다: ' + t);
    return { target: t, x, y, viewport: [innerWidth, innerHeight], selector, index };
  },
  async state() {
    const q = (s) => document.querySelector(s);
    const hash = async (v) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    const on = (s) => / on\b/.test(q(s)?.className ?? '');
    return {
      id: new URLSearchParams(location.search).get('completedOrderVendorItemId'),
      star: document.querySelectorAll('.js_reviewModifyStarBtn[class*="--active"]').length,
      seller: on('._thumbs-up') ? 'up' : on('._thumbs-down') ? 'down' : null,
      survey: [...document.querySelectorAll('input._survey-answer:checked')].map((e) => e.dataset.questionId + ':' + e.dataset.answerId).sort().join(' '),
      comment: await hash(q('.js_reviewModifyTextArea').value), headline: await hash(q('.js_reviewModifyHeadLine').value),
      photos: [...document.querySelectorAll('[class*="modify__file"] img')].filter((i) => /PRODUCTREVIEW/.test(i.src) && i.naturalWidth > 0).length,
    };
  },
  // 등록 직전 대조. 하나라도 다르면 오류를 낸다. expect는 `review.mjs next`가 출력하는 값을 그대로 쓴다.
  async verify(expect) {
    const got = await this.state(), text = (s) => document.querySelector(s).textContent.replace(/\s/g, '');
    const bad = Object.keys(expect).filter((k) => expect[k] !== got[k]);
    const counts = { comment: text('.my-review__modify__review__content__count'), headline: text('.review__summary__wordcount'), photos: text('.js_reviewModifyFileUploadCount') };
    if (counts.comment === '0') bad.push('본문 글자 수가 0 (실제 키 입력 필요)');
    if (counts.headline.startsWith('0/')) bad.push('한줄요약 글자 수가 0 (실제 키 입력 필요)');
    if (counts.photos !== String(expect.photos)) bad.push('사진 수 표시 ' + counts.photos);
    if (document.querySelector('._seller-review-textarea')?.value) bad.push('판매자 리뷰 칸에 내용이 있음');
    if (bad.length) throw new Error('승인본과 다릅니다. 등록하지 마세요: ' + JSON.stringify({ bad, expect, got }));
    return { ok: true, got, counts };
  },
  // 등록하기를 누르고 3초 뒤에 부른다
  posted() {
    const popups = [...document.querySelectorAll('button.confirm')].filter((b) => b.offsetParent).map((b) => b.closest('div[class]').parentElement.innerText.replace(/\s+/g, ' ').trim().slice(0, 150));
    if (!popups.some((t) => /등록되었습니다/.test(t))) throw new Error('등록 완료 안내가 없습니다: ' + JSON.stringify(popups));
    return popups;
  },
};
({ page: location.pathname, id: new URLSearchParams(location.search).get('completedOrderVendorItemId'), stars: document.querySelectorAll('.js_reviewModifyStarBtn').length, questions: [...new Set([...document.querySelectorAll('input._survey-answer')].map((e) => e.dataset.questionId))] });
