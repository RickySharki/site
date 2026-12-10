export function ViceSky() {
  return (
    <div className="sky-art" aria-hidden="true">
      <svg
        className="sky-svg"
        viewBox="0 0 1440 220"
        preserveAspectRatio="xMidYMax slice"
        fill="none"
      >
        <defs>
          <linearGradient id="viceSunDisc" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff0a8" />
            <stop offset="55%" stopColor="#ff8a4c" />
            <stop offset="100%" stopColor="#ff4d8d" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        <circle cx="960" cy="175" r="96" fill="url(#viceSunDisc)" opacity="0.88" />
        <path
          d="M0 220V172H62V150H94V172H145V136H182V172H260V162H315V178H470V160H505V178H860V154H898V130H932V154H988V140H1024V166H1120V146H1154V172H1280V156H1324V172H1440V220H0Z"
          fill="#160a26"
          opacity="0.74"
        />
        <path
          d="M95 220 C102 175, 118 135, 134 102 C110 92, 82 94, 56 108 C76 84, 108 78, 136 86 C118 66, 94 56, 68 58 C96 46, 126 52, 146 74 C144 48, 152 28, 168 14 C162 38, 160 58, 162 76 C182 54, 208 46, 236 56 C210 60, 186 72, 168 88 C196 84, 224 92, 244 112 C216 102, 188 100, 162 106 C144 142, 128 180, 116 220 Z"
          fill="#0f0719"
        />
        <path
          d="M1335 220 C1326 172, 1310 132, 1292 98 C1266 94, 1236 102, 1212 118 C1232 94, 1260 82, 1288 84 C1268 64, 1242 54, 1216 58 C1244 44, 1276 50, 1298 72 C1298 46, 1308 26, 1324 12 C1318 36, 1314 56, 1314 74 C1336 54, 1364 48, 1390 60 C1364 64, 1340 74, 1320 90 C1348 88, 1376 98, 1396 118 C1368 106, 1340 104, 1314 108 C1332 146, 1348 182, 1358 220 Z"
          fill="#0f0719"
        />
      </svg>
    </div>
  );
}
