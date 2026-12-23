import { QRCode, QRErrorCorrectLevel } from './qrcode';

const LEVELS = {
  L: QRErrorCorrectLevel.L,
  M: QRErrorCorrectLevel.M,
  Q: QRErrorCorrectLevel.Q,
  H: QRErrorCorrectLevel.H,
} as const;

/** Minimal shape of the vendored encoder (it is untyped by design). */
const QrCode = QRCode as unknown as new (typeNumber: number, errorCorrectLevel: number) => {
  addData(data: string): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
};

/**
 * Builds a QR module matrix (true = dark) for the given text. The vendored
 * encoder picks the smallest version that fits, so short invite links stay
 * scannable at small sizes.
 */
export function makeQrMatrix(text: string, errorLevel: keyof typeof LEVELS = 'M'): boolean[][] {
  const qr = new QrCode(-1, LEVELS[errorLevel]);
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const matrix: boolean[][] = [];
  for (let row = 0; row < count; row += 1) {
    const line: boolean[] = [];
    for (let col = 0; col < count; col += 1) line.push(Boolean(qr.isDark(row, col)));
    matrix.push(line);
  }
  return matrix;
}
