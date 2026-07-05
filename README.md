<div align="center">

![샌드폴 랩](public/thumbnail.png)

# 샌드폴 랩 (Sandfall Lab)

**손끝에서 흐르는 픽셀 물리 실험실** — 모래·물·불·용암이 진짜처럼 상호작용하는 브라우저 놀이터

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white&labelColor=20232a)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?logo=typescript&logoColor=white&labelColor=20232a)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white&labelColor=20232a)](https://vite.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white&labelColor=20232a)](https://tailwindcss.com)

### 🔗 [라이브 데모 바로가기](https://sandfall-lab.vercel.app)

</div>

---

## 🧪 이게 뭔가요?

고전 **falling sand** 장르의 픽셀 물리 시뮬레이터입니다. 외부 물리 엔진 없이
**셀룰러 오토마타**를 직접 구현했습니다. 384×216 그리드의 8만 개 셀이
매 프레임 갱신되면서도 60fps를 유지합니다.

브러시로 원소를 그려 넣기만 하면 — 모래는 쌓이고, 물은 수평을 찾고,
불은 옮겨붙고, 화약은 **연쇄 폭발**합니다.

## ✨ 주요 기능

- 🏜️ **12가지 원소** — 모래 · 물 · 돌 · 나무 · 불 · 기름 · 화약 · 연기 · 증기 · 용암 · 산 · 씨앗
- 💥 **연쇄 폭발** — 화약에 불이 닿으면 폭발 파동이 프레임 단위로 굴러가며 퍼짐
- 🌋 **원소 상호작용** — 물+불=증기, 용암+물=돌, 증기는 식으면 다시 물방울로 응결
- 🌱 **자라는 생태계** — 씨앗이 물을 만나면 초록 줄기가 위로 자람
- 🖌️ **원형 브러시** (1~30 크기) — 마우스 드래그 + 모바일 터치, 우클릭 지우개
- 🎬 **데모 씬 4종** — 기본 풍경 / 폭발 실험 / 용암 폭포 / 비 내리기
- ⏯️ **시뮬레이션 제어** — 일시정지 · 한 스텝 진행 · 속도 조절(0.5x/1x/2x)
- 📺 **레트로 CRT 무드** — 픽셀 아트 정수배 스케일링, 스캔라인 토글, 실시간 FPS/파티클 HUD

## ⚙️ 성능 설계

| 항목 | 구현 |
|---|---|
| 셀 상태 | `Uint8Array` (원소 id) + `Uint16Array` (수명/에너지) — 셀당 객체 생성 없음 |
| 렌더링 | `ImageData` 버퍼에 직접 픽셀 기록 후 `putImageData` 한 번 |
| 질감 | 픽셀마다 8단계 명도 노이즈 LUT (불/용암은 매 프레임 깜빡임) |
| 편향 방지 | 행은 아래→위, 열 스캔 방향은 프레임마다 좌우 교대 + 프레임 스탬프로 중복 이동 차단 |
| 난수 | xorshift32 — `Math.random()`보다 빠른 인라인 난수 |

## 🚀 로컬 실행

```bash
npm install
npm run dev
```

## 🕹️ 조작법

| 조작 | 동작 |
|---|---|
| 드래그 | 선택한 원소 그리기 |
| 우클릭 드래그 | 지우개 |
| `Space` | 일시정지 / 재개 |
| 슬라이더 | 브러시 크기 (1~30) |

## 📸 스크린샷

![기본 풍경](docs/screenshot.png)

![용암 폭포](docs/screenshot-lava.png)

![폭발 실험](docs/screenshot-explosion.png)
