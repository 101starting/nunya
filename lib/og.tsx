import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/** Fetch just the glyphs we need from Google Fonts (TTF) for Satori. */
async function font(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}${text ? `&text=${encodeURIComponent(text)}` : ""}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko)" },
      })
    ).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

const LIME = "#C6FF4A";
const BONE = "#ECEFE8";
const W = OG_SIZE.width;
const H = OG_SIZE.height;

/** The wink mark, same geometry as the site logo. */
function Wink({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none">
      <path d="M3.5 15.5 Q14.5 26 25.5 15.5" stroke={BONE} strokeWidth="2.2" strokeLinecap="round" />
      <line x1="8" y1="19.4" x2="6.3" y2="23.2" stroke={BONE} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="14.5" y1="21" x2="14.5" y2="25.2" stroke={BONE} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="21" y1="19.4" x2="22.7" y2="23.2" stroke={BONE} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M26 3.5 L27.2 7.3 L31 8.5 L27.2 9.7 L26 13.5 L24.8 9.7 L21 8.5 L24.8 7.3 Z" fill={LIME} />
    </svg>
  );
}

/**
 * Brand card: plain black, the wink + NUNYA at the exact centre. Nothing else.
 */
export async function renderOg() {
  const geist = await font("Geist", 600, "NUNYA");
  const fonts = geist ? [{ name: "Geist", data: geist, weight: 600 as const, style: "normal" as const }] : [];
  const LOGO_H = 180; // height of the logo row (the wink box)
  const logoTop = (H - LOGO_H) / 2;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#000", fontFamily: "Geist" }}>
        <div style={{ position: "absolute", top: logoTop, left: 0, width: W, height: LOGO_H, display: "flex", alignItems: "center", justifyContent: "center", gap: 40 }}>
          <Wink size={LOGO_H} />
          <span style={{ fontSize: 160, letterSpacing: 20, color: BONE, fontWeight: 600, lineHeight: 1 }}>NUNYA</span>
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts },
  );
}
