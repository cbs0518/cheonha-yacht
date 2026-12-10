# 출처와 라이선스

이 게임의 그림·소리는 모두 직접 만들었거나, 출처를 밝히면 쓸 수 있는 자료입니다.

## 장수 초상·전장 그림 — Animagine XL 4.0 으로 생성

`portraits/`, `art/`, `bg/`, `icons/`: 로컬 GPU에서 **Animagine XL 4.0** (Cagliostro Research Lab)으로 직접 만든 그림입니다.
모델 라이선스: CreativeML Open RAIL++-M. 실존 인물·기존 작품의 그림을 베끼지 않은 창작 캐릭터입니다.

## 효과음 — Stable Audio Open 1.0 으로 생성

`sounds/*.wav`: **Stable Audio Open 1.0** (Stability AI)으로 직접 만든 소리입니다. 라이선스: Stability AI Community License.
"Powered by Stability AI" — 개인 사용이나 연 매출 100만 달러 이하 사용에 한해 무료입니다.

## 배경 음악 — silvermansound.com (CC BY 4.0)

`sounds/bgm.mp3`: "Imperial China Cinematic" — 출처 표시: silvermansound.com (https://www.silvermansound.com)
라이선스: Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). 음량만 맞췄습니다.

## 규칙

야추(Yacht)는 오래된 전통 주사위 놀이로, 규칙 자체에는 저작권이 없습니다. 족보 이름 일부는 삼국지풍으로 새로 붙였습니다.

## 3D·물리 라이브러리 (MIT)

- `vendor/three.module.min.js`: three.js r160 — MIT License, © three.js authors (`vendor/three.LICENSE`)
- `vendor/cannon-es.js`: cannon-es 0.20.0 — MIT License, © cannon.js authors (`vendor/cannon-es.LICENSE`)
- `vendor/addons/`: three.js 예제 모듈(RoundedBoxGeometry, RoomEnvironment) — 같은 MIT License

## 온라인 대전 (MIT)

`vendor/peerjs.min.js`: PeerJS 1.5.5 — MIT License, © Michelle Bu and Eric Zhang (`vendor/peerjs.LICENSE`).
처음 서로 찾을 때만 PeerJS 공개 중개 서버(0.peerjs.com)를 쓰고, 게임 데이터는 기기끼리 직접 오갑니다.
