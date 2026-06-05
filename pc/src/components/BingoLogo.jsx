import React from 'react';

/**
 * Bingo Logo Component
 * Renders the red circle "B" logo with optional "Bingo" text.
 * 
 * @param {number} size - Size of the circle in px (default: 36)
 * @param {boolean} showText - Whether to show "Bingo" text beside the logo
 * @param {number} fontSize - Font size for the text (default: 26)
 * @param {string} className - Additional CSS class
 */
export default function BingoLogo({ size = 36, showText = true, fontSize = 26, className = '', style = {} }) {
  const circleSize = size;
  const letterSize = circleSize * 0.5;

  return (
    <div className={`bingo-logo ${className}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', ...style }}>
      {/* Red Circle with B */}
      <div style={{
        width: circleSize,
        height: circleSize,
        borderRadius: '50%',
        background: '#e50914',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        boxShadow: '0 2px 12px rgba(229, 9, 20, 0.4)',
      }}>
        <span style={{
          color: '#fff',
          fontFamily: "'Outfit', sans-serif",
          fontWeight: 900,
          fontSize: letterSize,
          lineHeight: 1,
          letterSpacing: '-0.5px',
        }}>B</span>
      </div>

      {/* "Bingo" text */}
      {showText && (
        <span className="bingo-logo-text" style={{
          fontFamily: "'Outfit', sans-serif",
          fontWeight: 800,
          fontSize: fontSize,
          letterSpacing: '-0.5px',
          lineHeight: 1,
        }}>
          Bingo
        </span>
      )}
    </div>
  );
}
