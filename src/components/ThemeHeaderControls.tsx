import React from 'react';
import { Sun, Moon, Palette, RotateCcw } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export const ThemeHeaderControls: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { theme, toggleTheme, paintAnotherRange, setShowCustomizer } = useTheme();
  const isLight = theme === 'light';

  return (
    <div className="flex items-center gap-1.5">
      {/* 1. Direct Dark / Light scene toggle */}
      <button
        type="button"
        onClick={toggleTheme}
        title={isLight ? 'Ganti ke Tema Gelap (Malam)' : 'Ganti ke Tema Cerah (Fajar)'}
        aria-label={isLight ? 'Ganti ke tema gelap' : 'Ganti ke tema cerah'}
        className="icon-chip"
      >
        {isLight ? (
          <>
            <Sun className="w-3.5 h-3.5 text-lamp" />
            {!compact && <span>Fajar</span>}
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-mist" />
            {!compact && <span>Malam</span>}
          </>
        )}
      </button>

      {/* 2. Repaint mountain seed */}
      <button
        type="button"
        onClick={paintAnotherRange}
        title="Lukis Ulang Pegunungan (Ganti Gunung Baru)"
        aria-label="Lukis ulang pegunungan"
        className="icon-chip !px-0 w-8"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>

      {/* 3. Open detailed customizer modal */}
      <button
        type="button"
        onClick={() => setShowCustomizer(true)}
        title="Kustomisasi Background UI & Tema"
        aria-label="Kustomisasi latar dan tema"
        className="icon-chip !px-0 w-8"
      >
        <Palette className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
