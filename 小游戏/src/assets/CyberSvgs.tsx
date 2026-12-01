import React from 'react';
import {
  AlertTriangle,
  Ban,
  Bomb,
  Bug,
  Clock,
  Code2,
  Coffee,
  Cpu,
  EyeOff,
  FileWarning,
  Flame,
  HeartPulse,
  History,
  MessageSquareWarning,
  PlugZap,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';

export const HakimiEmblem: React.FC<{ className?: string }> = ({ className = 'w-12 h-12' }) => (
  <svg viewBox="0 0 100 100" className={className} fill="none">
    <defs>
      <linearGradient id="hakimiGrad" x1="0" y1="0" x2="100" y2="100" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#A855F7" />
        <stop offset="100%" stopColor="#22D3EE" />
      </linearGradient>
    </defs>
    <circle cx="50" cy="52" r="42" stroke="url(#hakimiGrad)" strokeWidth="2.5" strokeDasharray="6 4" opacity="0.7" />
    <path
      d="M26 40 L22 18 L40 30 C46 28 54 28 60 30 L78 18 L74 40 C80 49 80 65 70 75 C61 83 39 83 30 75 C20 65 20 49 26 40 Z"
      fill="#18142E"
      stroke="url(#hakimiGrad)"
      strokeWidth="3"
      strokeLinejoin="round"
    />
    <circle cx="39" cy="52" r="5" fill="#22D3EE" />
    <circle cx="61" cy="52" r="5" fill="#22D3EE" />
    <circle cx="40.5" cy="50.5" r="1.8" fill="#FFFFFF" />
    <circle cx="62.5" cy="50.5" r="1.8" fill="#FFFFFF" />
    <path d="M46 61 L50 65 L54 61" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M12 52 L22 50 M12 58 L22 57 M78 50 L88 52 M78 57 L88 58" stroke="#A855F7" strokeWidth="2" strokeLinecap="round" />
    <path d="M50 8 L52 14 L58 16 L52 18 L50 24 L48 18 L42 16 L48 14 Z" fill="#F59E0B" />
  </svg>
);

export const HakimiBanCutInSvg: React.FC<{ className?: string }> = ({
  className = 'w-56 h-56',
}) => (
  <svg viewBox="0 0 220 220" className={className} fill="none">
    <defs>
      <linearGradient id="hakimiBanGrad" x1="0" y1="0" x2="220" y2="220" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F43F5E" />
        <stop offset="50%" stopColor="#A855F7" />
        <stop offset="100%" stopColor="#22D3EE" />
      </linearGradient>
    </defs>
    {/* Aura ring */}
    <circle cx="110" cy="116" r="88" fill="#18142E" fillOpacity="0.88" stroke="url(#hakimiBanGrad)" strokeWidth="4" strokeDasharray="10 6" />
    {/* Cat ears & head */}
    <path
      d="M64 90 L56 46 L90 70 C102 65 118 65 130 70 L164 46 L156 90 C168 108 168 142 146 162 C128 178 92 178 74 162 C52 142 52 108 64 90 Z"
      fill="#141028"
      stroke="url(#hakimiBanGrad)"
      strokeWidth="4.5"
      strokeLinejoin="round"
    />
    {/* Stern cyber eyes */}
    <path d="M78 106 L96 112 L78 118 Z" fill="#22D3EE" />
    <path d="M142 106 L124 112 L142 118 Z" fill="#22D3EE" />
    <path d="M102 128 L110 135 L118 128" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    {/* Held Red BAN Card */}
    <g transform="translate(18, 128) rotate(-14)">
      <rect x="0" y="0" width="84" height="54" rx="8" fill="#4C0519" stroke="#F43F5E" strokeWidth="3.5" />
      <rect x="6" y="6" width="72" height="42" rx="4" stroke="#FDA4AF" strokeWidth="1.5" strokeDasharray="4 3" />
      <text x="42" y="34" textAnchor="middle" fill="#F43F5E" fontSize="22" fontWeight="900" fontFamily="monospace" letterSpacing="2">
        BAN
      </text>
    </g>
    {/* Sparkle star */}
    <path d="M110 18 L114 30 L126 34 L114 38 L110 50 L106 38 L94 34 L106 30 Z" fill="#FDE047" />
  </svg>
);

export const BanStampSvg: React.FC<{ className?: string }> = ({ className = 'w-44 h-20' }) => (
  <svg viewBox="0 0 220 96" className={className} fill="none">
    <rect
      x="6"
      y="6"
      width="208"
      height="84"
      rx="10"
      fill="rgba(244, 63, 94, 0.16)"
      stroke="#F43F5E"
      strokeWidth="4"
      strokeDasharray="10 4"
    />
    <rect x="14" y="14" width="192" height="68" rx="6" stroke="#F43F5E" strokeWidth="2" />
    <text
      x="110"
      y="50"
      textAnchor="middle"
      fill="#F43F5E"
      fontSize="30"
      fontWeight="900"
      letterSpacing="4"
      fontFamily="monospace"
    >
      BANNED
    </text>
    <text
      x="110"
      y="72"
      textAnchor="middle"
      fill="#FDA4AF"
      fontSize="12"
      fontWeight="700"
      letterSpacing="2"
    >
      裁决封禁 // 拔电源协议
    </text>
  </svg>
);

export const BossAvatarSvg: React.FC<{
  avatarKey: 'friday' | 'oom' | 'release';
  className?: string;
}> = ({ avatarKey, className = 'w-20 h-20' }) => {
  if (avatarKey === 'friday') {
    return (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <circle cx="50" cy="50" r="44" fill="#1E173B" stroke="#F59E0B" strokeWidth="2.5" strokeDasharray="5 3" />
        <circle cx="50" cy="50" r="32" fill="#0D0B1A" stroke="#F43F5E" strokeWidth="2.5" />
        <line x1="50" y1="50" x2="50" y2="26" stroke="#F43F5E" strokeWidth="3.5" strokeLinecap="round" />
        <line x1="50" y1="50" x2="68" y2="54" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="50" cy="50" r="4.5" fill="#F43F5E" />
        <text x="50" y="75" textAnchor="middle" fill="#FCA5A5" fontSize="11" fontWeight="800" fontFamily="monospace">
          18:01
        </text>
        <path d="M16 24 L26 30 M84 24 L74 30 M18 76 L28 70 M82 76 L72 70" stroke="#F59E0B" strokeWidth="2" />
      </svg>
    );
  }
  if (avatarKey === 'oom') {
    return (
      <svg viewBox="0 0 100 100" className={className} fill="none">
        <polygon points="50,6 90,28 90,72 50,94 10,72 10,28" fill="#1B1233" stroke="#F43F5E" strokeWidth="2.5" />
        <rect x="28" y="28" width="44" height="44" rx="8" fill="#0D0B1A" stroke="#A855F7" strokeWidth="2" />
        <path d="M36 44 L44 50 L36 56 M64 44 L56 50 L64 56" stroke="#F43F5E" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="46" y1="60" x2="54" y2="60" stroke="#22D3EE" strokeWidth="3" strokeLinecap="round" />
        <text x="50" y="23" textAnchor="middle" fill="#FDA4AF" fontSize="10" fontWeight="900" fontFamily="monospace">
          HEAP 99%
        </text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" className={className} fill="none">
      <circle cx="50" cy="50" r="45" stroke="#22D3EE" strokeWidth="2" strokeDasharray="8 4" />
      <circle cx="50" cy="50" r="36" fill="#181132" stroke="#A855F7" strokeWidth="3" />
      <path d="M22 50 Q50 22 78 50 Q50 78 22 50 Z" fill="#0D0B1A" stroke="#F59E0B" strokeWidth="2.5" />
      <circle cx="50" cy="50" r="10" fill="#F43F5E" />
      <circle cx="50" cy="50" r="4" fill="#FEF08A" />
      <path d="M50 8 L50 18 M50 82 L50 92 M8 50 L18 50 M82 50 L92 50" stroke="#F59E0B" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
};

export const CauldronRingSvg: React.FC<{
  state: 'idle' | 'charging' | 'success' | 'overclock' | 'explode';
  className?: string;
}> = ({ state, className = 'w-56 h-56' }) => {
  const strokeMain =
    state === 'explode'
      ? '#F43F5E'
      : state === 'overclock' || state === 'success'
        ? '#F59E0B'
        : '#A855F7';
  const strokeSub =
    state === 'explode'
      ? '#FDA4AF'
      : state === 'overclock'
        ? '#FDE047'
        : state === 'success'
          ? '#22D3EE'
          : '#22D3EE';

  return (
    <svg viewBox="0 0 240 240" className={className} fill="none">
      <circle
        cx="120"
        cy="120"
        r="112"
        stroke={strokeMain}
        strokeWidth="1.5"
        strokeDasharray="10 6"
        opacity="0.55"
      />
      <circle
        cx="120"
        cy="120"
        r="92"
        stroke={strokeSub}
        strokeWidth="1.5"
        strokeDasharray="4 8"
        opacity="0.65"
      />
      <polygon
        points="120,16 210,68 210,172 120,224 30,172 30,68"
        stroke={strokeMain}
        strokeWidth="1.2"
        opacity="0.35"
      />
      <polygon
        points="120,28 200,120 120,212 40,120"
        stroke={strokeSub}
        strokeWidth="1"
        opacity="0.3"
      />
    </svg>
  );
};

export const CardIcon: React.FC<{ iconKey: string; className?: string }> = ({
  iconKey,
  className = 'w-5 h-5',
}) => {
  switch (iconKey) {
    case 'legacy':
      return <Code2 className={className} />;
    case 'coffee':
      return <Coffee className={className} />;
    case 'bug':
      return <Bug className={className} />;
    case 'doc':
      return <FileWarning className={className} />;
    case 'slacking':
      return <Clock className={className} />;
    case 'cicada':
      return <History className={className} />;
    case 'ban':
      return <Ban className={className} />;
    case 'hakimi':
      return <HakimiEmblem className={className} />;
    case 'curse404':
      return <AlertTriangle className={className} />;
    case 'urgent':
      return <MessageSquareWarning className={className} />;
    case 'shield':
      return <ShieldCheck className={className} />;
    case 'feature':
      return <Sparkles className={className} />;
    case 'lightning':
      return <Zap className={className} />;
    case 'flame':
      return <Flame className={className} />;
    case 'nuke':
      return <Bomb className={className} />;
    case 'dodge':
      return <ShieldAlert className={className} />;
    case 'heal':
      return <HeartPulse className={className} />;
    case 'reset':
      return <RotateCcw className={className} />;
    case 'rollback':
      return <History className={className} />;
    case 'permaban':
      return <Ban className={className} />;
    case 'standby':
      return <HakimiEmblem className={className} />;
    case 'unplug':
      return <PlugZap className={className} />;
    case 'eyeOff':
      return <EyeOff className={className} />;
    case 'cpu':
      return <Cpu className={className} />;
    case 'clock':
      return <Clock className={className} />;
    default:
      return <Sparkles className={className} />;
  }
};
