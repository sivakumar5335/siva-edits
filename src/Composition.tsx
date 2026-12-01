import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig, Easing, random } from "remotion";

// ============== JUNGLE ENVIRONMENT COMPONENTS ==============

// Sunlight rays through canopy
const SunRay: React.FC<{ id: number; frame: number }> = ({ id, frame }) => {
  const x = 200 + random(`ray-x-${id}`) * 1500;
  const angle = -20 + random(`ray-angle-${id}`) * 40;
  const opacity = 0.05 + Math.sin(frame * 0.02 + id) * 0.02;
  const width = 30 + random(`ray-width-${id}`) * 50;

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: -100,
        width: `${width}px`,
        height: "1200px",
        background: `linear-gradient(to bottom, rgba(255, 250, 200, ${opacity}), transparent)`,
        transform: `rotate(${angle}deg)`,
        transformOrigin: "top center",
      }}
    />
  );
};

// Floating particles/dust
const Particle: React.FC<{ id: number; frame: number }> = ({ id, frame }) => {
  const startX = random(`particle-x-${id}`) * 100;
  const startY = random(`particle-y-${id}`) * 100;
  const floatX = Math.sin(frame * 0.03 + id * 2) * 20;
  const floatY = Math.cos(frame * 0.02 + id) * 15;
  const opacity = 0.3 + Math.sin(frame * 0.05 + id) * 0.2;
  const size = 2 + random(`particle-size-${id}`) * 3;

  return (
    <div
      style={{
        position: "absolute",
        left: `${startX}%`,
        top: `${startY}%`,
        transform: `translate(${floatX}px, ${floatY}px)`,
        width: size,
        height: size,
        borderRadius: "50%",
        background: `rgba(255, 255, 200, ${opacity})`,
        boxShadow: `0 0 ${size * 2}px rgba(255, 255, 150, ${opacity * 0.5})`,
      }}
    />
  );
};

// Jungle tree with vines
const JungleTree: React.FC<{ x: number; height: number; frame: number; variant?: number }> = ({
  x, height: h, frame, variant = 0
}) => {
  const sway = Math.sin(frame * 0.03 + variant) * 2;
  const leafSway = Math.sin(frame * 0.05 + variant) * 3;

  return (
    <g transform={`translate(${x}, 0)`}>
      {/* Trunk */}
      <path
        d={`M -15 900 Q -10 ${900 - h * 0.3} -8 ${900 - h * 0.6} L -5 ${900 - h} L 5 ${900 - h} L 8 ${900 - h * 0.6} Q 10 ${900 - h * 0.3} 15 900 Z`}
        fill="#3d2914"
      />
      {/* Bark texture */}
      <path d={`M -8 ${900 - h * 0.2} Q -5 ${900 - h * 0.25} -3 ${900 - h * 0.15}`} stroke="#2a1a0a" strokeWidth="2" fill="none" />
      <path d={`M 3 ${900 - h * 0.4} Q 6 ${900 - h * 0.45} 8 ${900 - h * 0.35}`} stroke="#2a1a0a" strokeWidth="2" fill="none" />

      {/* Foliage layers */}
      <g transform={`rotate(${sway}, 0, ${900 - h})`}>
        <ellipse cx={leafSway} cy={900 - h - 40} rx="60" ry="45" fill="#1a4d1a" />
        <ellipse cx={-20 + leafSway * 0.7} cy={900 - h - 70} rx="50" ry="35" fill="#226622" />
        <ellipse cx={25 + leafSway * 0.5} cy={900 - h - 55} rx="45" ry="30" fill="#1f5c1f" />
        <ellipse cx={leafSway * 0.3} cy={900 - h - 95} rx="35" ry="25" fill="#2a7a2a" />
      </g>

      {/* Vines */}
      <path
        d={`M ${-5 + leafSway * 0.2} ${900 - h - 30} Q ${-30 + leafSway} ${900 - h + 50} ${-20 + leafSway * 0.5} ${900 - h + 150}`}
        stroke="#2d5a1d" strokeWidth="3" fill="none"
      />
      <path
        d={`M ${10 + leafSway * 0.3} ${900 - h - 20} Q ${40 - leafSway * 0.5} ${900 - h + 80} ${25 - leafSway * 0.3} ${900 - h + 180}`}
        stroke="#3a6b2a" strokeWidth="2" fill="none"
      />
    </g>
  );
};

// Fern plant
const Fern: React.FC<{ x: number; y: number; scale?: number; frame: number }> = ({ x, y, scale = 1, frame }) => {
  const sway = Math.sin(frame * 0.04) * 5;

  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      {[-40, -25, -10, 10, 25, 40].map((angle, i) => (
        <path
          key={i}
          d={`M 0 0 Q ${angle + sway * (i % 2 ? 1 : -1)} -30 ${angle * 1.5 + sway} -60`}
          stroke="#2d6b1d"
          strokeWidth="3"
          fill="none"
        />
      ))}
      {/* Fern leaves */}
      {[-35, -15, 15, 35].map((angle, i) => (
        <ellipse
          key={`leaf-${i}`}
          cx={angle + sway * 0.5}
          cy={-45}
          rx="8"
          ry="15"
          fill="#3a8a2a"
          transform={`rotate(${angle * 0.5}, ${angle}, -45)`}
        />
      ))}
    </g>
  );
};

// Bush
const Bush: React.FC<{ x: number; y: number; size?: number; frame: number }> = ({ x, y, size = 1, frame }) => {
  const wobble = Math.sin(frame * 0.03) * 2;

  return (
    <g transform={`translate(${x}, ${y}) scale(${size})`}>
      <ellipse cx={wobble} cy="0" rx="50" ry="35" fill="#1f5a1f" />
      <ellipse cx={-25 + wobble * 0.5} cy="-15" rx="35" ry="25" fill="#2a6a2a" />
      <ellipse cx={30 - wobble * 0.5} cy="-10" rx="30" ry="22" fill="#257525" />
      <ellipse cx={wobble * 0.3} cy="-25" rx="25" ry="18" fill="#308030" />
    </g>
  );
};

// Stream/water
const Stream: React.FC<{ frame: number }> = ({ frame }) => {
  const flowOffset = (frame * 2) % 100;

  return (
    <g>
      {/* Stream bed */}
      <path
        d="M 0 820 Q 300 800 500 830 Q 700 860 900 840 Q 1100 820 1300 850 Q 1500 880 1700 860 L 1920 870 L 1920 920 L 0 920 Z"
        fill="#1a3d4d"
      />
      {/* Water surface */}
      <path
        d="M 0 825 Q 300 805 500 835 Q 700 865 900 845 Q 1100 825 1300 855 Q 1500 885 1700 865 L 1920 875 L 1920 900 L 0 900 Z"
        fill="#2a5a6a"
      />
      {/* Ripples */}
      {[0, 200, 450, 700, 950, 1200, 1500].map((x, i) => (
        <ellipse
          key={i}
          cx={x + (flowOffset * (i % 2 ? 1 : -1)) % 50}
          cy={835 + Math.sin(i) * 15}
          rx={15 + Math.sin(frame * 0.1 + i) * 5}
          ry={3}
          fill="rgba(150, 200, 220, 0.3)"
        />
      ))}
      {/* Reflections */}
      <rect x="0" y="825" width="1920" height="75" fill="rgba(100, 180, 200, 0.1)" />
    </g>
  );
};

// Rocks
const Rock: React.FC<{ x: number; y: number; size?: number }> = ({ x, y, size = 1 }) => (
  <g transform={`translate(${x}, ${y}) scale(${size})`}>
    <path d="M -30 0 L -25 -25 L 0 -35 L 30 -20 L 25 0 Z" fill="#4a4a4a" />
    <path d="M -20 -5 L -15 -20 L 5 -25" stroke="#5a5a5a" strokeWidth="2" fill="none" />
  </g>
);

// ============== CHARACTER COMPONENTS ==============

// Man character - Bearded man in dark suit
const Man: React.FC<{
  x: number;
  y: number;
  frame: number;
  scale?: number;
  state?: 'walking' | 'searching' | 'worried' | 'reaching' | 'happy';
  facing?: 'left' | 'right';
}> = ({ x, y, frame, scale = 1, state = 'walking', facing = 'right' }) => {
  const walkCycle = frame * 0.15;
  const bobY = state === 'walking' ? Math.sin(walkCycle) * 4 : 0;
  const legSwing = state === 'walking' ? Math.sin(walkCycle) * 18 : 0;
  const armSwing = state === 'walking' ? Math.sin(walkCycle) * 15 : 0;
  const breathe = Math.sin(frame * 0.08) * 2;

  const scaleX = facing === 'left' ? -1 : 1;

  // Arm positions based on state
  let leftArmAngle = armSwing;
  let rightArmAngle = -armSwing;
  if (state === 'searching') {
    leftArmAngle = -30 + Math.sin(frame * 0.1) * 10;
    rightArmAngle = 45;
  } else if (state === 'reaching') {
    leftArmAngle = -60;
    rightArmAngle = -70;
  } else if (state === 'happy') {
    leftArmAngle = -45 + Math.sin(frame * 0.2) * 15;
    rightArmAngle = -45 - Math.sin(frame * 0.2) * 15;
  }

  return (
    <g transform={`translate(${x}, ${y + bobY}) scale(${scale * scaleX}, ${scale})`}>
      {/* Shadow */}
      <ellipse cx="0" cy="165" rx="30" ry="10" fill="rgba(0,0,0,0.3)" />

      {/* Left leg - Dark suit pants */}
      <g transform={`rotate(${legSwing}, 0, 90)`}>
        <rect x="-14" y="90" width="12" height="60" rx="5" fill="#2a2a35" />
        <rect x="-15" y="140" width="14" height="22" rx="4" fill="#1a1a1a" /> {/* Black dress shoes */}
      </g>

      {/* Right leg - Dark suit pants */}
      <g transform={`rotate(${-legSwing}, 0, 90)`}>
        <rect x="2" y="90" width="12" height="60" rx="5" fill="#2a2a35" />
        <rect x="1" y="140" width="14" height="22" rx="4" fill="#1a1a1a" />
      </g>

      {/* Body - Dark charcoal suit jacket */}
      <path
        d={`M -24 25 Q -30 55 -27 90 L 27 90 Q 30 55 24 25 Z`}
        fill="#2d2d38"
      />
      {/* Suit jacket lapels */}
      <path d="M -8 25 L -18 45 L -12 48 L -5 30 Z" fill="#252530" />
      <path d="M 8 25 L 18 45 L 12 48 L 5 30 Z" fill="#252530" />

      {/* White dress shirt visible */}
      <path d="M -8 25 L -5 55 L 5 55 L 8 25 Z" fill="#f0f0f5" />

      {/* Striped tie */}
      <path d="M -3 28 L -4 70 L 0 75 L 4 70 L 3 28 Z" fill="#3a2030" />
      {/* Tie stripes */}
      <path d="M -2 35 L 2 35" stroke="#6a4050" strokeWidth="2" />
      <path d="M -2 42 L 2 42" stroke="#6a4050" strokeWidth="2" />
      <path d="M -2 49 L 2 49" stroke="#6a4050" strokeWidth="2" />
      <path d="M -2 56 L 2 56" stroke="#6a4050" strokeWidth="2" />
      <path d="M -2 63 L 2 63" stroke="#6a4050" strokeWidth="2" />

      {/* Tie knot */}
      <path d="M -4 26 L 0 30 L 4 26 L 3 24 L 0 26 L -3 24 Z" fill="#3a2030" />

      {/* Suit jacket buttons */}
      <circle cx="-10" cy="55" r="2" fill="#1a1a20" />
      <circle cx="-10" cy="70" r="2" fill="#1a1a20" />

      {/* Belt with silver buckle */}
      <rect x="-27" y="85" width="54" height="6" fill="#1a1a1a" />
      <rect x="-5" y="84" width="10" height="8" rx="1" fill="#888890" />

      {/* Arms - Suit jacket sleeves */}
      <g transform={`rotate(${leftArmAngle}, -20, 30)`}>
        <rect x="-34" y="25" width="14" height="45" rx="6" fill="#2d2d38" />
        {/* White shirt cuff */}
        <rect x="-34" y="65" width="14" height="5" fill="#f0f0f5" />
        <ellipse cx="-27" cy="74" rx="7" ry="6" fill="#ddb896" /> {/* Hand */}
      </g>
      <g transform={`rotate(${rightArmAngle}, 20, 30)`}>
        <rect x="20" y="25" width="14" height="45" rx="6" fill="#2d2d38" />
        {/* White shirt cuff */}
        <rect x="20" y="65" width="14" height="5" fill="#f0f0f5" />
        <ellipse cx="27" cy="74" rx="7" ry="6" fill="#ddb896" />
      </g>

      {/* Neck with shirt collar */}
      <rect x="-7" y="10" width="14" height="18" fill="#ddb896" />
      {/* Shirt collar */}
      <path d="M -12 22 L -8 28 L -4 22" fill="#f0f0f5" />
      <path d="M 12 22 L 8 28 L 4 22" fill="#f0f0f5" />

      {/* Head - slightly more defined jaw */}
      <ellipse cx="0" cy="-8" rx="20" ry="24" fill="#ddb896" />

      {/* Styled brown hair - swept to the side */}
      <path
        d="M -18 -20 Q -20 -38 -8 -42 Q 5 -45 15 -40 Q 22 -35 20 -25
           Q 18 -30 10 -32 Q 0 -34 -8 -32 Q -15 -30 -18 -25 Z"
        fill="#5a3a28"
      />
      {/* Hair highlights and texture */}
      <path d="M -12 -35 Q -5 -38 5 -36" stroke="#6b4a35" strokeWidth="2" fill="none" />
      <path d="M -8 -32 Q 0 -35 10 -33" stroke="#4a2a18" strokeWidth="1.5" fill="none" />
      <path d="M 8 -30 Q 15 -32 18 -28" stroke="#6b4a35" strokeWidth="2" fill="none" />
      {/* Side hair */}
      <path d="M -19 -18 Q -20 -10 -19 -2" stroke="#4a2a18" strokeWidth="4" fill="none" />
      <path d="M 19 -18 Q 20 -10 19 -2" stroke="#4a2a18" strokeWidth="4" fill="none" />

      {/* Full beard */}
      <path
        d="M -16 5 Q -18 8 -17 15 Q -15 25 -8 30 Q 0 34 8 30 Q 15 25 17 15 Q 18 8 16 5
           Q 14 8 10 10 Q 5 12 0 12 Q -5 12 -10 10 Q -14 8 -16 5"
        fill="#3a2518"
      />
      {/* Beard texture */}
      <path d="M -12 12 Q -10 18 -8 24" stroke="#2a1508" strokeWidth="1" fill="none" />
      <path d="M -6 14 Q -4 22 -2 28" stroke="#2a1508" strokeWidth="1" fill="none" />
      <path d="M 2 14 Q 4 22 6 28" stroke="#2a1508" strokeWidth="1" fill="none" />
      <path d="M 10 12 Q 10 18 8 24" stroke="#2a1508" strokeWidth="1" fill="none" />
      {/* Mustache */}
      <path
        d="M -10 3 Q -5 6 0 5 Q 5 6 10 3 Q 8 8 0 9 Q -8 8 -10 3"
        fill="#3a2518"
      />

      {/* Sideburns connecting to beard */}
      <rect x="-20" y="-5" width="4" height="12" rx="2" fill="#3a2518" />
      <rect x="16" y="-5" width="4" height="12" rx="2" fill="#3a2518" />

      {/* Face - Eyes */}
      <ellipse cx="-7" cy="-8" rx="3.5" ry="2.5" fill="#2a2520" />
      <ellipse cx="7" cy="-8" rx="3.5" ry="2.5" fill="#2a2520" />
      {/* Eye highlights */}
      <circle cx="-6" cy="-9" r="1" fill="rgba(255,255,255,0.3)" />
      <circle cx="8" cy="-9" r="1" fill="rgba(255,255,255,0.3)" />

      {/* Strong eyebrows */}
      {state === 'worried' && (
        <>
          <path d="M -12 -15 Q -7 -12 -2 -14" stroke="#3a2518" strokeWidth="2.5" fill="none" />
          <path d="M 2 -14 Q 7 -12 12 -15" stroke="#3a2518" strokeWidth="2.5" fill="none" />
        </>
      )}
      {state === 'happy' && (
        <>
          <path d="M -12 -14 Q -7 -16 -2 -14" stroke="#3a2518" strokeWidth="2.5" fill="none" />
          <path d="M 2 -14 Q 7 -16 12 -14" stroke="#3a2518" strokeWidth="2.5" fill="none" />
        </>
      )}
      {(state === 'walking' || state === 'searching' || state === 'reaching') && (
        <>
          <path d="M -12 -14 Q -7 -15 -2 -14" stroke="#3a2518" strokeWidth="2.5" fill="none" />
          <path d="M 2 -14 Q 7 -15 12 -14" stroke="#3a2518" strokeWidth="2.5" fill="none" />
        </>
      )}

      {/* Nose - more defined */}
      <path d="M 0 -5 L -2 2 L 0 3 L 2 2 L 0 -5" fill="#c4a080" />

      {/* Mouth hidden in beard - just a hint */}
      {state === 'happy' && (
        <path d="M -4 6 Q 0 10 4 6" stroke="#2a1508" strokeWidth="1.5" fill="none" />
      )}

      {/* Sweat drops when worried or searching */}
      {(state === 'worried' || state === 'searching') && (
        <>
          <path d={`M 22 ${-12 + (frame % 20) * 0.5} Q 24 ${-7 + (frame % 20) * 0.5} 22 ${-2 + (frame % 20) * 0.5}`}
            fill="rgba(150, 200, 230, 0.6)" />
        </>
      )}
    </g>
  );
};

// Dog character
const Dog: React.FC<{
  x: number;
  y: number;
  frame: number;
  scale?: number;
  state?: 'normal' | 'scared' | 'happy' | 'trapped';
  facing?: 'left' | 'right';
}> = ({ x, y, frame, scale = 1, state = 'normal', facing = 'right' }) => {
  const tailWag = state === 'happy' ? Math.sin(frame * 0.4) * 30 : Math.sin(frame * 0.1) * 5;
  const bodyBob = state === 'happy' ? Math.sin(frame * 0.2) * 3 : 0;
  const shake = state === 'scared' ? Math.sin(frame * 0.5) * 3 : 0;
  const scaleX = facing === 'left' ? -1 : 1;

  return (
    <g transform={`translate(${x + shake}, ${y + bodyBob}) scale(${scale * scaleX}, ${scale})`}>
      {/* Shadow */}
      <ellipse cx="0" cy="55" rx="35" ry="8" fill="rgba(0,0,0,0.25)" />

      {/* Tail */}
      <g transform={`rotate(${tailWag}, -35, 20)`}>
        <path d="M -35 20 Q -55 10 -60 -10" stroke="#c4a060" strokeWidth="8" strokeLinecap="round" fill="none" />
      </g>

      {/* Back legs */}
      <rect x="-30" y="30" width="12" height="25" rx="5" fill="#d4b070" />
      <rect x="-25" y="25" width="12" height="25" rx="5" fill="#c4a060" />

      {/* Body */}
      <ellipse cx="0" cy="20" rx="40" ry="25" fill="#d4b070" />

      {/* Front legs */}
      <rect x="20" y="30" width="10" height="25" rx="4" fill="#c4a060" />
      <rect x="30" y="30" width="10" height="25" rx="4" fill="#d4b070" />

      {/* Collar */}
      <rect x="30" y="5" width="15" height="8" rx="3" fill="#cc3333" />
      <circle cx="45" cy="9" r="3" fill="#ffcc00" />

      {/* Head */}
      <ellipse cx="50" cy="0" rx="22" ry="20" fill="#d4b070" />

      {/* Snout */}
      <ellipse cx="68" cy="5" rx="12" ry="10" fill="#c4a060" />
      <ellipse cx="75" cy="3" rx="5" ry="4" fill="#2a2a2a" />

      {/* Ears */}
      {state === 'scared' ? (
        <>
          <ellipse cx="35" cy="-15" rx="8" ry="15" fill="#b08050" transform="rotate(-30, 35, -15)" />
          <ellipse cx="55" cy="-18" rx="8" ry="15" fill="#b08050" transform="rotate(30, 55, -18)" />
        </>
      ) : (
        <>
          <ellipse cx="30" cy="-8" rx="8" ry="18" fill="#b08050" transform="rotate(-50, 30, -8)" />
          <ellipse cx="50" cy="-15" rx="8" ry="18" fill="#b08050" transform="rotate(-20, 50, -15)" />
        </>
      )}

      {/* Eyes */}
      {state === 'scared' ? (
        <>
          <ellipse cx="45" cy="-5" rx="5" ry="6" fill="white" />
          <ellipse cx="58" cy="-5" rx="5" ry="6" fill="white" />
          <circle cx="45" cy="-4" r="3" fill="#2a2a2a" />
          <circle cx="58" cy="-4" r="3" fill="#2a2a2a" />
        </>
      ) : state === 'happy' ? (
        <>
          <path d="M 42 -6 Q 45 -2 48 -6" stroke="#2a2a2a" strokeWidth="3" fill="none" />
          <path d="M 55 -6 Q 58 -2 61 -6" stroke="#2a2a2a" strokeWidth="3" fill="none" />
        </>
      ) : (
        <>
          <ellipse cx="45" cy="-5" rx="4" ry="5" fill="#2a2a2a" />
          <ellipse cx="58" cy="-5" rx="4" ry="5" fill="#2a2a2a" />
          <circle cx="44" cy="-6" r="1.5" fill="white" />
          <circle cx="57" cy="-6" r="1.5" fill="white" />
        </>
      )}

      {/* Mouth */}
      {state === 'happy' ? (
        <path d="M 65 10 Q 72 18 78 10" stroke="#2a2a2a" strokeWidth="2" fill="none" />
      ) : state === 'scared' ? (
        <ellipse cx="72" cy="12" rx="4" ry="3" fill="#2a2a2a" />
      ) : (
        <path d="M 68 10 Q 72 12 76 10" stroke="#2a2a2a" strokeWidth="2" fill="none" />
      )}

      {/* Tongue when happy */}
      {state === 'happy' && (
        <path d="M 70 12 Q 72 22 68 25" fill="#ff7777" stroke="#ff5555" strokeWidth="1" />
      )}
    </g>
  );
};

// Snake
const Snake: React.FC<{ x: number; y: number; frame: number; scale?: number }> = ({ x, y, frame, scale = 1 }) => {
  const slither = Math.sin(frame * 0.1) * 10;
  const tongueFlick = frame % 30 < 10;

  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      {/* Body coils */}
      <path
        d={`M 0 0
           Q ${20 + slither} 20 ${10 + slither * 0.5} 40
           Q ${-10 - slither * 0.5} 60 ${5 + slither * 0.3} 80
           Q ${25 + slither * 0.5} 100 ${15 - slither * 0.3} 120`}
        stroke="#4a7a3a"
        strokeWidth="15"
        fill="none"
        strokeLinecap="round"
      />
      {/* Pattern */}
      <path
        d={`M 0 0
           Q ${20 + slither} 20 ${10 + slither * 0.5} 40
           Q ${-10 - slither * 0.5} 60 ${5 + slither * 0.3} 80`}
        stroke="#3a5a2a"
        strokeWidth="8"
        fill="none"
        strokeLinecap="round"
        strokeDasharray="10 15"
      />

      {/* Head */}
      <ellipse cx={-10 - slither * 0.2} cy="-15" rx="12" ry="10" fill="#4a7a3a" />

      {/* Eyes */}
      <circle cx={-15 - slither * 0.2} cy="-18" r="3" fill="#ffcc00" />
      <circle cx={-5 - slither * 0.2} cy="-18" r="3" fill="#ffcc00" />
      <circle cx={-15 - slither * 0.2} cy="-18" r="1.5" fill="#2a2a2a" />
      <circle cx={-5 - slither * 0.2} cy="-18" r="1.5" fill="#2a2a2a" />

      {/* Tongue */}
      {tongueFlick && (
        <path
          d={`M ${-10 - slither * 0.2} -8 L ${-12 - slither * 0.2} 0 M ${-10 - slither * 0.2} -8 L ${-8 - slither * 0.2} 2`}
          stroke="#cc3333"
          strokeWidth="2"
          fill="none"
        />
      )}
    </g>
  );
};

// Cliff/ledge
const Cliff: React.FC<{ x: number; y: number; width: number; frame: number }> = ({ x, y, width, frame }) => {
  const crumble = Math.sin(frame * 0.2) * 2;

  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* Main cliff face */}
      <path
        d={`M 0 0 L ${width} 0 L ${width + 30} 200 L -30 200 Z`}
        fill="#5a4a3a"
      />
      {/* Cliff top */}
      <path
        d={`M -10 0 Q ${width / 4} -15 ${width / 2} -5 Q ${width * 0.75} -12 ${width + 10} 0 L ${width} 0 L 0 0 Z`}
        fill="#6b5a4a"
      />
      {/* Cracks */}
      <path d={`M ${width - 20 + crumble} 0 L ${width - 15 + crumble} 30`} stroke="#4a3a2a" strokeWidth="2" fill="none" />
      <path d={`M ${width - 10 + crumble * 0.5} 5 L ${width - 5 + crumble * 0.5} 25`} stroke="#4a3a2a" strokeWidth="1" fill="none" />

      {/* Falling rocks */}
      {frame > 0 && (
        <>
          <circle cx={width - 10 + crumble} cy={10 + (frame % 60) * 3} r="3" fill="#6b5a4a" opacity={1 - (frame % 60) / 60} />
          <circle cx={width - 5} cy={5 + ((frame + 20) % 50) * 3} r="2" fill="#5a4a3a" opacity={1 - ((frame + 20) % 50) / 50} />
        </>
      )}

      {/* Grass on top */}
      {[0, 15, 35, 55, 75, 95].map((offset, i) => (
        <path
          key={i}
          d={`M ${offset} -5 Q ${offset + 5} -20 ${offset + 2} -25`}
          stroke="#3a6a2a"
          strokeWidth="2"
          fill="none"
        />
      ))}
    </g>
  );
};

// ============== SCENE COMPOSITIONS ==============

// Scene 1: Man realizes pet is missing at jungle edge
const Scene1_Searching: React.FC<{ frame: number }> = ({ frame }) => {
  const walkProgress = frame * 1.2;
  const searchStart = frame > 60;

  return (
    <g>
      {/* Sky gradient */}
      <rect x="0" y="0" width="1920" height="400" fill="url(#skyGradient)" />
      <defs>
        <linearGradient id="skyGradient" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#87ceeb" />
          <stop offset="100%" stopColor="#98d4a8" />
        </linearGradient>
      </defs>

      {/* Distant mountains */}
      <path d="M 0 400 L 200 250 L 400 350 L 600 200 L 800 320 L 1000 180 L 1200 300 L 1400 220 L 1600 350 L 1800 280 L 1920 380 L 1920 400 Z" fill="#2a5a3a" opacity="0.5" />

      {/* Background trees */}
      {[100, 300, 500, 700, 900, 1100, 1300, 1500, 1700].map((x, i) => (
        <JungleTree key={i} x={x} height={350 + random(`bg-tree-${i}`) * 100} frame={frame} variant={i} />
      ))}

      {/* Ground */}
      <rect x="0" y="800" width="1920" height="280" fill="#2a4a2a" />
      <rect x="0" y="800" width="1920" height="50" fill="#3a5a3a" />

      {/* Bushes and ferns */}
      <Bush x={150} y={820} size={1.2} frame={frame} />
      <Fern x={400} y={850} scale={1.5} frame={frame} />
      <Bush x={650} y={830} size={0.9} frame={frame} />
      <Fern x={1000} y={840} scale={1.3} frame={frame} />
      <Bush x={1300} y={825} size={1.1} frame={frame} />
      <Fern x={1600} y={845} scale={1.4} frame={frame} />

      {/* Rocks */}
      <Rock x={250} y={870} size={1} />
      <Rock x={800} y={875} size={0.7} />
      <Rock x={1450} y={865} size={0.9} />

      {/* Man entering jungle */}
      <Man
        x={200 + (searchStart ? 0 : walkProgress)}
        y={650}
        frame={frame}
        scale={1.1}
        state={searchStart ? 'searching' : 'walking'}
        facing="right"
      />

      {/* Paw prints leading into jungle */}
      {[320, 400, 490, 590, 700].map((x, i) => (
        <g key={i} transform={`translate(${x}, ${850 + (i % 2) * 10})`} opacity={0.4}>
          <ellipse cx="0" cy="0" rx="8" ry="10" fill="#1a3a1a" />
          <circle cx="-6" cy="-10" r="3" fill="#1a3a1a" />
          <circle cx="6" cy="-10" r="3" fill="#1a3a1a" />
          <circle cx="-9" cy="-4" r="2.5" fill="#1a3a1a" />
          <circle cx="9" cy="-4" r="2.5" fill="#1a3a1a" />
        </g>
      ))}

      {/* Text overlay */}
      {frame > 30 && frame < 120 && (
        <g>
          <rect x="660" y="150" width="600" height="80" rx="10" fill="rgba(0,0,0,0.6)" />
          <text x="960" y="200" textAnchor="middle" fill="#ffffff" fontSize="28" fontFamily="Georgia, serif">
            "Buddy! Where are you, boy?"
          </text>
        </g>
      )}
    </g>
  );
};

// Scene 2: Deep in jungle, following trail
const Scene2_DeepJungle: React.FC<{ frame: number }> = ({ frame }) => {
  const localFrame = frame - 150;
  const walkProgress = localFrame * 0.8;

  return (
    <g>
      {/* Dense canopy blocking sky */}
      <rect x="0" y="0" width="1920" height="300" fill="#1a3a1a" />

      {/* Filtered light */}
      <ellipse cx="960" cy="100" rx="400" ry="150" fill="rgba(150, 200, 100, 0.1)" />

      {/* Very dense trees */}
      {[50, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1800].map((x, i) => (
        <JungleTree key={i} x={x} height={500 + random(`dense-tree-${i}`) * 150} frame={frame} variant={i * 3} />
      ))}

      {/* Vines hanging */}
      {[150, 450, 750, 1050, 1350, 1650].map((x, i) => (
        <path
          key={i}
          d={`M ${x} 0 Q ${x + Math.sin(frame * 0.03 + i) * 20} 300 ${x + 10} 600`}
          stroke="#2d5a1d"
          strokeWidth="4"
          fill="none"
        />
      ))}

      {/* Stream */}
      <Stream frame={frame} />

      {/* Stepping stones */}
      {[400, 500, 620, 750].map((x, i) => (
        <ellipse key={i} cx={x} cy={840 - i * 5} rx="30" ry="15" fill="#5a5a5a" />
      ))}

      {/* Ground areas */}
      <rect x="0" y="880" width="350" height="200" fill="#2a4a2a" />
      <rect x="800" y="880" width="1120" height="200" fill="#2a4a2a" />

      {/* More vegetation */}
      <Bush x={100} y={900} size={1} frame={frame} />
      <Fern x={250} y={910} scale={1.2} frame={frame} />
      <Bush x={900} y={895} size={1.3} frame={frame} />
      <Fern x={1100} y={905} scale={1.1} frame={frame} />

      {/* Man crossing stream */}
      <Man
        x={350 + walkProgress}
        y={localFrame < 50 ? 720 : localFrame < 100 ? 700 : 720}
        frame={frame}
        scale={1}
        state="searching"
        facing="right"
      />

      {/* More paw prints on other side */}
      {[850, 950, 1060].map((x, i) => (
        <g key={i} transform={`translate(${x}, ${890 + (i % 2) * 8})`} opacity={0.3}>
          <ellipse cx="0" cy="0" rx="7" ry="9" fill="#1a3a1a" />
          <circle cx="-5" cy="-8" r="2.5" fill="#1a3a1a" />
          <circle cx="5" cy="-8" r="2.5" fill="#1a3a1a" />
        </g>
      ))}
    </g>
  );
};

// Scene 3: Discovers dog in danger
const Scene3_Discovery: React.FC<{ frame: number }> = ({ frame }) => {
  const localFrame = frame - 330;
  const manPosition = interpolate(localFrame, [0, 60], [300, 500], { extrapolateRight: "clamp" });
  const seesDanger = localFrame > 40;

  return (
    <g>
      {/* Darker atmosphere */}
      <rect x="0" y="0" width="1920" height="1080" fill="#1a2a1a" />

      {/* Cliff area */}
      <Cliff x={1100} y={500} width={150} frame={frame} />

      {/* Trees around */}
      {[100, 350, 600].map((x, i) => (
        <JungleTree key={i} x={x} height={450 + i * 30} frame={frame} variant={i * 5} />
      ))}
      {[1400, 1650, 1850].map((x, i) => (
        <JungleTree key={i} x={x} height={400 + i * 40} frame={frame} variant={i * 7} />
      ))}

      {/* Ground */}
      <rect x="0" y="700" width="1100" height="380" fill="#2a4a2a" />
      <rect x="1250" y="700" width="670" height="380" fill="#2a4a2a" />

      {/* Vegetation */}
      <Bush x={200} y={720} size={1.2} frame={frame} />
      <Fern x={450} y={730} scale={1.4} frame={frame} />
      <Bush x={750} y={715} size={1} frame={frame} />

      {/* Dog trapped on cliff edge */}
      <Dog
        x={1180}
        y={445}
        frame={frame}
        scale={0.8}
        state="scared"
        facing="left"
      />

      {/* Snake approaching */}
      <Snake x={1280} y={420} frame={frame} scale={1.2} />

      {/* Man discovering the scene */}
      <Man
        x={manPosition}
        y={540}
        frame={frame}
        scale={1.1}
        state={seesDanger ? "worried" : "searching"}
        facing="right"
      />

      {/* Exclamation when he sees */}
      {seesDanger && localFrame < 100 && (
        <>
          {/* Shock effect */}
          <text x={manPosition + 40} y={480} fill="#ffff00" fontSize="48" fontWeight="bold">!</text>

          <rect x="560" y="150" width="800" height="80" rx="10" fill="rgba(0,0,0,0.7)" />
          <text x="960" y="200" textAnchor="middle" fill="#ffffff" fontSize="28" fontFamily="Georgia, serif">
            "BUDDY! Hold on, I'm coming!"
          </text>
        </>
      )}
    </g>
  );
};

// Scene 4: Rescue
const Scene4_Rescue: React.FC<{ frame: number }> = ({ frame }) => {
  const localFrame = frame - 480;
  const rushProgress = interpolate(localFrame, [0, 40], [500, 950], { extrapolateRight: "clamp" });
  const reachingPhase = localFrame > 40 && localFrame < 100;
  const grabbedDog = localFrame >= 100;
  const retreating = localFrame > 100;
  const retreatX = interpolate(localFrame, [100, 160], [950, 600], { extrapolateRight: "clamp" });
  const snakeFlee = localFrame > 60;

  return (
    <g>
      {/* Scene background */}
      <rect x="0" y="0" width="1920" height="1080" fill="#1a2a1a" />

      {/* Cliff - zoomed in */}
      <g transform="translate(-200, -100) scale(1.3)">
        <Cliff x={1100} y={500} width={150} frame={frame} />
      </g>

      {/* Ground */}
      <rect x="0" y="750" width="1100" height="330" fill="#2a4a2a" />

      {/* Trees */}
      <JungleTree x={100} height={400} frame={frame} variant={1} />
      <JungleTree x={400} height={450} frame={frame} variant={3} />

      {/* Snake fleeing or threatening */}
      {!snakeFlee ? (
        <Snake x={1350} y={480} frame={frame} scale={1.3} />
      ) : (
        <g transform={`translate(${1350 + (localFrame - 60) * 5}, ${480 + (localFrame - 60) * 2})`} opacity={Math.max(0, 1 - (localFrame - 60) / 50)}>
          <Snake x={0} y={0} frame={frame} scale={1.3} />
        </g>
      )}

      {/* Man rushing or reaching */}
      {!grabbedDog ? (
        <Man
          x={rushProgress}
          y={reachingPhase ? 500 : 590}
          frame={frame}
          scale={1.2}
          state={reachingPhase ? "reaching" : "walking"}
          facing="right"
        />
      ) : (
        <Man
          x={retreatX}
          y={590}
          frame={frame}
          scale={1.2}
          state="happy"
          facing="left"
        />
      )}

      {/* Dog */}
      {!grabbedDog ? (
        <Dog
          x={1200}
          y={500}
          frame={frame}
          scale={0.9}
          state="scared"
          facing="left"
        />
      ) : (
        <Dog
          x={retreatX + 80}
          y={600}
          frame={frame}
          scale={0.9}
          state="happy"
          facing="left"
        />
      )}

      {/* Action lines during rush */}
      {localFrame < 50 && (
        <>
          {[0, 1, 2, 3, 4].map(i => (
            <line
              key={i}
              x1={rushProgress - 100 - i * 30}
              y1={550 + (i - 2) * 20}
              x2={rushProgress - 150 - i * 30}
              y2={550 + (i - 2) * 20}
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="3"
            />
          ))}
        </>
      )}

      {/* Rescue text */}
      {localFrame > 80 && localFrame < 150 && (
        <g>
          <rect x="560" y="150" width="800" height="80" rx="10" fill="rgba(0,0,0,0.7)" />
          <text x="960" y="200" textAnchor="middle" fill="#ffffff" fontSize="28" fontFamily="Georgia, serif">
            "I've got you, Buddy! You're safe now!"
          </text>
        </g>
      )}
    </g>
  );
};

// Scene 5: Happy reunion
const Scene5_Reunion: React.FC<{ frame: number; startFrame: number }> = ({ frame, startFrame }) => {
  const localFrame = frame - startFrame;

  // Fade in from action
  const fadeIn = interpolate(localFrame, [0, 30], [0, 1], { extrapolateRight: "clamp" });

  // Walking home
  const walkProgress = localFrame * 0.6;

  // Final fade out
  const fadeOut = interpolate(localFrame, [200, 270], [0, 1], { extrapolateRight: "clamp" });

  return (
    <>
      <g opacity={fadeIn}>
        {/* Brighter, warmer scene */}
        <rect x="0" y="0" width="1920" height="1080" fill="#3a5a3a" />

        {/* Sunset sky */}
        <rect x="0" y="0" width="1920" height="400" fill="url(#sunsetGradient)" />
        <defs>
          <linearGradient id="sunsetGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ff9966" />
            <stop offset="50%" stopColor="#ffcc99" />
            <stop offset="100%" stopColor="#99cc99" />
          </linearGradient>
        </defs>

        {/* Sun */}
        <circle cx="1600" cy="200" r="80" fill="#ffdd66" />
        <circle cx="1600" cy="200" r="100" fill="rgba(255, 220, 100, 0.3)" />

        {/* Distant trees */}
        {[100, 300, 500, 700, 900, 1100, 1300, 1500, 1700].map((x, i) => (
          <JungleTree key={i} x={x} height={300 + random(`final-tree-${i}`) * 100} frame={frame} variant={i} />
        ))}

        {/* Path */}
        <path
          d="M 0 850 Q 400 820 700 860 Q 1000 900 1300 850 Q 1600 800 1920 870"
          fill="#8b7355"
        />

        {/* Ground */}
        <rect x="0" y="850" width="1920" height="230" fill="#4a6a3a" />

        {/* Flowers */}
        {[150, 350, 550, 800, 1050, 1250, 1450, 1700].map((x, i) => (
          <g key={i} transform={`translate(${x}, ${880 + (i % 3) * 10})`}>
            <circle cx="0" cy="0" r="5" fill={i % 2 ? "#ff6699" : "#ffcc00"} />
            <circle cx="-4" cy="-4" r="4" fill={i % 2 ? "#ff99bb" : "#ffdd55"} />
            <circle cx="4" cy="-4" r="4" fill={i % 2 ? "#ff99bb" : "#ffdd55"} />
            <circle cx="0" cy="-6" r="4" fill={i % 2 ? "#ff99bb" : "#ffdd55"} />
            <line x1="0" y1="5" x2="0" y2="25" stroke="#4a8a3a" strokeWidth="2" />
          </g>
        ))}

        {/* Butterflies */}
        {[300, 700, 1100, 1500].map((x, i) => {
          const flyY = 400 + Math.sin(frame * 0.05 + i * 2) * 100;
          const flyX = x + Math.sin(frame * 0.03 + i) * 50;
          const wingFlap = Math.sin(frame * 0.5 + i) * 20;
          return (
            <g key={i} transform={`translate(${flyX}, ${flyY})`}>
              <ellipse cx={-8} cy="0" rx="8" ry="5" fill="#ffaa00" transform={`rotate(${wingFlap}, 0, 0)`} />
              <ellipse cx={8} cy="0" rx="8" ry="5" fill="#ffaa00" transform={`rotate(${-wingFlap}, 0, 0)`} />
              <ellipse cx="0" cy="0" rx="2" ry="4" fill="#333" />
            </g>
          );
        })}

        {/* Man walking home happily */}
        <Man
          x={400 + walkProgress}
          y={680}
          frame={frame}
          scale={1}
          state="happy"
          facing="right"
        />

        {/* Happy dog following */}
        <Dog
          x={280 + walkProgress}
          y={720}
          frame={frame}
          scale={0.85}
          state="happy"
          facing="right"
        />

        {/* Happy ending text */}
        {localFrame > 40 && localFrame < 180 && (
          <g>
            <rect x="560" y="100" width="800" height="100" rx="10" fill="rgba(0,0,0,0.5)" />
            <text x="960" y="140" textAnchor="middle" fill="#ffffff" fontSize="32" fontFamily="Georgia, serif" fontWeight="bold">
              Together Again
            </text>
            <text x="960" y="175" textAnchor="middle" fill="#cccccc" fontSize="20" fontFamily="Georgia, serif">
              A loyal friend is always worth finding
            </text>
          </g>
        )}
      </g>

      {/* Fade to black */}
      <rect x="0" y="0" width="1920" height="1080" fill={`rgba(0, 0, 0, ${fadeOut})`} />

      {/* THE END */}
      {localFrame > 250 && (
        <text
          x="960"
          y="540"
          textAnchor="middle"
          fill={`rgba(255, 255, 255, ${interpolate(localFrame, [250, 280], [0, 1], { extrapolateRight: "clamp" })})`}
          fontSize="64"
          fontFamily="Georgia, serif"
          fontWeight="bold"
        >
          THE END
        </text>
      )}
    </>
  );
};

// ============== MAIN COMPOSITION ==============

export const MyComposition: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        background: "#1a2a1a",
        overflow: "hidden",
      }}
    >
      <svg
        style={{ position: "absolute", inset: 0 }}
        viewBox={`0 0 ${width} ${height}`}
      >
        {/* Scene 1: Entering jungle, searching (0-150 frames / 0-5 sec) */}
        {frame >= 0 && frame < 150 && <Scene1_Searching frame={frame} />}

        {/* Scene 2: Deep jungle, crossing stream (150-330 frames / 5-11 sec) */}
        {frame >= 150 && frame < 330 && <Scene2_DeepJungle frame={frame} />}

        {/* Scene 3: Discovers dog in danger (330-480 frames / 11-16 sec) */}
        {frame >= 330 && frame < 480 && <Scene3_Discovery frame={frame} />}

        {/* Scene 4: Rescue (480-660 frames / 16-22 sec) */}
        {frame >= 480 && frame < 660 && <Scene4_Rescue frame={frame} />}

        {/* Scene 5: Happy reunion (660-960 frames / 22-32 sec) */}
        {frame >= 660 && <Scene5_Reunion frame={frame} startFrame={660} />}
      </svg>

      {/* Sun rays (scenes 1 and 5) */}
      {(frame < 150 || frame >= 660) && (
        <>
          {Array.from({ length: 8 }).map((_, i) => (
            <SunRay key={i} id={i} frame={frame} />
          ))}
        </>
      )}

      {/* Floating particles */}
      {Array.from({ length: 30 }).map((_, i) => (
        <Particle key={i} id={i} frame={frame} />
      ))}

      {/* Ambient overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: frame >= 660
            ? "linear-gradient(to bottom, rgba(255, 200, 100, 0.05) 0%, rgba(100, 150, 100, 0.05) 100%)"
            : "linear-gradient(to bottom, rgba(50, 100, 50, 0.1) 0%, rgba(30, 60, 30, 0.15) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "radial-gradient(ellipse at center, transparent 50%, rgba(0,0,0,0.5) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Cinematic letterbox */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "60px", background: "#000" }} />
      <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: "60px", background: "#000" }} />
    </AbsoluteFill>
  );
};
