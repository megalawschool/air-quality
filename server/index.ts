import express from "express";
import axios from "axios";
import dotenv from "dotenv";
dotenv.config();

const app = express();
const PORT = 4000;

// 좌표 변환: Kakao Local 좌표계 변환 API 사용
app.get("/api/coord/convert", async (req, res) => {
  const { lat, lon } = req.query;
  try {
    const { data } = await axios.get(
      "https://dapi.kakao.com/v2/local/geo/transcoord.json",
      {
        params: {
          x: lon,  // 경도
          y: lat,  // 위도
          input_coord: "WGS84",
          output_coord: "TM",
        },
        headers: { Authorization: `KakaoAK ${process.env.KAKAO_REST_KEY}` },
      }
    );
    const doc = data.documents?.[0];
    if (!doc) return res.status(500).json({ error: "No coord result" });
    res.json({ tmX: doc.x, tmY: doc.y });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Coord convert failed" });
  }
});

app.listen(PORT, () => console.log(`Proxy listening on :${PORT}`));
