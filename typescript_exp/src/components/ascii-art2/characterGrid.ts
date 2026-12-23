const SPACE = 32;

/**
 * One frame of characters. Nearly every cell is a single UTF-16 unit, so cells
 * live in a typed array and turn into strings a row at a time. Code 0 marks the
 * exceptions: graphemes with combining marks, and the historical `undefined`.
 */
export class CharacterGrid {
  readonly codes: Uint16Array;
  readonly special = new Map<number, string>();

  constructor(readonly cols: number, readonly rows: number) {
    this.codes = new Uint16Array(cols * rows).fill(SPACE);
  }

  set(index: number, value: unknown) {
    const text = String(value);
    if (text.length === 1 && text !== '\0') {
      this.codes[index] = text.charCodeAt(0);
      return;
    }
    this.codes[index] = 0;
    this.special.set(index, text);
  }

  text(row: number, start: number, end: number): string {
    const from = row * this.cols + start;
    const to = row * this.cols + end;
    const plain = String.fromCharCode.apply(null, this.codes.subarray(from, to) as unknown as number[]);
    if (plain.indexOf('\0') === -1) {
      return plain;
    }

    let value = '';
    for (let index = from; index < to; index += 1) {
      const code = this.codes[index];
      value += code ? String.fromCharCode(code) : this.special.get(index) ?? 'undefined';
    }
    return value;
  }
}
