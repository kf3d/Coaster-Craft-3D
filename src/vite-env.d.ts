/// <reference types="vite/client" />

interface CoasterDesktopBridge {
  isDesktop: boolean;
  platform: string;
  getPendingProjectFile: () => Promise<{ filename: string; content: string } | null>;
  onOpenProjectFile: (
    callback: (payload: { filename: string; content: string }) => void
  ) => () => void;
}

interface Window {
  coasterDesktop?: CoasterDesktopBridge;
}

declare module 'opentype.js' {
  export interface PathCommand {
    type: 'M' | 'L' | 'Q' | 'C' | 'Z';
    x: number;
    y: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }

  export interface Path {
    commands: PathCommand[];
  }

  export interface Glyph {
    advanceWidth?: number;
    getPath(x: number, y: number, fontSize: number): Path;
  }

  export interface Font {
    unitsPerEm: number;
    charToGlyph(char: string): Glyph;
  }

  export function parse(buffer: ArrayBuffer): Font;
  export default { parse };
}
