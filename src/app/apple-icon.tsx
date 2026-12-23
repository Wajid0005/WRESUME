import { ImageResponse } from 'next/og';

export const size = {
  width: 180,
  height: 180,
};
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#F7F5F0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <svg width="124" height="124" viewBox="0 0 140 140">
          <path
            d="M92 22 C132 40 132 110 78 122 C28 130 8 82 26 50 C38 28 60 18 80 20"
            fill="none"
            stroke="#1C1C1E"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <circle cx="108" cy="30" r="9" fill="#B7341F" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
