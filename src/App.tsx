// src/App.tsx
import { useEffect, useState } from "react";
import axios from "axios";
import "./index.css";

// ===== 공통: API 응답 안전 파서 =====
function getBodyOrThrow(data: any, tag: string) {
  const header = data?.response?.header;
  const body = data?.response?.body;
  if (!body) {
    const msg =
      header?.resultMsg ||
      (typeof data === "string" && data.startsWith("<")
        ? "API가 XML로 응답(returnType=json 필요)"
        : "API 응답 형식 오류(body 없음)");
    throw new Error(`${tag}: ${msg}`);
  }
  return body;
}

// ===== 선택: Kakao로 WGS84 -> TM 좌표 변환 =====
async function wgs84ToTM(lon: number, lat: number) {
  const kakaoKey = import.meta.env.VITE_KAKAO_REST_KEY as string | undefined;
  if (!kakaoKey) throw new Error("TM 좌표 변환을 위한 Kakao REST 키가 없습니다.");
  const { data } = await axios.get(
    "https://dapi.kakao.com/v2/local/geo/transcoord.json",
    {
      params: {
        x: lon,
        y: lat,
        input_coord: "WGS84",
        output_coord: "TM",
      },
      headers: { Authorization: `KakaoAK ${kakaoKey}` },
    }
  );
  const doc = data?.documents?.[0];
  if (!doc) throw new Error("좌표 변환 실패");
  return { tmX: doc.x as number, tmY: doc.y as number };
}

// ===== AirKorea: 근처 측정소 =====
async function fetchNearbyStation(tmX: number, tmY: number) {
  const { data } = await axios.get(
    "https://apis.data.go.kr/B552584/MsrstnInfoInqireSvc/getNearbyMsrstnList",
    {
      params: {
        serviceKey: import.meta.env.VITE_AIRKOREA_KEY,
        returnType: "json",
        tmX,
        tmY,
      },
    }
  );
  const body = getBodyOrThrow(data, "nearby-station");
  const items =
    Array.isArray(body.items) ? body.items :
    Array.isArray(body.items?.item) ? body.items.item :
    Array.isArray(body.item) ? body.item : [];
  if (!items.length) throw new Error("근처 측정소를 찾지 못했습니다.");
  return items[0]; // 가장 가까운 1개
}

// ===== AirKorea: 측정소 실시간 =====
async function fetchRealtimeByStation(stationName: string) {
  const { data } = await axios.get(
    "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty",
    {
      params: {
        serviceKey: import.meta.env.VITE_AIRKOREA_KEY,
        returnType: "json",
        stationName,
        dataTerm: "DAILY",
        ver: "1.0",
        numOfRows: 1,
        pageNo: 1,
      },
    }
  );
  const body = getBodyOrThrow(data, "realtime");
  const items =
    Array.isArray(body.items) ? body.items :
    Array.isArray(body.items?.item) ? body.items.item : [];
  if (!items.length) throw new Error("해당 측정소 데이터가 없습니다.");
  return items[0];
}

// ===== 메인 컴포넌트 =====
export default function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [station, setStation] = useState<any>(null);
  const [air, setAir] = useState<any>(null);
  const [manualStation, setManualStation] = useState("");

  // 최초: 위치 허용 → (Kakao 키 있으면) TM 변환 → 근처 측정소 → 실시간 데이터
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError(null);

        // 1) 브라우저 위치
        const coords = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
          })
        );
        const lat = coords.coords.latitude;
        const lon = coords.coords.longitude;

        // 2) TM 변환 (Kakao 키 없으면 수동모드로 전환)
        let tmX: number, tmY: number;
        try {
          const tm = await wgs84ToTM(lon, lat);
          tmX = tm.tmX;
          tmY = tm.tmY;
        } catch (e) {
          setError(
            "자동 위치 탐색은 Kakao REST 키가 필요합니다. 아래에서 측정소 이름으로 조회하세요."
          );
          return; // 수동모드(입력창)로
        }

        // 3) 근처 측정소 -> 실시간
        const near = await fetchNearbyStation(tmX, tmY);
        setStation(near);
        const rt = await fetchRealtimeByStation(near.stationName);
        setAir(rt);
      } catch (e: any) {
        console.error(e);
        setError(e?.message ?? "알 수 없는 오류");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleRetry = () => location.reload();

  const handleManualSearch = async () => {
    if (!manualStation.trim()) return;
    try {
      setLoading(true);
      setError(null);
      const rt = await fetchRealtimeByStation(manualStation.trim());
      setStation({ stationName: manualStation.trim() });
      setAir(rt);
    } catch (e: any) {
      setError(e?.message ?? "조회 실패");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-2xl mx-auto">
        <header className="mb-6">
          <h1 className="text-2xl font-bold">실시간 미세먼지</h1>
          <p className="text-sm text-gray-500">
            위치 허용 후 가까운 측정소를 자동으로 찾습니다. (또는 아래에서 측정소 이름으로 검색)
          </p>
        </header>

        {/* 오류 카드 */}
        {error && (
          <div className="bg-white rounded-2xl shadow p-5 mb-4 border border-red-200">
            <h2 className="text-red-600 font-semibold mb-2">오류 발생</h2>
            <p className="text-sm text-gray-700 mb-4">{error}</p>
            <button
              onClick={handleRetry}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white"
            >
              다시 시도
            </button>
          </div>
        )}

        {/* 수동 검색 */}
        <div className="bg-white rounded-2xl shadow p-5 mb-6">
          <label className="block text-sm font-medium mb-2">측정소 이름으로 조회</label>
          <div className="flex gap-2">
            <input
              className="flex-1 rounded-lg border px-3 py-2"
              placeholder="예) 종로구, 강남구, 마포구, 신암동 등"
              value={manualStation}
              onChange={(e) => setManualStation(e.target.value)}
            />
            <button
              onClick={handleManualSearch}
              className="px-4 py-2 rounded-lg bg-gray-800 text-white"
              disabled={loading}
            >
              조회
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            정확한 측정소 이름이 필요합니다. (예: '종로구', '강남구', '마포구', '신암동' 등)
          </p>
        </div>

        {/* 로딩 */}
        {loading && (
          <div className="bg-white rounded-2xl shadow p-6 text-gray-600">불러오는 중…</div>
        )}

        {/* 결과 */}
        {!loading && air && (
          <div className="bg-white rounded-2xl shadow p-6 space-y-2">
            <div className="text-sm text-gray-500">측정소</div>
            <div className="text-lg font-semibold">{station?.stationName ?? "-"}</div>
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-xl bg-gray-50">
                <div className="text-sm text-gray-500">미세먼지(PM10)</div>
                <div className="text-2xl font-bold">{air.pm10Value ?? "-"}</div>
              </div>
              <div className="p-4 rounded-xl bg-gray-50">
                <div className="text-sm text-gray-500">초미세먼지(PM2.5)</div>
                <div className="text-2xl font-bold">{air.pm25Value ?? "-"}</div>
              </div>
            </div>
            <div className="text-xs text-gray-500 pt-2">
              기준시각: {air.dataTime ?? "-"}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
