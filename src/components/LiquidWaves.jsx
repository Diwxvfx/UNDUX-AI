// Layered SVG liquid ribbons behind the Setup page. Gradients carry the gloss
// and softness; motion is transform-only on six groups, so low-end devices stay
// smooth and prefers-reduced-motion simply holds the ribbons still.
export function LiquidWaves() {
  return (
    <div className="setup-waves" aria-hidden="true">
      <svg
        className="setup-waves-svg"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        <defs>
          <linearGradient id="lw-bloom-tl" x1="0" y1="0" x2="0.9" y2="0.95">
            <stop offset="0" stopColor="#ffd2da" stopOpacity="0.9" />
            <stop offset="0.5" stopColor="#ffe4e8" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-blush-tl" x1="0" y1="0.1" x2="0.85" y2="1">
            <stop offset="0" stopColor="#ffc0cb" stopOpacity="0.78" />
            <stop offset="0.55" stopColor="#ffdde2" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-glass-tl" x1="0" y1="0" x2="0.95" y2="0.95">
            <stop offset="0" stopColor="#ff4b5c" stopOpacity="0.62" />
            <stop offset="0.45" stopColor="#ff8f9a" stopOpacity="0.4" />
            <stop offset="0.82" stopColor="#ffd3d9" stopOpacity="0.16" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-main-tl" x1="0.05" y1="0" x2="0.8" y2="1">
            <stop offset="0" stopColor="#ff4252" />
            <stop offset="0.26" stopColor="#fd1c30" />
            <stop offset="0.52" stopColor="#e1001c" />
            <stop offset="0.78" stopColor="#c00018" />
            <stop offset="1" stopColor="#ff3042" />
          </linearGradient>
          <linearGradient id="lw-bright-tl" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ff7c87" />
            <stop offset="0.32" stopColor="#ff2739" />
            <stop offset="0.68" stopColor="#ef001f" />
            <stop offset="1" stopColor="#ff5b68" />
          </linearGradient>
          <linearGradient id="lw-deep-tl" x1="0.1" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor="#7f000d" />
            <stop offset="0.38" stopColor="#a50012" />
            <stop offset="0.72" stopColor="#dc001b" />
            <stop offset="1" stopColor="#ff3d4d" />
          </linearGradient>
          <linearGradient id="lw-sheen-tl" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.28" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.62" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-rim-tl" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.55" stopColor="#ffd6dc" stopOpacity="0.4" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="lw-bloom-br" x1="1" y1="1" x2="0.1" y2="0.05">
            <stop offset="0" stopColor="#ffcfd8" stopOpacity="0.9" />
            <stop offset="0.5" stopColor="#ffe3e7" stopOpacity="0.55" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-blush-br" x1="1" y1="0.9" x2="0.15" y2="0">
            <stop offset="0" stopColor="#ffbcc8" stopOpacity="0.76" />
            <stop offset="0.55" stopColor="#ffdce1" stopOpacity="0.48" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-glass-br" x1="1" y1="1" x2="0.05" y2="0.05">
            <stop offset="0" stopColor="#ff4b5c" stopOpacity="0.6" />
            <stop offset="0.45" stopColor="#ff8f9a" stopOpacity="0.38" />
            <stop offset="0.82" stopColor="#ffd3d9" stopOpacity="0.15" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-main-br" x1="0.95" y1="1" x2="0.2" y2="0">
            <stop offset="0" stopColor="#ff4252" />
            <stop offset="0.26" stopColor="#fd1c30" />
            <stop offset="0.52" stopColor="#e1001c" />
            <stop offset="0.78" stopColor="#c00018" />
            <stop offset="1" stopColor="#ff3042" />
          </linearGradient>
          <linearGradient id="lw-bright-br" x1="1" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ff7c87" />
            <stop offset="0.32" stopColor="#ff2739" />
            <stop offset="0.68" stopColor="#ef001f" />
            <stop offset="1" stopColor="#ff5b68" />
          </linearGradient>
          <linearGradient id="lw-deep-br" x1="0.9" y1="1" x2="0.15" y2="0">
            <stop offset="0" stopColor="#7f000d" />
            <stop offset="0.38" stopColor="#a50012" />
            <stop offset="0.72" stopColor="#dc001b" />
            <stop offset="1" stopColor="#ff3d4d" />
          </linearGradient>
          <linearGradient id="lw-sheen-br" x1="1" y1="0" x2="0" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="0.28" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.62" stopColor="#ffffff" stopOpacity="0.45" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lw-rim-br" x1="1" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
            <stop offset="0.55" stopColor="#ffd6dc" stopOpacity="0.4" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Top-left cluster */}
        <g className="setup-wave-layer setup-wave-layer--b">
          <path
            d="M -80 -80 H 780 C 716 22 632 76 540 110 C 438 148 342 176 258 240 C 190 292 134 356 76 420 C 40 458 -6 486 -80 520 Z"
            fill="url(#lw-bloom-tl)"
          />
          <path
            d="M -60 -60 H 470 C 428 48 376 104 314 150 C 246 200 176 232 118 290 C 74 334 32 372 -60 418 Z"
            fill="url(#lw-blush-tl)"
          />
          <path
            d="M -40 -40 H 580 C 532 58 462 106 380 140 C 286 178 200 206 128 268 C 80 308 36 348 -40 394 Z"
            fill="url(#lw-glass-tl)"
          />
        </g>

        <g className="setup-wave-layer setup-wave-layer--a">
          <path
            d="M -40 -40 H 500 C 448 56 372 96 300 126 C 226 157 158 190 104 246 C 66 286 30 322 -40 366 Z"
            fill="url(#lw-main-tl)"
          />
          <path
            d="M -40 -40 H 650 C 602 30 530 66 446 90 C 362 114 286 130 218 168 C 172 194 128 230 88 274 C 104 212 146 160 206 122 C 256 90 316 64 370 24 C 392 8 404 -14 410 -40 Z"
            fill="url(#lw-bright-tl)"
          />
          <path
            d="M -10 112 C 68 88 138 60 212 34 C 280 10 340 -8 404 -26"
            fill="none"
            stroke="url(#lw-sheen-tl)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M -10 204 C 50 172 104 136 158 104 C 202 78 248 58 300 44"
            fill="none"
            stroke="url(#lw-sheen-tl)"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>

        <g className="setup-wave-layer setup-wave-layer--c">
          <path
            d="M -40 -40 H 268 C 240 38 196 88 140 132 C 92 170 38 206 -40 244 Z"
            fill="url(#lw-deep-tl)"
          />
          <path
            d="M 268 -8 C 240 38 196 88 140 132 C 92 170 38 206 -12 234"
            fill="none"
            stroke="url(#lw-rim-tl)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M 28 38 C 92 16 148 -2 206 -22"
            fill="none"
            stroke="url(#lw-sheen-tl)"
            strokeWidth="4.5"
            strokeLinecap="round"
            opacity="0.8"
          />
        </g>

        {/* Bottom-right cluster */}
        <g className="setup-wave-layer setup-wave-layer--b">
          <path
            d="M 1520 980 H 700 C 784 868 880 818 980 778 C 1082 738 1180 704 1262 630 C 1332 566 1396 500 1450 430 C 1474 398 1500 360 1520 330 Z"
            fill="url(#lw-bloom-br)"
          />
          <path
            d="M 1500 960 H 990 C 1046 860 1118 812 1200 776 C 1280 740 1354 704 1412 646 C 1446 612 1476 578 1500 540 Z"
            fill="url(#lw-blush-br)"
          />
          <path
            d="M 1480 940 H 880 C 942 846 1026 800 1118 764 C 1208 728 1282 690 1338 628 C 1376 584 1412 532 1456 456 L 1520 456 L 1520 940 Z"
            fill="url(#lw-glass-br)"
          />
        </g>

        <g className="setup-wave-layer setup-wave-layer--a">
          <path
            d="M 1480 940 H 1040 C 1082 856 1142 808 1214 768 C 1290 726 1352 686 1402 624 C 1432 588 1458 548 1480 504 Z"
            fill="url(#lw-main-br)"
          />
          <path
            d="M 1480 940 H 800 C 854 864 924 828 1008 804 C 1092 780 1168 762 1238 724 C 1286 698 1332 664 1372 620 C 1358 682 1316 734 1256 772 C 1206 804 1146 828 1092 868 C 1070 886 1054 910 1046 940 Z"
            fill="url(#lw-bright-br)"
          />
          <path
            d="M 1450 826 C 1372 846 1288 868 1188 898"
            fill="none"
            stroke="url(#lw-sheen-br)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d="M 1444 736 C 1382 758 1324 786 1270 820 C 1232 844 1192 872 1158 898"
            fill="none"
            stroke="url(#lw-sheen-br)"
            strokeWidth="2.6"
            strokeLinecap="round"
            opacity="0.85"
          />
        </g>

        <g className="setup-wave-layer setup-wave-layer--c">
          <path
            d="M 1480 940 H 1240 C 1272 862 1318 812 1370 770 C 1400 746 1432 724 1480 692 Z"
            fill="url(#lw-deep-br)"
          />
          <path
            d="M 1248 912 C 1278 844 1322 802 1374 762 C 1406 736 1446 714 1488 694"
            fill="none"
            stroke="url(#lw-rim-br)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M 1462 866 C 1402 880 1346 892 1286 912"
            fill="none"
            stroke="url(#lw-sheen-br)"
            strokeWidth="4.5"
            strokeLinecap="round"
            opacity="0.8"
          />
        </g>
      </svg>
    </div>
  );
}
