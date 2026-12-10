'use client';
import { useState } from 'react';

export default function AgentMcpAnimation() {
  const [boosted, setBoosted] = useState(false);

  const handleClick = () => {
    setBoosted(true);
    setTimeout(() => setBoosted(false), 900);
  };

  return (
    <div
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && handleClick()}
      aria-label="Interactive AI Agent to NanoAPI Gateway MCP USDC payment flow"
      className="relative w-full select-none cursor-pointer group"
    >
      <svg
        viewBox="0 0 640 360"
        className={`w-full h-auto transition-transform duration-300 ${boosted ? 'scale-[1.02]' : 'group-hover:scale-[1.01]'}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Subtle organic cream blob behind characters */}
        <path
          d="M65 245 C40 165, 110 80, 220 90 C310 98, 345 55, 445 65 C555 75, 605 155, 575 245 C548 320, 100 325, 65 245 Z"
          fill="#F3EDE0"
        />

        {/* Desk / Counter on Right */}
        <path d="M350 250 L605 282 L605 322 L350 286 Z" fill="#D9CEB8" stroke="#2D3E4E" strokeWidth="3" strokeLinejoin="round" />
        <path d="M350 250 L395 232 L615 260 L605 282 Z" fill="#EAE1CE" stroke="#2D3E4E" strokeWidth="3" strokeLinejoin="round" />

        {/* Queued AI Agents (Back 2) */}
        {[
          { x: 65, scale: 0.78, delay: '0s' },
          { x: 145, scale: 0.86, delay: '0.4s' },
        ].map((bot, idx) => (
          <g
            key={idx}
            transform={`translate(${bot.x}, ${275 - 190 * bot.scale}) scale(${bot.scale})`}
            style={{ animation: `botBob 2.8s ease-in-out ${bot.delay} infinite` }}
          >
            {/* Antenna */}
            <line x1="55" y1="12" x2="46" y2="-4" stroke="#2D3E4E" strokeWidth="3" strokeLinecap="round" />
            <circle cx="45" cy="-6" r="4.5" fill="#2D3E4E" />
            {/* Head */}
            <rect x="20" y="10" width="70" height="58" rx="26" fill="#FFFDF8" stroke="#2D3E4E" strokeWidth="3" />
            {/* Ear muffs */}
            <rect x="13" y="28" width="9" height="22" rx="4" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
            <rect x="88" y="28" width="9" height="22" rx="4" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
            {/* Visor */}
            <rect x="30" y="25" width="50" height="28" rx="12" fill="#243442" />
            <ellipse cx="45" cy="39" rx="4.5" ry="6.5" fill="#FFFDF8" />
            <ellipse cx="65" cy="39" rx="4.5" ry="6.5" fill="#FFFDF8" />
            {/* Body */}
            <rect x="25" y="72" width="60" height="68" rx="14" fill="#FFFDF8" stroke="#2D3E4E" strokeWidth="3" />
            <text x="55" y="100" textAnchor="middle" fill="#243442" fontSize="15" fontWeight="800" fontFamily="system-ui, sans-serif">
              AI
            </text>
            <text x="55" y="114" textAnchor="middle" fill="#243442" fontSize="9.5" fontWeight="700" fontFamily="system-ui, sans-serif">
              AGENT
            </text>
            {/* Arms */}
            <path d="M25 84 C10 92, 12 120, 26 122" stroke="#2D3E4E" strokeWidth="10" strokeLinecap="round" fill="none" />
            <path d="M25 84 C10 92, 12 120, 26 122" stroke="#647B8C" strokeWidth="5" strokeLinecap="round" fill="none" />
            {/* Legs */}
            <rect x="34" y="140" width="14" height="40" rx="6" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
            <rect x="62" y="140" width="14" height="40" rx="6" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
            {/* Held USDC Coin */}
            <circle cx="80" cy="122" r="20" fill="#2775CA" stroke="#2D3E4E" strokeWidth="2.5" />
            <circle cx="80" cy="122" r="15" fill="none" stroke="#93C5FD" strokeWidth="1.5" />
            <text x="80" y="124" textAnchor="middle" fill="#FFFFFF" fontSize="13" fontWeight="800" fontFamily="system-ui, sans-serif">
              $
            </text>
            <text x="80" y="134" textAnchor="middle" fill="#DBEAFE" fontSize="6" fontWeight="700" fontFamily="system-ui, sans-serif">
              USDC
            </text>
          </g>
        ))}

        {/* Lead AI Agent (Paying) */}
        <g transform="translate(235, 78)" style={{ animation: 'botBob 2.6s ease-in-out 0.2s infinite' }}>
          <line x1="65" y1="10" x2="54" y2="-8" stroke="#2D3E4E" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="53" cy="-10" r="5" fill="#2D3E4E" />
          <rect x="24" y="10" width="80" height="66" rx="30" fill="#FFFDF8" stroke="#2D3E4E" strokeWidth="3.2" />
          <rect x="16" y="30" width="10" height="25" rx="5" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
          <rect x="102" y="30" width="10" height="25" rx="5" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
          <rect x="36" y="27" width="56" height="32" rx="14" fill="#243442" />
          <ellipse cx="53" cy="43" rx="5" ry="7.5" fill="#FFFDF8" />
          <ellipse cx="75" cy="43" rx="5" ry="7.5" fill="#FFFDF8" />
          <rect x="30" y="80" width="68" height="78" rx="16" fill="#FFFDF8" stroke="#2D3E4E" strokeWidth="3.2" />
          <text x="64" y="114" textAnchor="middle" fill="#243442" fontSize="18" fontWeight="800" fontFamily="system-ui, sans-serif">
            AI
          </text>
          <text x="64" y="130" textAnchor="middle" fill="#243442" fontSize="11" fontWeight="700" fontFamily="system-ui, sans-serif">
            AGENT
          </text>
          {/* Extended paying arm */}
          <path d="M96 94 C116 98, 126 104, 138 100" stroke="#2D3E4E" strokeWidth="12" strokeLinecap="round" fill="none" />
          <path d="M96 94 C116 98, 126 104, 138 100" stroke="#647B8C" strokeWidth="6" strokeLinecap="round" fill="none" />
          {/* Receiving hand */}
          <path d="M94 128 C116 134, 126 132, 138 128" stroke="#2D3E4E" strokeWidth="11" strokeLinecap="round" fill="none" />
          <path d="M94 128 C116 134, 126 132, 138 128" stroke="#647B8C" strokeWidth="5.5" strokeLinecap="round" fill="none" />
          {/* Legs */}
          <rect x="40" y="158" width="16" height="44" rx="7" fill="#647B8C" stroke="#2D3E4E" strokeWidth="3" />
          <rect x="72" y="158" width="16" height="44" rx="7" fill="#647B8C" stroke="#2D3E4E" strokeWidth="3" />
        </g>

        {/* NAG / MCP Server Robot (Right) */}
        <g transform="translate(475, 76)" style={{ animation: 'botBob 2.6s ease-in-out 0.6s infinite' }}>
          <line x1="78" y1="10" x2="90" y2="-8" stroke="#2D3E4E" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="91" cy="-10" r="5" fill="#2D3E4E" />
          <rect x="16" y="10" width="84" height="68" rx="30" fill="#FFFDF8" stroke="#2D3E4E" strokeWidth="3.2" />
          {/* NAG label on forehead */}
          <text x="58" y="28" textAnchor="middle" fill="#243442" fontSize="13" fontWeight="900" fontFamily="system-ui, sans-serif">
            NAG
          </text>
          <rect x="8" y="32" width="10" height="25" rx="5" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
          <rect x="98" y="32" width="10" height="25" rx="5" fill="#647B8C" stroke="#2D3E4E" strokeWidth="2.5" />
          <rect x="28" y="34" width="60" height="32" rx="14" fill="#243442" />
          <ellipse cx="46" cy="50" rx="5" ry="7.5" fill="#FFFDF8" />
          <ellipse cx="70" cy="50" rx="5" ry="7.5" fill="#FFFDF8" />
          <rect x="22" y="82" width="72" height="78" rx="16" fill="#FFFDF8" stroke="#2D3E4E" strokeWidth="3.2" />
          <text x="58" y="120" textAnchor="middle" fill="#243442" fontSize="18" fontWeight="900" fontFamily="system-ui, sans-serif">
            MCP
          </text>
          {/* Arm reaching for coin / delivering data */}
          <path d="M22 96 C4 102, -8 106, -24 102" stroke="#2D3E4E" strokeWidth="12" strokeLinecap="round" fill="none" />
          <path d="M22 96 C4 102, -8 106, -24 102" stroke="#647B8C" strokeWidth="6" strokeLinecap="round" fill="none" />
        </g>

        {/* Animated USDC Coin flying from AI Agent -> NAG MCP */}
        <g style={{ animation: `coinTransfer ${boosted ? '1.4s' : '3.2s'} ease-in-out infinite` }}>
          <circle cx="385" cy="175" r="22" fill="#2775CA" stroke="#2D3E4E" strokeWidth="2.5" />
          <circle cx="385" cy="175" r="16.5" fill="none" stroke="#93C5FD" strokeWidth="1.5" />
          <text x="385" y="177" textAnchor="middle" fill="#FFFFFF" fontSize="15" fontWeight="800" fontFamily="system-ui, sans-serif">
            $
          </text>
          <text x="385" y="188" textAnchor="middle" fill="#DBEAFE" fontSize="6.5" fontWeight="700" fontFamily="system-ui, sans-serif">
            USDC
          </text>
        </g>

        {/* Animated Glowing DATA Cube flying from NAG MCP -> AI Agent */}
        <g style={{ animation: `dataTransfer ${boosted ? '1.4s' : '3.2s'} ease-in-out infinite` }}>
          <rect
            x="405"
            y="206"
            width="46"
            height="42"
            rx="6"
            fill="#06B6D4"
            stroke="#0E7490"
            strokeWidth="2.5"
            filter="drop-shadow(0 0 10px rgba(6,182,212,0.55))"
          />
          <text x="428" y="222" textAnchor="middle" fill="#ECFEFF" fontSize="7" fontFamily="monospace" fontWeight="700">
            101011
          </text>
          <text x="428" y="233" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900" fontFamily="system-ui, sans-serif">
            DATA
          </text>
          <text x="428" y="242" textAnchor="middle" fill="#ECFEFF" fontSize="6.5" fontFamily="monospace" fontWeight="700">
            010010
          </text>
        </g>
      </svg>

      {/* Subtle status pill below */}
      <div className="mt-2 flex items-center justify-between px-2 text-[11px] font-mono text-slate-500">
        <span>{boosted ? '⚡ Settled $0.001 USDC → Real-Time Data Delivered' : 'Click agents to trigger x402 settlement pulse'}</span>
        <span className="text-cyan-400 font-semibold">MCP • x402 V2</span>
      </div>

      <style>{`
        @keyframes botBob {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-4px); }
        }
        @keyframes coinTransfer {
          0% { transform: translate(-22px, 4px) scale(0.95); opacity: 0.9; }
          45% { transform: translate(42px, -6px) scale(1.06); opacity: 1; }
          60% { transform: translate(52px, -2px) scale(0.85); opacity: 0; }
          100% { transform: translate(-22px, 4px) scale(0.95); opacity: 0; }
        }
        @keyframes dataTransfer {
          0%, 42% { transform: translate(28px, 0px) scale(0.85); opacity: 0; }
          58% { transform: translate(12px, -4px) scale(1.05); opacity: 1; }
          90% { transform: translate(-45px, 2px) scale(1); opacity: 1; }
          100% { transform: translate(-50px, 4px) scale(0.9); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
