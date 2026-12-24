// The few parts of opentype.js this package uses. The library ships no types.
declare module 'opentype.js' {
  interface Path {
    toPathData(decimalPlaces?: number): string;
  }
  export interface Font {
    charToGlyphIndex(character: string): number;
    getAdvanceWidth(text: string, fontSize: number): number;
    getPath(text: string, x: number, y: number, fontSize: number): Path;
    variation: { set(coordinates: Record<string, number>): void };
  }
  const opentype: { parse(buffer: ArrayBuffer): Font };
  export default opentype;
}
