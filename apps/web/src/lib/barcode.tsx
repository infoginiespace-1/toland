/**
 * Self-contained Code-128 (Subset B) Vector SVG Barcode Generator.
 * Industry-standard for retail garment SKUs, logistics & inventory scanning.
 * Generates high-contrast, razor-sharp scannable 1D barcodes for thermal & laser printers.
 */

// Code 128 pattern dictionary for values 0..106
// Each entry represents the width of alternating bars and spaces (total 6 digits, e.g. "212222" = 2 bar, 1 space, 2 bar, 2 space, 2 bar, 2 space)
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 0-9
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10-19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20-29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40-49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50-59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60-69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80-89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90-99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112' // 100-106 (106 is Stop pattern)
];

const START_CODE_B = 104;
const STOP_CODE = 106;

export function encodeCode128B(text: string): { modules: boolean[]; checksum: number } {
  const clean = text.trim() || 'TLD-DENIM';
  const values: number[] = [START_CODE_B];

  // Convert ASCII characters 32..126 into Code 128B values (ascii - 32)
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code >= 32 && code <= 126) {
      values.push(code - 32);
    } else {
      // Fallback for non-ascii
      values.push(63 - 32); // '?'
    }
  }

  // Calculate Checksum: (Start + sum(pos * val)) % 103
  let checksumSum = values[0];
  for (let i = 1; i < values.length; i++) {
    checksumSum += i * values[i];
  }
  const checksum = checksumSum % 103;
  values.push(checksum);
  values.push(STOP_CODE);

  // Translate into alternating bar/space modules
  const modules: boolean[] = [];

  // Quiet zone at start (10 modules)
  for (let i = 0; i < 10; i++) modules.push(false);

  for (const val of values) {
    const pattern = CODE128_PATTERNS[val] || '212222';
    let isBar = true;
    for (let p = 0; p < pattern.length; p++) {
      const width = parseInt(pattern[p], 10);
      for (let w = 0; w < width; w++) {
        modules.push(isBar);
      }
      isBar = !isBar;
    }
  }

  // Quiet zone at end (10 modules)
  for (let i = 0; i < 10; i++) modules.push(false);

  return { modules, checksum };
}

export interface BarcodeRenderOptions {
  height?: number;
  barWidth?: number;
  showText?: boolean;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 48,
  barWidth = 1.4,
  showText = true,
  className = '',
}: {
  value: string;
  height?: number;
  barWidth?: number;
  showText?: boolean;
  className?: string;
}) {
  const cleanVal = (value || 'TLD-DENIM').toUpperCase();
  const { modules } = encodeCode128B(cleanVal);
  const totalWidth = modules.length * barWidth;

  // Group continuous bars into SVG rects for performance & rendering clarity
  const rects: Array<{ x: number; width: number }> = [];
  let currentStart: number | null = null;

  for (let i = 0; i < modules.length; i++) {
    if (modules[i]) {
      if (currentStart === null) currentStart = i;
    } else {
      if (currentStart !== null) {
        rects.push({
          x: currentStart * barWidth,
          width: (i - currentStart) * barWidth,
        });
        currentStart = null;
      }
    }
  }

  if (currentStart !== null) {
    rects.push({
      x: currentStart * barWidth,
      width: (modules.length - currentStart) * barWidth,
    });
  }

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        width={totalWidth}
        height={height}
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-auto max-w-full"
      >
        <rect x="0" y="0" width={totalWidth} height={height} fill="#ffffff" />
        {rects.map((r, idx) => (
          <rect
            key={idx}
            x={r.x}
            y={0}
            width={r.width}
            height={height}
            fill="#000000"
          />
        ))}
      </svg>
      {showText && (
        <span className="font-mono text-[10px] tracking-[0.2em] font-extrabold text-black mt-0.5">
          {cleanVal}
        </span>
      )}
    </div>
  );
}
