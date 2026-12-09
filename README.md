# 나의 여행 가계부 V3
개인 돈 / 공금, KRW·JPY·USD, 여행 결산, 날씨, 온라인 참고 환율, 오프라인 기록을 지원하는 정적 웹앱입니다. 서버·빌드·API 키가 필요하지 않습니다.

## GitHub Pages 배포
1. 새 GitHub 저장소(예: `travel-wallet`)를 만듭니다. 무료 GitHub Pages를 이용할 경우 공개 저장소로 만듭니다.
2. ZIP을 풀어 폴더 안 파일들을 저장소 최상위에 업로드합니다. `index.html`, `sw.js`, `manifest.webmanifest`, PNG 3개, `.nojekyll`, `README.md`가 같은 위치에 있어야 합니다. `.nojekyll`은 숨김 파일이며 이 앱은 생략해도 기본 Jekyll 빌드로 배포할 수 있습니다.
3. Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: main / (root) → Save.
4. Pages 화면에 표시된 HTTPS 주소를 휴대폰에서 엽니다. iOS Safari의 공유 → 홈 화면에 추가, Android Chrome 메뉴 → 홈 화면에 추가/앱 설치를 이용할 수 있습니다(메뉴는 환경마다 다름).
5. 처음에는 온라인에서 열어 서비스 워커가 설치되도록 한 후, 비행기 모드에서 재실행 및 기록 저장을 확인하세요.

## 저장 및 업데이트
- 기록은 현재 브라우저의 localStorage에 저장됩니다. 다른 브라우저/기기/도메인/앱 설치 환경에서는 보이지 않을 수 있으며 브라우저 데이터 삭제나 저장 공간 정리로 삭제될 수 있습니다. 영구 보존은 보장되지 않습니다.
- 기존 HTML/V2의 기록은 JSON 백업을 내려받고 새 주소에서 데이터 저장 및 백업 → 백업 불러오기로 복원하세요. 복원은 현재 기록을 교체합니다. 이전 기타 통화 기록은 결산 및 CSV/JSON에서 유지되며 신규 입력은 KRW/JPY/USD만 가능합니다.
- 여행 중 매일 JSON 백업을 기기 파일 또는 개인 클라우드에 저장하세요. **공개 GitHub 저장소에 실제 가계부 JSON/CSV를 업로드하지 마세요.**
- 여행 결산에서 현재 또는 이전 백업을 읽기 전용으로 분석할 수 있습니다. HTML/CSV 결산 내보내기 가능. HTML에는 원화 환산 결산도 포함됩니다. CSV는 원 통화별 통계입니다.
- 업데이트는 같은 저장소/주소에서 파일 교체 후 배포합니다. 서비스 워커의 CACHE 버전도 변경하세요. 같은 브라우저와 출처에서 localStorage 키를 유지하면 기록이 보존됩니다. 여러 탭에서 동시에 편집하지 마세요.

## 환율 / 날씨
- 환율: Coinbase 공개 환율 API에서 USD→KRW 및 USD→JPY를 조회하여 JPY→KRW를 계산합니다. 화면을 열 때, 연결 복구 시, 사용 중 5분 간격 및 수동 갱신 때 조회합니다. 조회 시각이지 실제 환율 산출 시각은 아닙니다. 실패 시 Frankfurter 일별 기준환율을 조회하고 두 API 모두 실패하면 마지막 저장값을 표시합니다. 실제 은행/카드 환율, 실시간 체결 가격이나 수수료를 보장하지 않습니다. 원화 환산은 현재 조회값으로 계산하며 과거 결제 시점 환율을 고정하지 않습니다.
- 날씨: Open-Meteo(개인 비상업용), 도시 검색 또는 사용자 동의 후 브라우저 위치로 현재 기온과 3일 예보를 조회합니다. 화면 이용 중 15분 간격으로 갱신하며 오프라인이면 마지막 조회값을 표시합니다. 도시명/좌표가 해당 외부 서비스에 전달되며 선택 위치와 마지막 날씨는 기기 내 별도 저장됩니다. 위치 지우기로 삭제할 수 있습니다.
- 가계부 지출 데이터는 외부 API에 보내지 않습니다. 공개 저장소에는 앱 코드만 공개됩니다.
- 첫 온라인 실행/서비스 워커 설치 이후 오프라인 앱 로딩 지원. GitHub Pages/외부 API 장애, 브라우저 저장 정책에 따라 동작이 달라질 수 있습니다.

## 출처
- https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
- https://frankfurter.dev/
- https://open-meteo.com/ (weather data attribution)
- https://api.coinbase.com/v2/exchange-rates?currency=USD

Travel Wallet V3 - Ready to deploy
