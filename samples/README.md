# 샘플 데이터

모두 지어낸 상품과 메모입니다. 번호도 실제 주문 번호가 아니라 0으로 시작하는 가짜입니다. 화면으로 보는 방법은 [README의 "샘플로 먼저 보기"](../README.md#샘플로-먼저-보기)에 있습니다.

| 파일 | 무엇인가 | 만드는 쪽 → 쓰는 쪽 |
|---|---|---|
| [`collected.json`](collected.json) | 쿠팡에서 읽은 "작성할 리뷰" 목록 | `tools/browser/collect.js` → `review.mjs import` |
| [`drafts.json`](drafts.json) | 에이전트가 쓴 초안 | 에이전트 → `review.mjs draft` |
| [`reviews.json`](reviews.json) | 저장된 전체 기록 | 화면과 `review.mjs`가 함께 읽고 씀 |
| `photos/<id>/` | 올린 사진 | 화면 → `review.mjs next` |

`reviews.json`에는 상태별로 하나씩 들어 있습니다.

| id 끝자리 | 화면에 보이는 상태 | 다음에 할 일 |
|---|---|---|
| 1 | 승인됨 | 쿠팡에 등록 |
| 2 | 확인 필요 | 초안을 읽고 승인 |
| 3 | 초안 대기 | 초안 쓰기 (`drafts.json`이 이 상품의 초안) |
| 4 | 등록 완료 | 없음 |
| 5 | 작성 전 | 별점과 메모 남기기 |

## collected.json

```json
[
  {
    "id": "00000000002",
    "productId": "0000000002",
    "vendorItemId": "00000000002",
    "date": "2026-01-10",
    "name": "[샘플] 정전기 청소포, 30매, 2개",
    "seller": "샘플상점",
    "image": "https://thumbnail.coupangcdn.com/…/sample-2.png",
    "survey": [["1", "청소가 잘되나요?", [["1", "아주 잘돼요"], ["2", "보통이에요"]]]],
    "sum": "16자리 확인값"
  }
]
```

| 항목 | 뜻 |
|---|---|
| `id` | 주문 건별 번호. 같은 상품을 두 번 샀으면 `id`가 두 개입니다 |
| `productId`, `vendorItemId` | 상품 번호와 옵션 번호 |
| `date` | 배송 완료일 (`YYYY-MM-DD`) |
| `survey` | 쿠팡이 묻는 질문. `[질문 번호, 질문, [[답변 번호, 답변], …]]` |
| `sum` | 옮기는 중에 값이 바뀌었는지 보는 확인값. 손으로 고치면 `import`가 거절합니다 |

## drafts.json

```json
[{ "id": "00000000003", "headline": "한줄요약", "comment": "첫째 줄\n둘째 줄" }]
```

`headline`은 30자, `comment`는 5000자까지입니다. 쿠팡이 지우는 이모지(😊 📌 등)가 있으면 저장되지 않습니다. 별점과 메모가 있는 상품에만 저장할 수 있습니다.

## reviews.json

```json
{
  "review_items": [
    { "id": "…", "productId": "…", "name": "…", "date": "…", "delivery": "배송 완료", "vendorItemId": "…", "seller": "…", "image": "…", "questions": ["1"] }
  ],
  "survey_questions": {
    "1": { "question": "청소가 잘되나요?", "answers": [{ "id": "1", "text": "아주 잘돼요" }] }
  },
  "review_item_00000000002": {
    "rating": 5,
    "sellerRating": null,
    "survey": { "1": "1" },
    "memo": "사용 메모",
    "photos": [],
    "headline": "한줄요약",
    "comment": "본문",
    "approved": false,
    "done": false
  }
}
```

| 항목 | 뜻 |
|---|---|
| `rating` | 별점 1~5. 아직 안 골랐으면 `null` |
| `sellerRating` | 배송과 서비스 만족도. `"up"`, `"down"`, 선택 안 함은 `null` |
| `survey` | 고른 답변. `{ "질문 번호": "답변 번호" }` |
| `memo` | 내가 남긴 메모. 쿠팡에 올라가지 않습니다 |
| `photos` | `photos/<id>/` 안의 파일 이름, 최대 10장 |
| `headline`, `comment` | 쿠팡에 올릴 한줄요약과 본문 |
| `approved` | 화면에서 승인했는지. 올릴 내용이 바뀌면 `false`로 돌아갑니다 |
| `done` | 쿠팡에 등록된 것을 확인했는지 |

`reviews.json`은 직접 고치지 말고 화면이나 `tools/review.mjs`로 바꿉니다.
