import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import {
  BRAND_COLORS,
  BRAND_ICONS_PLUGIN_NAME,
  BRAND_PNG_ICONS,
  brandIconsPlugin,
  crc32,
  encodePngRgb,
  MARK_SHAPES,
  MARK_VIEWBOX,
  pathData,
  PNG_SIGNATURE,
  rasterizeMark,
  renderMarkPng,
} from "../tools/brand/icons.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = join(ROOT, "apps/web/public");

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

const SVG_FILES = ["logo.svg", "logo-mono.svg", "favicon.svg"];

/** Glyph path data of the wordmark (letter-local coordinates). */
const GLYPHS = {
  I: "M0 0L7 0L7 36L0 36Z",
  N: "M0 36L0 0L9 0L21 22L21 0L28 0L28 36L19 36L7 14L7 36Z",
  T: "M0 0L26 0L26 7L16.5 7L16.5 36L9.5 36L9.5 7L0 7Z",
  A: "M0 36L9 0L16 0L25 36L18 36L16 28L9 28L7 36ZM10.25 23L14.75 23L12.5 14Z",
  L: "M0 0L7 0L7 29L22 29L22 36L0 36Z",
  U: "M0 0L7 0L7 29L19 29L19 0L26 0L26 30L20 36L6 36L0 30Z",
  O: "M6 0L22 0L28 6L28 30L22 36L6 36L0 30L0 6ZM7 7L21 7L21 29L7 29Z",
  TRACK: "M0 0L4 0L13 36L9 36Z",
} as const;

/** "INITIAL AUTO" followed by two track lines, with their x offsets. */
const WORDMARK: readonly [keyof typeof GLYPHS, number][] = [
  ["I", 0],
  ["N", 12],
  ["I", 45],
  ["T", 57],
  ["I", 88],
  ["A", 100],
  ["L", 130],
  ["A", 168],
  ["U", 198],
  ["T", 229],
  ["O", 260],
  ["TRACK", 294],
  ["TRACK", 301],
];

function paths(svg: string): { transform: string | undefined; d: string }[] {
  return [...svg.matchAll(/<path\b([^>]*)\/>/g)].map((match) => {
    const attrs = match[1] ?? "";
    return {
      transform: /transform="([^"]+)"/.exec(attrs)?.[1],
      d: /\bd="([^"]+)"/.exec(attrs)?.[1] ?? "",
    };
  });
}

describe("brand SVG files", () => {
  it.each(SVG_FILES)("%s exists, is accessible and self-contained", (file) => {
    const svg = read(`apps/web/public/${file}`);
    expect(svg.startsWith("<svg ")).toBe(true);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toMatch(/viewBox="0 0 \d+ \d+"/);
    expect(svg).toContain('role="img"');
    expect(svg).toMatch(/<title id="[\w-]+">INITIAL AUTO<\/title>/);
    // No active content, no external references, no fonts: safe as <img> and inline.
    expect(svg).not.toMatch(/<script|<foreignObject|<image|<use|<style|<text|@import/i);
    expect(svg).not.toMatch(/\son\w+\s*=/i);
    expect(svg).not.toMatch(/href\s*=/i);
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|data:|javascript:/i);
  });

  it("logo.svg draws the INITIAL AUTO wordmark and the track lines as outlined paths", () => {
    const found = paths(read("apps/web/public/logo.svg"));
    expect(found).toEqual(
      WORDMARK.map(([glyph, x]) => ({ transform: `translate(${x} 0)`, d: GLYPHS[glyph] })),
    );
    const svg = read("apps/web/public/logo.svg");
    expect(svg).toContain('viewBox="0 0 314 36"');
    expect(svg).toContain(`fill="${BRAND_COLORS.editorial}"`);
    expect(svg).toContain(`fill="${BRAND_COLORS.signal}"`);
  });

  it("logo-mono.svg has the same geometry in a single color (currentColor)", () => {
    const mono = read("apps/web/public/logo-mono.svg");
    expect(paths(mono)).toEqual(paths(read("apps/web/public/logo.svg")));
    expect(mono).toContain('fill="currentColor"');
    expect(mono).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("favicon.svg is drawn from MARK_SHAPES (same geometry as the PNG icons)", () => {
    const svg = read("apps/web/public/favicon.svg");
    expect(svg).toContain(`viewBox="0 0 ${MARK_VIEWBOX} ${MARK_VIEWBOX}"`);
    expect(svg).toContain(`fill="${BRAND_COLORS.carbon}"`);
    expect(paths(svg).map((p) => p.d)).toEqual(MARK_SHAPES.map((shape) => pathData(shape.rings)));
    for (const shape of MARK_SHAPES) {
      expect(svg).toContain(`fill="${shape.color}"`);
    }
  });

  it("keeps the mark inside the grid with a safe margin", () => {
    for (const shape of MARK_SHAPES) {
      for (const ring of shape.rings) {
        for (const [x, y] of ring) {
          expect(x).toBeGreaterThanOrEqual(6);
          expect(x).toBeLessThanOrEqual(MARK_VIEWBOX - 6);
          expect(y).toBeGreaterThanOrEqual(6);
          expect(y).toBeLessThanOrEqual(MARK_VIEWBOX - 6);
        }
      }
    }
  });
});

describe("PNG icons (generated from the mark)", () => {
  function decode(png: Buffer) {
    expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(2);
    const idatLength = png.readUInt32BE(33);
    expect(png.toString("ascii", 37, 41)).toBe("IDAT");
    const raw = inflateSync(png.subarray(41, 41 + idatLength));
    const stride = width * 3 + 1;
    expect(raw.length).toBe(stride * height);
    return {
      width,
      height,
      pixel(x: number, y: number): string {
        const o = y * stride + 1 + x * 3;
        return `#${[raw[o], raw[o + 1], raw[o + 2]].map((v) => (v ?? 0).toString(16).padStart(2, "0")).join("")}`;
      },
    };
  }

  it("implements the standard CRC-32 used by PNG chunks", () => {
    expect(crc32(Buffer.from("IEND", "ascii"))).toBe(0xae426082);
    expect(crc32(Buffer.from("123456789", "ascii"))).toBe(0xcbf43926);
  });

  it("encodes a valid PNG ending with an IEND chunk", () => {
    const png = encodePngRgb(2, 1, new Uint8Array([255, 0, 0, 0, 0, 255]));
    const image = decode(png);
    expect([image.width, image.height]).toEqual([2, 1]);
    expect([image.pixel(0, 0), image.pixel(1, 0)]).toEqual(["#ff0000", "#0000ff"]);
    expect(png.subarray(-12).equals(Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]))).toBe(true);
    expect(() => encodePngRgb(2, 2, new Uint8Array(3))).toThrow(RangeError);
  });

  it("renders the 180 × 180 apple-touch-icon with the brand colors in the right places", () => {
    const image = decode(renderMarkPng(180));
    expect([image.width, image.height]).toEqual([180, 180]);
    const at = (x: number, y: number) =>
      image.pixel(Math.floor((x * 180) / MARK_VIEWBOX), Math.floor((y * 180) / MARK_VIEWBOX));
    expect(at(1, 1)).toBe(BRAND_COLORS.carbon); // full-bleed background
    expect(at(12.5, 32)).toBe(BRAND_COLORS.editorial); // stem of the I
    expect(at(23, 46)).toBe(BRAND_COLORS.editorial); // left leg of the A
    expect(at(31.5, 33.5)).toBe(BRAND_COLORS.carbon); // counter (hole) of the A
    expect(at(44, 32)).toBe(BRAND_COLORS.signal); // first track line
    expect(at(49, 32)).toBe(BRAND_COLORS.signal); // second track line
  });

  it("rejects invalid sizes", () => {
    expect(() => rasterizeMark(0)).toThrow(RangeError);
    expect(() => rasterizeMark(2048)).toThrow(RangeError);
    expect(() => rasterizeMark(1.5)).toThrow(RangeError);
  });

  it("is registered in vite.config.ts and emits every icon in the build", async () => {
    const mod = (await import(join(ROOT, "vite.config.ts"))) as { default: { plugins: unknown[] } };
    const names = (mod.default.plugins.flat(Infinity) as { name?: string }[]).map((p) => p?.name);
    expect(names).toContain(BRAND_ICONS_PLUGIN_NAME);

    const plugin = brandIconsPlugin();
    const emitFile = vi.fn();
    const hook = plugin.generateBundle as unknown as (this: unknown, ...args: unknown[]) => void;
    hook.call({ emitFile }, {}, {}, false);
    expect(emitFile.mock.calls.map(([file]) => (file as { fileName: string }).fileName)).toEqual(
      BRAND_PNG_ICONS.map((icon) => icon.fileName),
    );
    for (const [file] of emitFile.mock.calls) {
      const { fileName, source, type } = file as { fileName: string; source: Buffer; type: string };
      const size = BRAND_PNG_ICONS.find((icon) => icon.fileName === fileName)?.size;
      expect(type).toBe("asset");
      expect(source.readUInt32BE(16)).toBe(size);
    }
  }, 30_000);

  it("serves the icons in the dev server and passes other requests through", () => {
    const plugin = brandIconsPlugin();
    let middleware: ((req: { url?: string }, res: unknown, next: () => void) => void) | undefined;
    const server = { middlewares: { use: (fn: typeof middleware) => (middleware = fn) } };
    (plugin.configureServer as unknown as (s: unknown) => void)(server);
    expect(middleware).toBeTypeOf("function");

    const res = { statusCode: 0, headers: {} as Record<string, string>, body: undefined as unknown };
    const response = {
      set statusCode(v: number) {
        res.statusCode = v;
      },
      setHeader: (k: string, v: string) => (res.headers[k] = v),
      end: (body: unknown) => (res.body = body),
    };
    const next = vi.fn();
    middleware?.({ url: "/apple-touch-icon.png?v=1" }, response, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toBe("image/png");
    expect((res.body as Buffer).readUInt32BE(16)).toBe(180);

    middleware?.({ url: "/src/main.tsx" }, response, next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe("web app manifest and index.html", () => {
  const manifest = JSON.parse(read("apps/web/public/manifest.webmanifest")) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    background_color: string;
    theme_color: string;
    icons: { src: string; sizes: string; type: string }[];
  };

  it("describes the app with brand colors", () => {
    expect(manifest.name).toBe("INITIAL AUTO — Beyond the Bodywork");
    expect(manifest.short_name).toBe("INITIAL AUTO");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.background_color).toBe(BRAND_COLORS.carbon);
    expect(manifest.theme_color).toBe(BRAND_COLORS.carbon);
  });

  it("only references icons that exist in public/ or are generated by the plugin", () => {
    const generated = new Map<string, number>(BRAND_PNG_ICONS.map((icon) => [`/${icon.fileName}`, icon.size]));
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    for (const icon of manifest.icons) {
      expect(icon.src).toMatch(/^\/[\w.-]+$/);
      const size = generated.get(icon.src);
      if (size) {
        expect(icon.sizes).toBe(`${size}x${size}`);
        expect(icon.type).toBe("image/png");
      } else {
        expect(existsSync(join(PUBLIC, icon.src.slice(1))), icon.src).toBe(true);
      }
    }
    expect(manifest.icons.some((icon) => icon.sizes === "512x512")).toBe(true);
  });

  it("index.html links the favicon, apple-touch-icon, manifest and theme color", () => {
    const html = read("apps/web/index.html");
    expect(html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain(`<meta name="theme-color" content="${BRAND_COLORS.carbon}" />`);
    expect(BRAND_PNG_ICONS.map((icon) => icon.fileName)).toContain("apple-touch-icon.png");
  });
});

describe("CREDITS.md", () => {
  const credits = read("CREDITS.md");

  it.each([
    "apps/web/public/logo.svg",
    "apps/web/public/logo-mono.svg",
    "apps/web/public/favicon.svg",
    "apple-touch-icon.png",
    "apps/web/public/manifest.webmanifest",
    "tools/brand/icons.ts",
  ])("registers %s", (asset) => {
    expect(credits).toContain(asset);
  });

  it("declares the brand assets as original MIT work without third-party marks", () => {
    expect(credits).toMatch(/original work/i);
    expect(credits).toContain("MIT");
    expect(credits).toMatch(/no third-party logo, trademark/i);
  });
});
