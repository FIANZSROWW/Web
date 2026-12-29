import React from 'react';
import InkRidges from './ui/ink-ridges';
import { useTheme } from '../context/ThemeContext';

/**
 * Scenery behind the app. Both scenes are misty blue-teal landscapes with a warm
 * lamp-like sun; "Malam" is deeper and moodier, "Fajar" is a paler dawn.
 * UI surfaces are dark glass in both, so only the scenery changes.
 */
export const AppBackground: React.FC = () => {
  const { theme, seed, layers, drift, sun, birds } = useTheme();

  const isLight = theme === 'light';
  // Palet hangat "Glass Coral": krem/persik (Fajar) dan terakota gelap (Malam)
  const paper = isLight ? '#f2bca3' : '#6b2d20';
  const ink = isLight ? '#b5523a' : '#1b0b08';
  const mist = isLight ? '#fff1e8' : '#d99b82';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      style={{ backgroundColor: paper, transition: 'background-color 600ms ease' }}
    >
      <InkRidges
        paperColor={paper}
        inkColor={ink}
        mistColor={mist}
        sunColor={isLight ? '#ff7a59' : '#ff8a5c'}
        moon={false}
        sun={sun}
        seed={seed}
        layers={layers}
        drift={Math.max(0.035, drift)}
        birds={birds}
        horizon={0.62}
        mist={0.72}
        parallax={0}
        paintIn={1800}
        clouds={0.3}
        sunPosition={[0.36, 0.9]}
        sunSize={0.05}
        glow={0.35}
        grain={0.12}
        scrollDepth={0}
        dprCap={0.6}
        maxFps={30}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />

      {/* Depth: sky stays luminous, the ground sinks into deep blue so text sits on calm tone */}
      <div
        className="absolute inset-0"
        style={{
          background: isLight
            ? 'linear-gradient(135deg, rgba(255,246,240,0.58) 0%, rgba(255,218,200,0.26) 52%, rgba(214,102,74,0.34) 100%)'
            : 'linear-gradient(to bottom, rgba(34,12,8,0.32) 0%, rgba(34,12,8,0.46) 45%, rgba(22,7,5,0.82) 100%)',
        }}
      />
      {/* Warm ground light, echoing the lit window in the reference */}
      <div
        className="absolute inset-x-0 bottom-0 h-1/2"
        style={{
          background:
            'radial-gradient(60% 70% at 72% 100%, rgba(255,122,89,0.22) 0%, rgba(255,122,89,0) 70%)',
        }}
      />
    </div>
  );
};
