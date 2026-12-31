// 실행 위치: https://my.coupang.com/productreview/wroteReviews (로그인된 상태)
// 이 파일 전체를 실행한 뒤 await RKW.read(건수) → 결과를 파일로 저장해 `review.mjs check`에 넘긴다.
window.RKW = {
  async read(count = 30) {
    if (location.pathname !== '/productreview/wroteReviews') throw new Error('"작성한 리뷰" 화면이 아닙니다: ' + location.origin + location.pathname);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), list = () => [...document.querySelectorAll('.my-review__wrote__list')];
    const hash = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    // 스크롤해야 목록이 이어서 나온다. 가려진 창에서는 scroll 이벤트가 저절로 생기지 않아 직접 보낸다.
    for (let i = 0, prev = -1, same = 0; i < 40 && same < 3 && list().length < count; i++) {
      scrollTo(0, document.documentElement.scrollHeight);
      dispatchEvent(new Event('scroll'));
      await wait(1200);
      same = list().length === prev ? same + 1 : 0;
      prev = list().length;
    }
    // 이 화면은 √를 &radic; 처럼 글자 그대로 보여주므로 되돌려서 비교한다
    const decode = (t) => t.replace(/&[a-z]+;/gi, (m) => new DOMParser().parseFromString(m, 'text/html').body.textContent);
    return JSON.stringify(await Promise.all(list().slice(0, count).map(async (li) => {
      const text = decode(li.querySelector('.my-review__wrote__content pre')?.textContent ?? '').replace(/\r\n/g, '\n');
      return { comment: await hash(text), photos: [...li.querySelectorAll('img')].filter((i) => /PRODUCTREVIEW/.test(i.src)).length, text: text.slice(0, 16) };
    })));
  },
};
location.pathname;
