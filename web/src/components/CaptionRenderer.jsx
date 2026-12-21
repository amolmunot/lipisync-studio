// web/src/components/CaptionRenderer.jsx
import React from 'react';
import {
  AlertCardIcon,
  RedBrushSwoosh,
  TiltedPointerSvg,
  FloatingBadgeCallout,
} from './StageOverlays';

const DEVA_RX = /[\u0900-\u097F]/;

export function CaptionRenderer({
  activeLine,
  activeLineIndex = 0,
  lines = [],
  effectiveTime = 0,
  template = null,
  scriptMode = 'mix',
  bilingualStackMode = 'inline',
  revealMode = 'buildup_highlight',
  wordTransition = 'smooth_rise',
  transitionSpeed = 260,
  motionEffect = 'none',
  sizingStyle = 'en_small_hi_big',
  alaapVisualEffect = 'ethereal_bloom',
  latinFont = 'Plus Jakarta Sans',
  devanagariFont = 'Rozha One',
  primaryColor = '#ffffff',
  accentColor = '#bef264',
  paletteColors = null,
  strokeWidth = 0,
  shadowBlur = 18,
  pillBg = 'transparent',
  textCase = 'normal',
  textAlign = 'center',
  getMainWordDisplay,
  formatCase,
  computeWordScale,
  stackSubtitle = { text: '', isDeva: false },
}) {
  if (!activeLine) return null;

  const layoutMode = template?.layoutMode || 'minimal_open';
  const boxStyle = template?.boxStyle || {};
  const dec = template?.decorations || {};

  // ==============================================================
  // LAYOUT 1: STACKED DARK-CRIMSON FROSTED ALERT CARDS (00:09–00:13)
  // ==============================================================
  if (layoutMode === 'alert_stack') {
    const prevLine = activeLineIndex > 0 ? lines[activeLineIndex - 1] : null;
    const cardLines =
      revealMode === 'stagger_cards' && prevLine && effectiveTime - activeLine.start < 4.5
        ? [prevLine, activeLine]
        : [activeLine];
    const iconList = dec.cardIcons || ['alert', 'pin_off', 'flame', 'zap'];

    return (
      <div className="flex flex-col items-center gap-2.5 w-full">
        {cardLines.map((ln, cIdx) => {
          const lineIdxGlobal = ln.id === activeLine.id ? activeLineIndex : Math.max(0, activeLineIndex - 1);
          const iconType = iconList[lineIdxGlobal % iconList.length];
          const text = (ln.words || [])
            .map((w, wi) => formatCase(getMainWordDisplay(w, wi)))
            .join(' ');
          const isDeva = DEVA_RX.test(text);
          return (
            <div
              key={`${ln.id}-${cIdx}`}
              className="ls-tr-blur_focus flex items-center gap-2.5 w-full max-w-[96%]"
              style={{
                '--ls-dur': `${transitionSpeed}ms`,
                background: boxStyle.bg || 'rgba(18,12,16,0.78)',
                border: boxStyle.border || '1px solid rgba(254,202,202,0.32)',
                boxShadow: boxStyle.offsetShadow || '0 12px 30px rgba(127,29,29,0.45)',
                borderRadius: boxStyle.radius || '14px',
                padding: boxStyle.padding || '11px 16px',
                backdropFilter: boxStyle.glassBlur ? 'blur(12px)' : undefined,
                WebkitBackdropFilter: boxStyle.glassBlur ? 'blur(12px)' : undefined,
              }}
            >
              <AlertCardIcon type={iconType} className="w-4 h-4 shrink-0" />
              <span
                className="text-[14px] font-semibold leading-snug text-white truncate"
                style={{
                  fontFamily: isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`,
                }}
              >
                {text}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  // ==============================================================
  // LAYOUT 2: RANSOM / ZINE CUTOUT COLLAGE
  // ==============================================================
  if (layoutMode === 'ransom_collage') {
    const bgPal = dec.ransomBgPalette || ['#fef08a', '#ffffff', '#f9a8d4', '#18181b'];
    return (
      <div
        className={`flex flex-wrap gap-1.5 items-center ${
          textAlign === 'center' ? 'justify-center' : textAlign === 'right' ? 'justify-end' : 'justify-start'
        }`}
      >
        {activeLine.words.map((word, wIdx) => {
          const isStarted = effectiveTime >= word.start;
          const isActive = effectiveTime >= word.start && effectiveTime <= word.end;
          if (revealMode !== 'karaoke_line' && !isStarted) return null;
          const display = formatCase(getMainWordDisplay(word, wIdx));
          const isDeva = DEVA_RX.test(display);
          const bg = bgPal[(wIdx + activeLineIndex) % bgPal.length];
          const isDark = bg === '#18181b' || bg === '#09090f';
          const tilt = ((wIdx % 2 === 0 ? -1 : 1) * ((wIdx % 3) + 1.5)).toFixed(1);
          const scale = computeWordScale(word, wIdx, activeLine.words.length, isDeva);
          return (
            <span
              key={word.id}
              className={`inline-block font-black px-2 py-0.5 ls-tr-${wordTransition}`}
              style={{
                '--ls-dur': `${transitionSpeed}ms`,
                backgroundColor: bg,
                color: isDark ? '#ffffff' : '#09090f',
                fontFamily: isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`,
                fontSize: `${Math.round(18 * scale)}px`,
                transform: `rotate(${tilt}deg) scale(${isActive ? 1.08 : 1})`,
                border: '2px solid #09090f',
                boxShadow: '3px 3px 0px #09090f',
              }}
            >
              {display}
            </span>
          );
        })}
      </div>
    );
  }

  // Helper to paint words inside any wrapper (comic box, glass pill, polaroid, editorial tier)
  const renderWords = () => {
    const words = activeLine.words || [];
    const total = words.length;

    return (
      <div
        className={`relative flex flex-wrap gap-x-2 gap-y-0.5 items-baseline ${
          textAlign === 'center' ? 'justify-center' : textAlign === 'right' ? 'justify-end' : 'justify-start'
        }`}
      >
        {/* Optional floating paper-plane icon for lime hook reels */}
        {dec.pointerIcon === 'paper_plane' && (
          <TiltedPointerSvg
            variant="paper_plane"
            className="w-7 h-7 absolute -bottom-8 left-4 drop-shadow-[0_0_10px_rgba(254,240,138,0.5)]"
          />
        )}

        {words.map((word, wIdx) => {
          const isStarted = effectiveTime >= word.start;
          const isActive = effectiveTime >= word.start && effectiveTime <= word.end;
          if (revealMode === 'word_pop' && !isActive) return null;
          if (
            (revealMode === 'word_buildup' ||
              revealMode === 'buildup_highlight' ||
              revealMode === 'typewriter_cursor' ||
              revealMode === 'venetian_flash' ||
              revealMode === 'blur_focus' ||
              revealMode === 'split_curtain') &&
            !isStarted
          ) {
            return null;
          }
          if (revealMode === 'kinetic_slam' && !isActive) return null;

          let rawDisp = getMainWordDisplay(word, wIdx);
          if (dec.wrapQuotes && wIdx === 0 && !rawDisp.startsWith('"')) rawDisp = `"${rawDisp}`;
          if (dec.wrapQuotes && wIdx === total - 1 && !rawDisp.endsWith('"')) rawDisp = `${rawDisp}"`;
          if (dec.ellipsisPulse && wIdx === total - 1 && !rawDisp.endsWith('...')) rawDisp = `${rawDisp}...`;

          const display = formatCase(rawDisp);
          const isDeva = DEVA_RX.test(display);
          const isHero =
            (layoutMode === 'editorial_tier' && (wIdx === total - 1 || word.is_alaap || (total >= 3 && wIdx === 1))) ||
            (sizingStyle === 'last_word_bigger' && wIdx === total - 1);
          const scale =
            computeWordScale(word, wIdx, total, isDeva) *
            (isDeva ? 1.1 : 1) *
            (isHero && dec.depthScaleBoost ? dec.depthScaleBoost : 1);
          const alaapActive = isActive && word.is_alaap && alaapVisualEffect !== 'off';

          const palColor = paletteColors?.length
            ? paletteColors[(wIdx + activeLineIndex) % paletteColors.length]
            : null;
          const wordColor =
            palColor ||
            (isActive || isHero
              ? accentColor
              : dec.trailingMuted && wIdx === total - 1
                ? 'rgba(255,255,255,0.62)'
                : primaryColor);

          const useHeroGradient = isHero && boxStyle.heroGradientClass;
          const extraTextClass = useHeroGradient
            ? boxStyle.heroGradientClass
            : boxStyle.textClass || '';

          return (
            <span
              key={word.id}
              className={`relative inline-block ls-tr-${wordTransition} ${
                revealMode === 'kinetic_slam' && isActive
                  ? 'ls-reveal-slam'
                  : revealMode === 'split_curtain'
                    ? 'ls-reveal-curtain'
                    : ''
              }`}
              style={{ '--ls-dur': `${transitionSpeed}ms` }}
            >
              {/* Curved red brush swoosh behind setup word */}
              {dec.redBrushSwoosh && wIdx === 0 && (
                <RedBrushSwoosh className="absolute -inset-x-2 top-1/2 -translate-y-1/2 w-[130%] h-7 -z-10" />
              )}

              <span
                className={`relative inline-block ${template?.fontWeight === 'bold' ? 'font-bold' : 'font-extrabold'} leading-[1.04] px-0.5 ${
                  motionEffect !== 'none' ? `ls-mo-${motionEffect}` : ''
                } ${alaapActive ? `ls-alaap-${alaapVisualEffect}` : ''} ${extraTextClass}`}
                style={{
                  fontFamily: isDeva ? `"${devanagariFont}", sans-serif` : `"${latinFont}", sans-serif`,
                  fontStyle: template?.italic ? 'italic' : 'normal',
                  fontSize: `${Math.round((template?.fontSize || (layoutMode === 'editorial_tier' ? 23 : 20)) * scale)}px`,
                  opacity: revealMode === 'blur_focus' && !isActive ? 0.62 : 1,
                  filter: revealMode === 'blur_focus' && !isActive ? 'blur(1px)' : undefined,
                  letterSpacing: isHero && dec.heroTracking ? dec.heroTracking : (dec.letterSpacing || undefined),
                  color: useHeroGradient ? undefined : wordColor,
                  backgroundColor: isActive && pillBg !== 'transparent' ? pillBg : 'transparent',
                  WebkitTextStroke:
                    !useHeroGradient && !boxStyle.textClass && strokeWidth > 0
                      ? `${strokeWidth}px #000000`
                      : undefined,
                  textShadow:
                    boxStyle.textClass || useHeroGradient || layoutMode === 'comic_box' || layoutMode === 'dialogue_card' || layoutMode === 'polaroid_tape'
                      ? undefined
                      : dec.chromaRim
                        ? '2px 0 rgba(34,211,238,0.8), -2px 0 rgba(244,63,94,0.8), 0 4px 16px rgba(0,0,0,0.85)'
                        : `0 2px ${shadowBlur}px rgba(0,0,0,0.88)`,
                  textDecoration:
                    boxStyle.underlineAccent && isActive ? `underline ${boxStyle.underlineColor || accentColor} 3px` : undefined,
                  textUnderlineOffset: boxStyle.underlineAccent ? '6px' : undefined,
                  '--alaap-dur': `${Math.max(1.0, word.alaap_duration || 1.8)}s`,
                }}
              >
                {dec.promptPrefix && wIdx === 0 && (
                  <span className="text-emerald-400 mr-1.5 font-mono">{dec.promptPrefix}</span>
                )}
                {display}
                {dec.recAccentDot && isHero && (
                  <span className="inline-block w-2 h-2 rounded-full bg-red-500 ml-1 align-super shadow-[0_0_8px_rgba(239,68,68,0.9)] ls-rec-pulse" />
                )}
                {revealMode === 'typewriter_cursor' && isActive && (
                  <span className="inline-block w-[2px] h-[0.82em] bg-current ml-0.5 align-middle ls-cursor-blink" />
                )}
              </span>
            </span>
          );
        })}
      </div>
    );
  };

  const hasCardContainer =
    ['comic_box', 'dialogue_card', 'glass_pill', 'magazine_rule', 'polaroid_tape', 'terminal_box', 'shayari_card'].includes(
      layoutMode
    ) || (boxStyle.bg && boxStyle.bg !== 'transparent');

  const containerTransform = [
    boxStyle.skewX ? `skewX(${boxStyle.skewX}deg)` : '',
    boxStyle.rotateDeg ? `rotate(${boxStyle.rotateDeg}deg)` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col items-center gap-2 w-full">
      <div
        className={`relative inline-block max-w-full ${boxStyle.bgClass || ''}`}
        style={
          hasCardContainer
            ? {
                background: boxStyle.bg,
                border: boxStyle.border,
                boxShadow: boxStyle.offsetShadow,
                borderRadius: boxStyle.radius,
                padding: boxStyle.padding,
                transform: containerTransform || undefined,
                backdropFilter: boxStyle.glassBlur ? 'blur(12px)' : undefined,
                WebkitBackdropFilter: boxStyle.glassBlur ? 'blur(12px)' : undefined,
              }
            : { padding: boxStyle.padding || '4px 8px' }
        }
      >
        {/* Translucent washi tape strips on polaroid layout */}
        {dec.washiTape && (
          <>
            <span className="pointer-events-none absolute -top-2.5 left-3 w-10 h-3.5 bg-amber-100/75 rotate-[-14deg] border border-black/10" />
            <span className="pointer-events-none absolute -top-2.5 right-3 w-10 h-3.5 bg-amber-100/75 rotate-[12deg] border border-black/10" />
          </>
        )}

        {/* Delicate corner filigree dots on shayari/billboard cards */}
        {dec.cornerDots && (
          <>
            <span className="pointer-events-none absolute top-1.5 left-1.5 w-1.5 h-1.5 rounded-full bg-amber-300/80" />
            <span className="pointer-events-none absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-300/80" />
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 w-1.5 h-1.5 rounded-full bg-amber-300/80" />
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-300/80" />
          </>
        )}

        {/* Magazine uppercase kicker + hairline rule */}
        {layoutMode === 'magazine_rule' && (
          <div className="mb-1.5 pb-1 border-b border-white/25 text-[9px] tracking-[0.26em] text-amber-200/90 uppercase font-semibold text-center">
            {dec.kickerText || 'FEATURED LYRIC'}
          </div>
        )}

        {renderWords()}

        {dec.cinematicAccent && (
          <div className="relative h-5 mt-2" aria-hidden="true">
            <div className="absolute left-1/2 -translate-x-1/2 top-2 w-16 h-1 rounded-full bg-fuchsia-400/90" />
            <div className="absolute right-3 top-1 w-2.5 h-2.5 rounded-full bg-amber-400" />
          </div>
        )}

        {stackSubtitle.text && (
          <div
            className="mt-1.5 text-[12px] opacity-85 font-medium leading-snug"
            style={{
              fontFamily: stackSubtitle.isDeva
                ? `"${devanagariFont}", sans-serif`
                : `"${latinFont}", sans-serif`,
              color: layoutMode === 'comic_box' || layoutMode === 'dialogue_card' || layoutMode === 'polaroid_tape'
                ? '#27272a'
                : '#f4f4f5',
            }}
          >
            {stackSubtitle.text}
          </div>
        )}
      </div>

      {/* Floating pill callout badge like the halo reel ("Turn on sound") */}
      {dec.floatingBadgeText && (
        <div className="mt-1">
          <FloatingBadgeCallout text={dec.floatingBadgeText} />
        </div>
      )}
    </div>
  );
}
