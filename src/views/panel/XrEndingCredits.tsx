import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';
import {
  DEV_ENVIRONMENT,
  DEV_HIGHLIGHTS,
  DEV_STATS,
  ENDING_META,
  PRESENTATION_ROLES,
  TEAM_MEMBERS,
  type TeamMemberCredit,
} from '../../endingCredits';
import { PanelBackdrop } from './PanelAppearance';
import { PanelButton } from './PanelParts';
import { usePanelPlacement } from './usePanelPlacement';

const PANEL_WIDTH = 0.72;
const PANEL_HEIGHT = 0.52;
const SCREEN_WIDTH = 0.66;
const SCREEN_HEIGHT = 0.40;
const CANVAS_WIDTH = 1024;
const CANVAS_HEIGHT = 620;
const CREDITS_DURATION_SECONDS = 42;

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const next = line + ch;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawCircleAvatar(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement | undefined,
  cx: number,
  cy: number,
  radius: number,
  fallbackName: string,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  if (image && image.complete && image.naturalWidth > 0) {
    const aspect = image.naturalWidth / image.naturalHeight;
    const drawW = aspect >= 1 ? radius * 2 * aspect : radius * 2;
    const drawH = aspect >= 1 ? radius * 2 : (radius * 2) / aspect;
    ctx.drawImage(image, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.fillStyle = '#ffd580';
    ctx.font = `700 ${Math.round(radius * 0.8)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(fallbackName.slice(0, 1), cx, cy);
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255, 213, 128, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function renderCreditsRollCanvas(images: Map<TeamMemberCredit['id'], HTMLImageElement>): {
  canvas: HTMLCanvasElement;
  finaleCenterY: number;
} {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = 4200;
  const ctx = canvas.getContext('2d')!;
  const membersById = new Map(TEAM_MEMBERS.map((m) => [m.id, m]));

  let y = 80;
  const padX = 56;
  const roleColRight = 400;
  const personColLeft = 442;
  const personMaxW = CANVAS_WIDTH - padX - personColLeft;

  const drawSectionHeading = (en: string, ja: string) => {
    y += 28;
    ctx.fillStyle = '#ffd580';
    ctx.font = '700 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(en, CANVAS_WIDTH / 2, y);
    y += 34;
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '600 28px sans-serif';
    ctx.fillText(ja, CANVAS_WIDTH / 2, y);
    y += 56;
  };

  // Opening title
  ctx.fillStyle = '#ffd580';
  ctx.font = '600 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${ENDING_META.eventName} · ${ENDING_META.theme}`, CANVAS_WIDTH / 2, y);
  y += 72;

  ctx.fillStyle = '#fff6df';
  ctx.font = '800 84px sans-serif';
  ctx.fillText(ENDING_META.appName, CANVAS_WIDTH / 2, y);
  y += 72;

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 34px sans-serif';
  ctx.fillText(`Team ${ENDING_META.teamName}`, CANVAS_WIDTH / 2, y);
  y += 48;

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 24px sans-serif';
  ctx.fillText(ENDING_META.tagline, CANVAS_WIDTH / 2, y);
  y += 110;

  // Team & roles (borderless 2-column movie credits)
  drawSectionHeading('TEAM & ROLES', 'チームの役割分担');
  for (const member of TEAM_MEMBERS) {
    ctx.font = '400 21px sans-serif';
    const detailLines = wrapText(ctx, member.devDetail, personMaxW);

    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(member.devRole, roleColRight, y + 28);

    drawCircleAvatar(ctx, images.get(member.id), personColLeft + 28, y + 28, 28, member.name);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 28px sans-serif';
    ctx.fillText(member.name, personColLeft + 70, y + 28);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '400 21px sans-serif';
    detailLines.forEach((line, idx) => {
      ctx.fillText(line, personColLeft, y + 72 + idx * 29);
    });

    y += 74 + detailLines.length * 29 + 24;
  }
  y += 56;

  // Presentation day roles (borderless 2-column alignment)
  drawSectionHeading('PRESENTATION DAY', '発表当日の役割分担');
  for (const group of PRESENTATION_ROLES) {
    const rowMidY = y + 26;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(group.role, roleColRight, rowMidY);

    group.memberIds.forEach((id, idx) => {
      const m = membersById.get(id);
      drawCircleAvatar(ctx, images.get(id), personColLeft + 24 + idx * 36, rowMidY, 24, m?.name ?? '');
    });

    const nameX = personColLeft + (group.memberIds.length > 1 ? 100 : 62);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 28px sans-serif';
    ctx.fillText(group.names, nameX, rowMidY);

    y += 76;
  }
  y += 64;

  // Dev environment (centered unboxed list)
  drawSectionHeading('DEVELOPMENT ENVIRONMENT', '開発環境');
  for (const section of DEV_ENVIRONMENT) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#93c5fd';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(section.category, CANVAS_WIDTH / 2, y);
    y += 34;

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '400 22px sans-serif';
    for (const item of section.items) {
      for (const line of wrapText(ctx, item, CANVAS_WIDTH - padX * 2)) {
        ctx.fillText(line, CANVAS_WIDTH / 2, y);
        y += 32;
      }
    }
    y += 28;
  }
  y += 44;

  // Dev stats & highlights (borderless)
  drawSectionHeading('DEVELOPMENT RECORDS', 'GitHub・これまでの開発');
  for (const stat of DEV_STATS) {
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 22px sans-serif';
    ctx.fillText(stat.label, roleColRight, y);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#fff3d6';
    ctx.font = '700 25px sans-serif';
    ctx.fillText(stat.value, personColLeft, y);
    y += 40;
  }
  y += 24;

  ctx.textAlign = 'center';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 22px sans-serif';
  for (const text of DEV_HIGHLIGHTS) {
    for (const line of wrapText(ctx, text, CANVAS_WIDTH - padX * 2)) {
      ctx.fillText(line, CANVAS_WIDTH / 2, y);
      y += 34;
    }
    y += 6;
  }
  y += 120;

  // Finale
  const finaleCenterY = y + 36;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff6df';
  ctx.font = '700 54px sans-serif';
  ctx.fillText('Thank you for watching!', CANVAS_WIDTH / 2, y);
  y += 62;
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 26px sans-serif';
  ctx.fillText(`${ENDING_META.appName} — Team ${ENDING_META.teamName} / ${ENDING_META.eventFullName}`, CANVAS_WIDTH / 2, y);
  y += 160;

  const trimmed = document.createElement('canvas');
  trimmed.width = CANVAS_WIDTH;
  trimmed.height = Math.max(y, CANVAS_HEIGHT);
  trimmed.getContext('2d')!.drawImage(canvas, 0, 0);
  return { canvas: trimmed, finaleCenterY };
}

export function XrEndingCredits({ onClose }: { onClose: () => void }) {
  const panel = usePanelPlacement(null, PANEL_HEIGHT);
  const progressRef = useRef(0);
  const [imageVersion, setImageVersion] = useState(0);

  const images = useMemo(() => new Map<TeamMemberCredit['id'], HTMLImageElement>(), []);

  useEffect(() => {
    let active = true;
    for (const member of TEAM_MEMBERS) {
      const img = new Image();
      img.onload = () => {
        if (active) setImageVersion((v) => v + 1);
      };
      img.src = member.icon;
      images.set(member.id, img);
    }
    return () => {
      active = false;
    };
  }, [images]);

  const roll = useMemo(() => renderCreditsRollCanvas(images), [images, imageVersion]);

  const { viewCanvas, texture } = useMemo(() => {
    const vc = document.createElement('canvas');
    vc.width = CANVAS_WIDTH;
    vc.height = CANVAS_HEIGHT;
    const tex = new CanvasTexture(vc);
    tex.colorSpace = SRGBColorSpace;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    return { viewCanvas: vc, texture: tex };
  }, []);

  useEffect(() => () => texture.dispose(), [texture]);

  useFrame((_, delta) => {
    if (progressRef.current < 1) {
      progressRef.current = Math.min(1, progressRef.current + Math.min(0.1, delta) / CREDITS_DURATION_SECONDS);
    }

    const ctx = viewCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const startOffset = -CANVAS_HEIGHT * 0.85;
    const endOffset = Math.max(0, roll.finaleCenterY - CANVAS_HEIGHT / 2);
    const scrollY = startOffset + (endOffset - startOffset) * progressRef.current;

    const srcY = Math.max(0, scrollY);
    const dstY = Math.max(0, -scrollY);
    const copyH = Math.min(CANVAS_HEIGHT - dstY, roll.canvas.height - srcY);
    if (copyH > 0) {
      ctx.drawImage(roll.canvas, 0, srcY, CANVAS_WIDTH, copyH, 0, dstY, CANVAS_WIDTH, copyH);
    }

    // Top/bottom soft fade masks
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const topFade = ctx.createLinearGradient(0, 0, 0, 56);
    topFade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    topFade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, CANVAS_WIDTH, 56);

    const bottomFade = ctx.createLinearGradient(0, CANVAS_HEIGHT - 56, 0, CANVAS_HEIGHT);
    bottomFade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    bottomFade.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = bottomFade;
    ctx.fillRect(0, CANVAS_HEIGHT - 56, CANVAS_WIDTH, 56);
    ctx.restore();

    texture.needsUpdate = true;
  });

  return (
    <group ref={panel} name="xr-ending-credits">
      <PanelBackdrop width={PANEL_WIDTH} height={PANEL_HEIGHT} />
      <mesh position={[0, 0.036, 0.004]}>
        <planeGeometry args={[SCREEN_WIDTH, SCREEN_HEIGHT]} />
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
      <PanelButton
        position={[-0.15, -0.215]}
        width={0.26}
        height={0.05}
        label="最初から"
        onPress={() => {
          progressRef.current = 0;
        }}
      />
      <PanelButton
        position={[0.15, -0.215]}
        width={0.26}
        height={0.05}
        label="閉じる"
        onPress={onClose}
      />
    </group>
  );
}
