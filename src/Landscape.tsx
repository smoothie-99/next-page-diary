// Decorative landscape shared by the calendar and each plan's masthead.
export default function Landscape() {
  return (
    <svg
      aria-hidden="true"
      className="landscape"
      viewBox="0 0 860 230"
      preserveAspectRatio="xMaxYMax meet"
    >
      <defs>
        <linearGradient id="sunset" x2="0" y2="1">
          <stop stopColor="#dbe5db" />
          <stop offset=".72" stopColor="#fae7c7" />
        </linearGradient>
        <linearGradient id="field">
          <stop stopColor="#dfd69b" />
          <stop offset="1" stopColor="#92aa72" />
        </linearGradient>
        <filter id="grain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency=".65"
            numOctaves="3"
            stitchTiles="stitch"
          />
        </filter>
        <g id="pine">
          <path d="M0 0v-57" stroke="#354b3c" strokeWidth="2" />
          <path
            d="M0-80Q-4-53-12-42L-8-43-17-26-11-28-22-8Q0-3 21-10L11-29 16-26 7-46 11-44Z"
            fill="currentColor"
          />
          <path
            d="M0-70L-2-14M0-47l-6 8m6 7 8 9"
            fill="none"
            stroke="#e7dfb0"
            opacity=".4"
          />
        </g>
        <g id="tree">
          <path
            fill="currentColor"
            d="M-18-24C-36-26-31-47-25-52-30-72-14-85-5-80 7-95 23-74 22-60 33-47 27-21 13-21Q-1-15-18-24Z"
          />
          <path
            d="M0 0l-2-64m1 33-14-17m14 9L9-55"
            stroke="#253d33"
            strokeWidth="2"
            fill="none"
          />
        </g>
      </defs>
      <rect width="860" height="230" fill="url(#sunset)" />
      <circle cx="530" cy="84" r="40" fill="#efaf69" />
      <g fill="#fffbeb" opacity=".85">
        <path d="M234 80q28-8 44-7 18-21 39-7 21 0 32 10l49 4zM629 50q20-7 34-5 17-12 37-5l42 10zM420 101l76-8 68 8z" />
      </g>
      <path
        d="M0 99L119 34l83 64 68-23 94 47 55-19 30 11 111-33 60 23 93-45 44 8 103-42v205H0Z"
        fill="#becbb7"
      />
      <path
        d="M0 88Q109 34 264 102T510 123Q607 77 741 127L860 66V230H0Z"
        fill="#90ad99"
      />
      <path
        d="M0 127Q125 86 315 134T606 129Q783 82 860 103V230H0Z"
        fill="#638d7d"
      />
      <path d="M0 161Q126 139 316 150T638 146L520 206H0Z" fill="#dbded0" />
      <path
        d="M264 156h144m-66 10h134m-55-7h80"
        stroke="#fff7de"
        strokeWidth="2"
      />
      {[...Array(24)].map((_, i) => (
        <use
          key={i}
          href="#pine"
          transform={`translate(${562 + i * 14} ${152 - 1.4 * i + Math.cos(i) * 4}) scale(${0.32 + (i % 5) * 0.09})`}
          color={i % 3 ? "#446c59" : "#58816d"}
        />
      ))}
      <path d="M170 230Q394 158 602 143T860 107V230Z" fill="url(#field)" />
      <g transform="translate(550 116)">
        <path fill="#f6e5c1" d="M0 8l20-19 24 20v24H0Z" />
        <path fill="#d8bb88" d="M42 9h41v24H42z" />
        <path fill="#934f39" d="M-5 10l24-25h46l23 25H39L19-9 1 10Z" />
        <path fill="#784531" d="M51-21h8v13h-8z" />
        <path
          fill="#345145"
          d="M15 17h10v16H15zM53 16h7v8h-7zM67 16h7v8h-7zM16 3h6v6h-6z"
        />
      </g>
      <use
        href="#tree"
        transform="translate(652 146) scale(.75)"
        color="#9f9f55"
      />
      <use
        href="#pine"
        transform="translate(686 144) scale(1.15)"
        color="#355d49"
      />
      <use
        href="#pine"
        transform="translate(710 140) scale(.85)"
        color="#507357"
      />
      <path
        fill="#f4e4bb"
        d="M570 148C527 170 664 168 547 197L473 230H372C492 188 647 179 569 163Q549 155 570 148Z"
      />
      <path d="M0 130Q221 131 513 230H0Z" fill="#89a573" />
      <path d="M0 148Q249 146 450 230H0Z" fill="#527b5e" />
      <path d="M500 230Q697 140 860 143V230Z" fill="#4c7860" />
      <use
        href="#tree"
        transform="translate(791 180) scale(1.42)"
        color="#335c49"
      />
      <use
        href="#tree"
        transform="translate(843 169) scale(1.96)"
        color="#254e43"
      />
      <path d="M630 230Q748 173 860 175v55Z" fill="#234d3f" />
      <g fill="none" stroke="#35594c" strokeWidth="2.5" strokeLinecap="round">
        <path d="M386 46q8 0 12 6 4-8 12-9m14-14q6 1 8 5 4-6 10-6m-4 36q6 0 9 4 2-5 7-6" />
      </g>
      {[...Array(60)].map((_, i) => (
        <circle
          key={i}
          cx={
            i % 2 ? 750 + 105 * Math.sin(i * 41) : 233 + 106 * Math.sin(i * 31)
          }
          cy={229 - (i % 24)}
          r={(i % 3) + 1}
          fill={i % 3 ? "#ffdc89" : "#fff0cf"}
        />
      ))}
      <rect
        width="860"
        height="230"
        opacity=".16"
        filter="url(#grain)"
        style={{ mixBlendMode: "multiply" }}
      />
    </svg>
  );
}
