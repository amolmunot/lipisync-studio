// web/src/components/StageOverlays.jsx
import React from 'react';
import {
  AlertTriangle, PinOff, Flame, Zap, ShieldAlert, Heart, Sparkles, Play
} from 'lucide-react';

export function AlertCardIcon({ type = 'alert', className = 'w-4 h-4' }) {
  switch (type) {
    case 'pin_off':
      return <PinOff className={`${className} text-zinc-100 drop-shadow-[0_0_6px_rgba(255,255,255,0.55)]`} />;
    case 'flame':
      return <Flame className={`${className} text-amber-400`} />;
    case 'zap':
      return <Zap className={`${className} text-lime-300`} />;
    case 'shield':
      return <ShieldAlert className={`${className} text-rose-400`} />;
    case 'heart':
      return <Heart className={`${className} text-pink-400`} />;
    case 'sparkles':
      return <Sparkles className={`${className} text-cyan-300`} />;
    case 'alert':
    default:
      return <AlertTriangle className={`${className} text-red-500 drop-shadow-[0_0_8px_rgba(239,68,68,0.65)]`} />;
  }
}

export function RedBrushSwoosh({ className = '' }) {
  return (
    <svg
      viewBox="0 0 180 42"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <path
        d="M6 34 C 38 10, 98 4, 174 16 C 122 14, 62 18, 12 39 Z"
        fill="#ef4444"
        opacity="0.92"
      />
    </svg>
  );
}

export function TiltedPointerSvg({ variant = 'paper_plane', className = '' }) {
  if (variant === 'cursor') {
    return (
      <svg viewBox="0 0 28 28" className={`pointer-events-none ${className}`} fill="none">
        <path
          d="M5 3 L23 13 L14 15.5 L11 24 Z"
          fill="#ffffff"
          stroke="#09090f"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 40 40" className={`pointer-events-none ${className}`} fill="none">
      <path
        d="M6 19 L34 6 L22 34 L17 22 Z"
        stroke="#fef08a"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="rgba(190,242,100,0.16)"
      />
    </svg>
  );
}

export function FloatingBadgeCallout({ text = 'Turn on sound' }) {
  return (
    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/75 border border-amber-200/65 text-[10px] font-semibold text-amber-50 shadow-[0_0_20px_rgba(251,191,36,0.32)] backdrop-blur-sm relative">
      <span>{text}</span>
      <TiltedPointerSvg variant="cursor" className="w-3.5 h-3.5 -mr-1 -mb-1" />
    </div>
  );
}

export function StageOverlays({
  hudOverlay = 'none',
  flashKey = 0,
  cutTransition = 'none',
  currentClock = '00:00',
  compact = false,
}) {
  return (
    <>
      {/* Camera REC viewfinder with pulsing dot & L-shaped corner brackets */}
      {hudOverlay === 'rec_viewfinder' && (
        <div className={`absolute ${compact ? 'inset-2' : 'inset-3'} z-20 pointer-events-none select-none`}>
          <div className={`${compact ? 'w-3.5 h-3.5' : 'w-5 h-5'} absolute top-0 left-0 border-t-[1.5px] border-l-[1.5px] border-white/85`} />
          <div className={`${compact ? 'w-3.5 h-3.5' : 'w-5 h-5'} absolute top-0 right-0 border-t-[1.5px] border-r-[1.5px] border-white/85`} />
          <div className={`${compact ? 'w-3.5 h-3.5' : 'w-5 h-5'} absolute bottom-0 left-0 border-b-[1.5px] border-l-[1.5px] border-white/85`} />
          <div className={`${compact ? 'w-3.5 h-3.5' : 'w-5 h-5'} absolute bottom-0 right-0 border-b-[1.5px] border-r-[1.5px] border-white/85`} />
          <div className="absolute top-3 left-3.5 flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.9)] ls-rec-pulse" />
            <span className={`${compact ? 'text-[8px]' : 'text-[11px]'} font-mono font-bold tracking-[0.14em] text-white drop-shadow`}>
              REC
            </span>
          </div>
        </div>
      )}

      {/* Glowing amber focus ring centered around subject */}
      {hudOverlay === 'halo_ring' && (
        <div className={`absolute inset-0 z-10 pointer-events-none flex items-center justify-center ${compact ? 'pb-0' : 'pb-14'}`}>
          <div className={`${compact ? 'w-20 h-20' : 'w-48 h-48'} rounded-full border-2 border-amber-200/80 shadow-[0_0_32px_rgba(253,230,138,0.45),inset_0_0_24px_rgba(251,191,36,0.22)]`} />
        </div>
      )}

      {/* Soft translucent bokeh circle spotlight */}
      {hudOverlay === 'bokeh_spotlight' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex items-center justify-center">
          <div className={`${compact ? 'w-24 h-24' : 'w-44 h-44'} rounded-full bg-white/15 blur-xl`} />
        </div>
      )}

      {/* Halftone comic corner dots */}
      {hudOverlay === 'halftone_vignette' && (
        <div className="absolute inset-0 z-10 pointer-events-none ls-halftone-vignette" />
      )}

      {/* Radiating manga speed lines */}
      {hudOverlay === 'speed_lines' && (
        <div className="absolute inset-0 z-10 pointer-events-none ls-speed-lines opacity-55" />
      )}

      {/* Warm film grain */}
      {hudOverlay === 'film_grain' && (
        <div className="absolute inset-0 z-10 pointer-events-none ls-film-grain" />
      )}

      {/* Subtle scanlines */}
      {hudOverlay === 'scanlines' && (
        <div className="absolute inset-0 z-20 pointer-events-none ls-scanlines opacity-50" />
      )}

      {/* 1998 VHS camcorder OSD */}
      {hudOverlay === 'vhs_osd' && (
        <div className="absolute inset-0 z-20 pointer-events-none select-none font-mono text-white/90">
          <div className="absolute inset-0 ls-scanlines opacity-45" />
          <div className="absolute top-3 left-4 flex items-center gap-1.5 text-sm tracking-widest drop-shadow">
            <span>PLAY</span>
            <Play className="w-3 h-3 fill-white" />
          </div>
          <div className="absolute top-3 right-4 text-xs tracking-wider text-amber-200">
            SP • {currentClock}
          </div>
          <div className="absolute bottom-11 left-4 text-xs tracking-widest opacity-80">
            DEC 20 1998
          </div>
        </div>
      )}

      {/* 1-shot venetian-slice vertical cut flash when caption line switches */}
      {cutTransition === 'venetian' && flashKey > 0 && (
        <div
          key={`venetian-${flashKey}`}
          className="absolute inset-0 z-30 pointer-events-none ls-venetian-wipe"
        />
      )}
    </>
  );
}
