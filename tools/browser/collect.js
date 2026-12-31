// 실행 위치: https://my.coupang.com/productreview/reviewable (로그인된 상태)
// 이 파일 전체를 실행한 뒤
// - 상품 정보까지 읽기: RKL.start() → RKL.state()가 done:true가 될 때까지 확인 → RKL.part(0), RKL.part(1)... 로 5건씩 꺼내기
// - 아직 리뷰를 쓰지 않은 주문 번호만 보기: await RKL.ids()
window.RKL = {
  items: [], errors: [], total: null, done: false,
  state() { return { page: location.pathname, total: this.total, read: this.items.length, errors: this.errors, done: this.done, saysEmpty: this.saysEmpty() }; },
  saysEmpty() { return /작성\s?가능한\s?구매\s?후기가\s?없습니다/.test(document.body.innerText); },
  part(n, size = 5) { return JSON.stringify(this.items.slice(n * size, (n + 1) * size)); },
  start() { this.run().catch((e) => { this.errors.push(e.message); this.done = true; }); return 'started'; },
  async ids() {
    const ids = (await this.scroll()).map((li) => li.dataset.completed_order_vendor_item_id);
    if (!ids.length && !this.saysEmpty()) throw new Error('목록을 읽지 못했습니다. 화면을 확인하세요.');
    return ids;
  },
  async scroll() {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const list = () => [...new Map([...document.querySelectorAll('li.my-review__writable__list')].map((li) => [li.dataset.completed_order_vendor_item_id, li])).values()];
    if (location.pathname !== '/productreview/reviewable') throw new Error('리뷰관리의 "리뷰 작성" 화면이 아닙니다: ' + location.origin + location.pathname);
    // 스크롤해야 목록이 이어서 나온다. 가려진 창에서는 scroll 이벤트가 저절로 생기지 않아 직접 보낸다.
    for (let i = 0, prev = -1, same = 0; i < 60 && same < 3; i++) {
      scrollTo(0, document.documentElement.scrollHeight);
      dispatchEvent(new Event('scroll'));
      await wait(1200);
      same = list().length === prev ? same + 1 : 0;
      prev = list().length;
    }
    return list();
  },
  async run() {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const hash = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    const list = await this.scroll();
    if (!list.length && !this.saysEmpty()) throw new Error('목록을 읽지 못했습니다. 화면을 확인하세요.');
    this.total = list.length;
    for (const li of list) {
      const d = li.dataset;
      const item = {
        id: d.completed_order_vendor_item_id, productId: d.product_id, vendorItemId: d.vendor_item_id, date: d.delivery_date,
        name: li.querySelector('.my-review__writable__content-title').textContent.trim(), seller: '', image: li.querySelector('img').src, survey: [],
      };
      try {
        const q = new URLSearchParams({ completedOrderVendorItemId: item.id, productId: item.productId, deliveryDate: item.date, vendorItemId: item.vendorItemId });
        const res = await fetch('/productreview/register?' + q, { credentials: 'include' });
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        if (!doc.querySelector('.js_reviewModifyStarBtn')) throw new Error('등록 화면을 읽지 못했습니다 (' + res.status + ')');
        const title = [...doc.querySelectorAll('*')].find((e) => !e.children.length && /서비스 리뷰/.test(e.textContent));
        item.seller = title ? title.textContent.replace('서비스 리뷰', '').trim() : '';
        for (const e of doc.querySelectorAll('input._survey-answer')) {
          let s = item.survey.find((x) => x[0] === e.dataset.questionId);
          if (!s) item.survey.push(s = [e.dataset.questionId, e.dataset.question.trim(), []]);
          s[2].push([e.dataset.answerId, e.dataset.answer.trim()]);
        }
        item.sum = await hash(JSON.stringify([item.id, item.productId, item.vendorItemId, item.date, item.name, item.seller, item.image, item.survey]));
        this.items.push(item);
      } catch (e) { this.errors.push(item.id + ' ' + e.message); }
      await wait(600);
    }
    this.done = true;
  },
};
'RKL ready';
