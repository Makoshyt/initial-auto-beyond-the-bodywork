/**
 * INITIAL AUTO brand mark: geometry (single source of truth), a dependency-free
 * rasterizer + PNG encoder and a Vite plugin that serves/emits the PNG icons
 * (apple-touch-icon and web app manifest icons).
 *
 * Why generated: the project's tooling cannot commit binary files, and PNG
 * icons must match public/favicon.svg exactly. Both are derived from
 * MARK_SHAPES below (checked by tests/brand-identity.test.ts).
 *
 * This file has no relative imports on purpose: vite.config.ts loads it
 * directly. Original work, MIT (see CREDITS.md).
 */
import { deflateSync } from "node:zlib";
import type { Plugin } from "vite";

export type Point = readonly [number, number];
export type Ring = readonly Point[];

export interface MarkShape {
  readonly id: string;
  /** Hex color (#rrggbb), same values as apps/web/src/design/tokens.ts. */
  readonly color: string;
  /** Closed polygons; filled with the even-odd rule (inner rings are holes). */
  readonly rings: readonly Ring[];
}

/** Brand colors (mirror of the design-token palette). */
export const BRAND_COLORS = {
  carbon: "#0a0a0a",
  editorial: "#f4f4f0",
  signal: "#e32636",
} as const;

/** The mark is drawn on a 64 × 64 grid. */
export const MARK_VIEWBOX = 64;

/** Corner radius of the favicon tile (the PNG icons are full-bleed squares). */
export const FAVICON_CORNER_RADIUS = 12;

/**
 * "IA" monogram followed by two track lines parallel to the right leg of the A
 * (slope 1:4), evoking lane markings on a race track. Painted in order.
 */
export const MARK_SHAPES: readonly MarkShape[] = [
  {
    id: "letter-i",
    color: BRAND_COLORS.editorial,
    rings: [
      [
        [9, 14],
        [16, 14],
        [16, 50],
        [9, 50],
      ],
    ],
  },
  {
    id: "letter-a",
    color: BRAND_COLORS.editorial,
    rings: [
      [
        [19, 50],
        [28, 14],
        [35, 14],
        [44, 50],
        [37, 50],
        [35, 42],
        [28, 42],
        [26, 50],
      ],
      [
        [29.5, 36],
        [33.5, 36],
        [31.5, 28],
      ],
    ],
  },
  {
    id: "track-line-1",
    color: BRAND_COLORS.signal,
    rings: [
      [
        [38, 14],
        [41, 14],
        [50, 50],
        [47, 50],
      ],
    ],
  },
  {
    id: "track-line-2",
    color: BRAND_COLORS.signal,
    rings: [
      [
        [43, 14],
        [46, 14],
        [55, 50],
        [52, 50],
      ],
    ],
  },
];

/** SVG path data for a set of rings: "M9 14L16 14L16 50L9 50Z". */
export function pathData(rings: readonly Ring[]): string {
  return rings.map((ring) => `M${ring.map(([x, y]) => `${x} ${y}`).join("L")}Z`).join("");
}

function insideEvenOdd(rings: readonly Ring[], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings) {
    let previous = ring[ring.length - 1];
    for (const current of ring) {
      if (previous) {
        const [xi, yi] = current;
        const [xj, yj] = previous;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
          inside = !inside;
        }
      }
      previous = current;
    }
  }
  return inside;
}

function hexToRgb(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) throw new Error(`Invalid hex color: ${hex}`);
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
}

/**
 * Rasterizes the mark on a full-bleed carbon square (iOS/Android apply their
 * own mask). Returns RGB bytes, row-major, with `samples × samples` supersampling.
 */
export function rasterizeMark(size: number, samples = 4): Uint8Array {
  if (!Number.isInteger(size) || size < 1 || size > 1024) {
    throw new RangeError(`Icon size must be an integer between 1 and 1024, got ${size}`);
  }
  const background = hexToRgb(BRAND_COLORS.carbon);
  const shapes = MARK_SHAPES.map((shape) => ({ rings: shape.rings, rgb: hexToRgb(shape.color) }));
  const out = new Uint8Array(size * size * 3);
  const scale = MARK_VIEWBOX / size;
  const total = samples * samples;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy++) {
        const y = (py + (sy + 0.5) / samples) * scale;
        for (let sx = 0; sx < samples; sx++) {
          const x = (px + (sx + 0.5) / samples) * scale;
          let color = background;
          for (const shape of shapes) {
            if (insideEvenOdd(shape.rings, x, y)) color = shape.rgb;
          }
          r += color[0];
          g += color[1];
          b += color[2];
        }
      }
      const offset = (py * size + px) * 3;
      out[offset] = Math.round(r / total);
      out[offset + 1] = Math.round(g / total);
      out[offset + 2] = Math.round(b / total);
    }
  }
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 (ISO-HDLC), as required by PNG chunks. */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), Buffer.from(data)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Encodes 8-bit RGB pixels as a PNG (color type 2, no interlace, filter 0). */
export function encodePngRgb(width: number, height: number, rgb: Uint8Array): Buffer {
  if (rgb.length !== width * height * 3) {
    throw new RangeError("Pixel buffer does not match width × height × 3");
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // color type: truecolor RGB
  header[10] = 0; // compression
  header[11] = 0; // filter method
  header[12] = 0; // no interlace

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type: none
    raw.set(rgb.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", new Uint8Array(0)),
  ]);
}

/** PNG of the mark at `size` × `size` pixels. */
export function renderMarkPng(size: number): Buffer {
  return encodePngRgb(size, size, rasterizeMark(size));
}

/** PNG icons generated at dev/build time (referenced by index.html and the manifest). */
export const BRAND_PNG_ICONS = [
  { fileName: "apple-touch-icon.png", size: 180 },
  { fileName: "icon-192.png", size: 192 },
  { fileName: "icon-512.png", size: 512 },
] as const;

export const BRAND_ICONS_PLUGIN_NAME = "initial-auto:brand-icons";

/**
 * Serves the PNG icons in `vite dev` and emits them as assets in `vite build`
 * (root of dist/web, next to the files copied from public/).
 */
export function brandIconsPlugin(): Plugin {
  const cache = new Map<string, Buffer>();
  const get = (fileName: string, size: number): Buffer => {
    let png = cache.get(fileName);
    if (!png) {
      png = renderMarkPng(size);
      cache.set(fileName, png);
    }
    return png;
  };

  return {
    name: BRAND_ICONS_PLUGIN_NAME,
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const icon = BRAND_PNG_ICONS.find((entry) => path === `/${entry.fileName}`);
        if (!icon) {
          next();
          return;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", "image/png");
        res.setHeader("Cache-Control", "no-cache");
        res.end(get(icon.fileName, icon.size));
      });
    },
    generateBundle() {
      for (const icon of BRAND_PNG_ICONS) {
        this.emitFile({ type: "asset", fileName: icon.fileName, source: get(icon.fileName, icon.size) });
      }
    },
  };
}
