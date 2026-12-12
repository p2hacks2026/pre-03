import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { BodyPattern } from '../types';

// 天体の柄（#14）。写真から作った白黒の素材に、天体の色を掛けて球に貼る。
// 濃い所は天体の色を暗く、薄い所は白寄りに明るくするので、どの色を選んでも柄が残る。
// 素材は public/textures/（出典は同じ場所の README.md）。

type Pattern = Exclude<BodyPattern, 'none'>;

const SOURCES: Record<Pattern, string> = {
  stripe: 'textures/stripe.jpg',
  spot: 'textures/spot.jpg',
  cloud: 'textures/cloud.jpg',
  swirl: 'textures/swirl.jpg',
  land: 'textures/land.jpg',
  crater: 'textures/crater.jpg',
  crack: 'textures/crack.jpg',
  groove: 'textures/groove.jpg',
  volcano: 'textures/volcano.jpg',
};

/** 表面の凹凸が見どころの柄（濃淡を凹凸にも使う） */
const BUMPY: ReadonlySet<Pattern> = new Set(['spot', 'crater', 'crack', 'groove']);

/** 濃い所の明るさ（天体の色に掛ける割合） */
const DARK = 0.18;
/** 薄い所で、天体の色を白に近づける割合 */
const LIGHT = 0.45;
/** 明るさの幅を広げるとき、上下で外す割合 */
const LEVEL_CLIP = 0.01;

type Gray = {
  width: number;
  height: number;
  /** 0〜255 の濃淡。上下 1% を外して、0〜255 いっぱいに広げてある */
  values: Uint8ClampedArray;
  /** 凹凸に使う白黒のテクスチャ（柄ごとに1つを使い回す） */
  bump: THREE.CanvasTexture;
};

const grays = new Map<Pattern, Promise<Gray>>();
const loadedGrays = new Map<Pattern, Gray>();

function loadGray(pattern: Pattern): Promise<Gray> {
  let promise = grays.get(pattern);
  if (!promise) {
    promise = (async () => {
      const image = new Image();
      image.src = `${import.meta.env.BASE_URL}${SOURCES[pattern]}`;
      await image.decode();
      const { width, height } = image;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, width, height);
      const values = new Uint8ClampedArray(width * height);
      const histogram = new Uint32Array(256);
      for (let i = 0; i < values.length; i++) {
        const p = i * 4;
        const v = Math.round(0.2126 * pixels.data[p] + 0.7152 * pixels.data[p + 1] + 0.0722 * pixels.data[p + 2]);
        values[i] = v;
        histogram[v]++;
      }
      // 写真ごとの明るさの違いをならす（暗い写真でも柄がはっきり出るように）
      const level = (fraction: number) => {
        let count = 0;
        for (let v = 0; v < 256; v++) {
          count += histogram[v];
          if (count >= values.length * fraction) return v;
        }
        return 255;
      };
      const low = level(LEVEL_CLIP);
      const high = Math.max(low + 1, level(1 - LEVEL_CLIP));
      for (let i = 0; i < values.length; i++) {
        const v = ((values[i] - low) * 255) / (high - low);
        values[i] = v;
        pixels.data.set([values[i], values[i], values[i], 255], i * 4);
      }
      context.putImageData(pixels, 0, 0);
      const bump = new THREE.CanvasTexture(canvas);
      const gray = { width, height, values, bump };
      loadedGrays.set(pattern, gray);
      return gray;
    })();
    // 読めなかったら、次に使うときにもう一度読む
    promise.catch(() => grays.delete(pattern));
    grays.set(pattern, promise);
  }
  return promise;
}

/** 柄と色の組み合わせごとに、色を塗ったテクスチャを1つだけ作り、使う天体がなくなったら捨てる */
const tinted = new Map<string, { texture: THREE.CanvasTexture; users: number }>();

function acquireTinted(pattern: Pattern, color: string, gray: Gray): THREE.CanvasTexture {
  const key = `${pattern}|${color.toLowerCase()}`;
  const entry = tinted.get(key);
  if (entry) {
    entry.users++;
    return entry.texture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = gray.width;
  canvas.height = gray.height;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(gray.width, gray.height);
  // THREE.Color は色をリニアRGBで持つ。濃淡はリニアのまま計算し、Canvas に書く前に sRGB へ戻す
  // （テクスチャは sRGB として読むので、戻さないと選んだ色より暗くなる）
  const c = new THREE.Color(color);
  const base = [c.r, c.g, c.b];
  const dark = base.map((v) => v * DARK);
  const light = base.map((v) => v + (1 - v) * LIGHT);
  // 灰色の濃さ（0〜255）ごとの色を先に作っておく
  const shade = new Uint8ClampedArray(256 * 3);
  const out = new THREE.Color();
  for (let g = 0; g < 256; g++) {
    const t = g / 255;
    const [from, to, amount] = t < 0.5 ? [dark, base, t * 2] : [base, light, (t - 0.5) * 2];
    out.setRGB(
      from[0] + (to[0] - from[0]) * amount,
      from[1] + (to[1] - from[1]) * amount,
      from[2] + (to[2] - from[2]) * amount,
      THREE.LinearSRGBColorSpace,
    );
    const srgb = out.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
    shade[g * 3] = Math.round(srgb.r * 255);
    shade[g * 3 + 1] = Math.round(srgb.g * 255);
    shade[g * 3 + 2] = Math.round(srgb.b * 255);
  }
  for (let i = 0; i < gray.values.length; i++) {
    const g = gray.values[i] * 3;
    const p = i * 4;
    image.data[p] = shade[g];
    image.data[p + 1] = shade[g + 1];
    image.data[p + 2] = shade[g + 2];
    image.data[p + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  tinted.set(key, { texture, users: 1 });
  return texture;
}

function releaseTinted(pattern: Pattern, color: string) {
  const key = `${pattern}|${color.toLowerCase()}`;
  const entry = tinted.get(key);
  if (!entry || --entry.users > 0) return;
  entry.texture.dispose();
  tinted.delete(key);
}

export type PatternTextures = { map: THREE.Texture; bump: THREE.Texture | null };

/**
 * 柄のテクスチャ。柄がない（'none'）ときと、素材を読み込むまでは null（色だけの球を出す）。
 * 凹凸はまだら（クレーター）だけに付ける
 */
export function usePatternTextures(pattern: BodyPattern, color: string): PatternTextures | null {
  const [gray, setGray] = useState<Gray | null>(() => pattern === 'none' ? null : loadedGrays.get(pattern) ?? null);
  const [textures, setTextures] = useState<PatternTextures | null>(null);

  useEffect(() => {
    if (pattern === 'none') {
      setGray(null);
      return;
    }
    let alive = true;
    loadGray(pattern).then((next) => { if (alive) setGray(next); }, () => {
      // 素材を読めなくても、色だけの球で表示を続ける
      if (alive) setGray(null);
    });
    return () => { alive = false; };
  }, [pattern]);

  useEffect(() => {
    if (pattern === 'none' || !gray || loadedGrays.get(pattern) !== gray) {
      setTextures(null);
      return;
    }
    const map = acquireTinted(pattern, color, gray);
    setTextures({ map, bump: BUMPY.has(pattern) ? gray.bump : null });
    return () => releaseTinted(pattern, color);
  }, [pattern, color, gray]);

  return textures;
}

/** 同じ柄でも天体ごとに模様の見え方を変える（球の向きを、天体の ID から決める） */
export function patternTurn(id: string): [number, number, number] {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  const turn = ((hash >>> 0) % 3600) / 3600;
  // 半分の天体は上下を逆にする（しまの帯は横のまま）
  return [(hash & 0x10000) ? Math.PI : 0, turn * 2 * Math.PI, 0];
}
