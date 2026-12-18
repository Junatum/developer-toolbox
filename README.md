# Developer Toolbox

SmartSafeHub 공식 앱. 외부 서버로 입력 데이터를 전송하지 않고 브라우저에서 직접 처리하는 개발자 도구 모음입니다.

## 주요 기능

| 카테고리 | 도구 |
| --- | --- |
| 포맷 및 검증 | JSON 포맷/압축/검증/트리, XML 포맷/검증, 정규식 테스트, 텍스트 비교 |
| 인코딩 및 디코딩 | Base64, URL, HTML 엔티티, 유니코드, 16진수/이진수, JWT |
| 생성 및 보안 | UUID, 비밀번호, 해시(텍스트·파일), HMAC, QR 코드, 랜덤 문자열 |
| 변환 및 계산 | Unix 타임스탬프, 시간대, 날짜 계산, 진법, 색상, 데이터 크기, CIDR, CSV ↔ JSON |
| 텍스트 도구 | 대소문자 변환, 텍스트 통계, 중복 줄 제거, 줄 정렬, 더미 텍스트 |

- 검색, 즐겨찾기, 최근 사용 도구, 한국어·영어·일본어 및 시스템 테마 연동을 지원합니다.
- 첫 실행 후 입력값과 옵션을 변경하면 결과가 자동 갱신됩니다. 긴 텍스트 입력은 짧은 지연을 적용하며, 결과 갱신 중에는 이전 결과의 복사·다운로드를 제한합니다.
- JSON/XML 편집기의 줄 번호·문법 강조·오류 위치, 결과별 복사, 양방향 도구의 역변환, 파일 열기 및 드래그 앤 드롭을 지원합니다.
- 색상 선택기, 밝기별 팔레트, 색상 조화 및 글자 대비 검사, 실시간 타임스탬프와 날짜·시간 선택기를 제공합니다.
- Ctrl/⌘+K로 도구를 검색하고 Ctrl/⌘+Enter로 실행합니다.

## 로컬 실행 및 테스트

Node.js 24.x가 필요합니다(`package.json`의 `engines.node` 기준). 외부 npm 의존성은 없습니다.

```sh
npm run dev
```

브라우저에서 `http://127.0.0.1:5173/developer-toolbox/`에 접속합니다. 네이티브 Node.js 정적 개발 서버이며 별도의 프론트엔드 빌드가 필요하지 않습니다. 다른 기기에서 접속하려면 신뢰할 수 있는 LAN에서만 `HOST=0.0.0.0 npm run dev`를 사용합니다. 개발 서버는 운영 배포용이 아닙니다.

```sh
npm run license:check
npm test
npm run package:check
```

패키징 검증에는 `tar` 명령이 필요합니다. 브라우저 테스트는 별도 Python Playwright 환경에서 실행할 수 있습니다.

## 개인정보 및 사용 제한

- 입력값과 결과는 앱의 메모리에서만 처리하며 도구 이동 시 초기화합니다. 브라우저에 저장하는 설정은 언어, 즐겨찾기 및 최근 사용 도구 ID뿐입니다.
- Hash/HMAC은 Web Crypto를 사용하므로 HTTPS 또는 localhost처럼 브라우저가 보안 컨텍스트로 인정하는 환경에서만 동작합니다. HTTP LAN에서는 이를 우회하지 않습니다. UUID/비밀번호/랜덤 문자열은 암호학적으로 안전한 브라우저 난수를 사용합니다.
- JWT는 디코딩 기능이며 서명이나 진위를 검증하지 않습니다. CSV 값의 스프레드시트 수식 삽입 가능성을 자동 제거하지 않으므로 신뢰할 수 없는 파일에 주의합니다.
- JSON 포맷/압축은 숫자 토큰과 중복 키를 유지합니다. JSON Tree 및 CSV/JSON 변환은 JavaScript 숫자 정밀도 및 중복 키 처리 규칙을 따릅니다.
- XML의 DTD/entity 선언을 차단합니다. 공백에 민감한 XML은 변환 결과를 검토합니다.
- QR은 자체 구현한 Model 2 바이트 모드로 SVG/PNG를 생성합니다. 중요한 용도에는 실제 스캔으로 확인합니다.
- 시스템 글꼴, 자체 제작 이미지 및 브라우저 표준 API를 사용합니다. 세부 입력·출력·실행 한도는 [보안 QA](SECURITY-QA.md)에 정리되어 있습니다.

## OpenWrt 배포

| 항목 | 설정 |
| --- | --- |
| 패키지 이름 | `smartsafehub-app-developer-toolbox` |
| 설치 경로 | `/www/developer-toolbox/` |
| 실행 경로 | `/developer-toolbox/` |
| 패키지 구조 | 아키텍처 독립 정적 앱 |
| 앱 버전 | `package.json`의 `version` |
| 패키지 버전 및 revision | `Makefile`의 `PKG_VERSION`, `PKG_RELEASE` |

SmartSafeHub Apps의 Reviewed Apps 빌드 경로에서 소스 및 라이선스를 검증하고 APK를 생성합니다. 브라우저 코드 컴파일이나 WASM 빌드, 외부 npm 패키지 설치는 필요하지 않습니다.

배포된 앱에 포함되는 자료:

- `LICENSES/`: 라이선스 전문과 고지
- `source.tar.gz`: 대응 소스, Makefile, 테스트, 패키징 스크립트 및 문서
- `source-release.json`: 소스 아카이브 해시 및 검토 상태
- `sbom.spdx.json`: 배포 파일 및 해시 목록

설치된 앱의 라이선스 팝업에서 대응 소스를 다운로드할 수 있습니다. 개발 서버의 원본 소스 모드에는 아카이브가 생성되지 않습니다. 소스 아카이브를 추출한 후 `npm test`로 검증하거나 `node scripts/package.mjs`로 정적 패키징을 재현할 수 있습니다.

배포는 기존 SmartSafeHub Apps 절차를 따릅니다. Beta는 `develop`, Stable은 `main` 브랜치 소스를 사용하며, 펌웨어에 호환되는 서명된 APK를 사용합니다. 기존 라이선스 검토와 기기별 승인 정책은 유지됩니다.

## 문서

- [변경 이력](CHANGELOG.md): 출시별 변경 사항
- [UI QA](UI-QA.md): 화면, 입력, 결과 및 브라우저 회귀 확인
- [보안 QA](SECURITY-QA.md): 보안 경계, 제한, 라이선스 및 패키지 검증

## 라이선스

GPL-3.0-or-later. [GNU GPL 전문](LICENSES/GPL-3.0-or-later.txt) 및 [서드파티 고지](LICENSES/THIRD_PARTY_NOTICES.md)를 참고하세요.
