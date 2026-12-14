import { CATEGORY_STYLE, SpotTag, TripDay, TripPlan } from '../types/trip';
import { computeDaySchedule } from './tripUtils';

const FONT_STACK =
  '"Inter", -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxWidth) {
    s = s.slice(0, -1);
  }
  return s + '…';
}

function pickKeyBadge(tags: SpotTag[]): { label: string; bg: string; fg: string } | null {
  if (tags.includes('SES')) return { label: 'SES', bg: '#E3E7F0', fg: '#1E3158' };
  if (tags.includes('VBP免費')) return { label: 'VBP免費', bg: '#E3F3DD', fg: '#1B6E00' };
  if (tags.includes('需預約')) return { label: '需預約', bg: '#F7E1DF', fg: '#A82C23' };
  if (tags.includes('雨備')) return { label: '雨備', bg: '#EFECE4', fg: '#5C5044' };
  return null;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Generates a Retina 2x Dinotaeng-cream Option ③ Compact Agenda PNG Poster
 * ready to save or send directly to LINE / IG companions.
 */
export async function renderStyle3AgendaPoster(
  trip: TripPlan,
  options: { singleDayId?: string; includeBackup?: boolean } = {}
): Promise<string> {
  const daysToDraw: TripDay[] = options.singleDayId
    ? trip.days.filter((d) => d.id === options.singleDayId)
    : trip.days.filter((d) => (options.includeBackup ? true : !d.isBackup));

  const W = 780;
  const PAD = 32;
  const CARD_W = W - PAD * 2;
  const HEADER_H = trip.flights.length > 0 ? 184 : 132;
  const DAY_TITLE_H = 42;
  const ROW_H = 66;
  const DAY_GAP = 24;
  const FOOTER_H = 56;

  let totalH = PAD + HEADER_H + 22;
  for (const d of daysToDraw) {
    const count = Math.max(1, d.spots.length);
    totalH += DAY_TITLE_H + count * ROW_H + 8 + DAY_GAP;
  }
  totalH += FOOTER_H;

  const DPR = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * DPR;
  canvas.height = totalH * DPR;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(DPR, DPR);

  // 1. Matte Oatmeal Canvas Backdrop (#ECE8DF)
  ctx.fillStyle = '#ECE8DF';
  ctx.fillRect(0, 0, W, totalH);

  // 2. Top Cream Header Card
  let y = PAD;
  roundRect(ctx, PAD, y, CARD_W, HEADER_H, 26);
  ctx.fillStyle = '#FAF8F3';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#DDD7C9';
  ctx.stroke();

  // Icon badge
  const iconImg = await loadImage('./icon-192.png');
  if (iconImg) {
    ctx.save();
    roundRect(ctx, PAD + 22, y + 22, 64, 64, 16);
    ctx.clip();
    ctx.drawImage(iconImg, PAD + 22, y + 22, 64, 64);
    ctx.restore();
  }

  // Title & date
  ctx.fillStyle = '#2D251E';
  ctx.font = `700 23px ${FONT_STACK}`;
  ctx.fillText(truncateText(ctx, trip.title, CARD_W - 120), PAD + 102, y + 48);

  ctx.fillStyle = '#7A6E61';
  ctx.font = `600 15px ${FONT_STACK}`;
  const subHeader = options.singleDayId && daysToDraw[0]
    ? `${daysToDraw[0].label}${trip.destination ? ` ｜ ${trip.destination}` : ''}`
    : `📅 ${trip.startDate} ～ ${trip.endDate} ｜ ${trip.destination}`;
  ctx.fillText(truncateText(ctx, subHeader, CARD_W - 120), PAD + 102, y + 76);

  // Flight info strip inside header
  if (trip.flights.length > 0) {
    roundRect(ctx, PAD + 22, y + 104, CARD_W - 44, 58, 16);
    ctx.fillStyle = '#F5EFE1';
    ctx.fill();
    ctx.strokeStyle = '#E6BC52';
    ctx.lineWidth = 1;
    ctx.stroke();

    const flLines = trip.flights
      .slice(0, 2)
      .map(
        (fl) =>
          `✈️ ${fl.direction} ${fl.date.slice(5)}｜${fl.fromCode} ${fl.departTime} → ${fl.toCode} ${fl.arriveTime}`
      );
    ctx.fillStyle = '#3F2E0C';
    ctx.font = `600 13.5px ${FONT_STACK}`;
    if (flLines[0]) ctx.fillText(truncateText(ctx, flLines[0], CARD_W - 76), PAD + 38, y + 128);
    if (flLines[1]) ctx.fillText(truncateText(ctx, flLines[1], CARD_W - 76), PAD + 38, y + 150);
  }

  y += HEADER_H + 22;

  // 3. Draw Each Day in Option ③ Clean Compact Agenda Card
  for (const day of daysToDraw) {
    // Day pill + theme
    roundRect(ctx, PAD, y + 4, 152, 30, 15);
    ctx.fillStyle = '#2D251E';
    ctx.fill();
    ctx.fillStyle = '#FAF8F3';
    ctx.font = `700 13.5px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, day.label, 132), PAD + 14, y + 24);

    const daySub = day.isBackup
      ? `共 ${day.spots.length} 個備案`
      : `出發 ${day.startTime} · 共 ${day.spots.length} 站`;
    ctx.fillStyle = '#7A6E61';
    ctx.font = `600 13.5px ${FONT_STACK}`;
    ctx.fillText(truncateText(ctx, daySub, CARD_W - 170), PAD + 166, y + 24);

    y += DAY_TITLE_H;

    const scheduled = computeDaySchedule(day);
    const cardH = Math.max(1, scheduled.length) * ROW_H + 8;

    roundRect(ctx, PAD, y, CARD_W, cardH, 22);
    ctx.fillStyle = '#FAF8F3';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#DDD7C9';
    ctx.stroke();

    if (scheduled.length === 0) {
      ctx.fillStyle = '#8A7E70';
      ctx.font = `500 14px ${FONT_STACK}`;
      ctx.fillText('尚未安排行程點', PAD + 24, y + 42);
    } else {
      scheduled.forEach((spot, idx) => {
        const rowTop = y + 4 + idx * ROW_H;
        if (idx > 0) {
          ctx.beginPath();
          ctx.moveTo(PAD + 20, rowTop);
          ctx.lineTo(PAD + CARD_W - 20, rowTop);
          ctx.strokeStyle = '#EDE8DC';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        // Time column (tabular caramel)
        ctx.fillStyle = '#9A7148';
        ctx.font = `700 16px ${FONT_STACK}`;
        ctx.fillText(day.isBackup ? '備案' : spot.computedStart, PAD + 22, rowTop + 38);

        // Emoji
        const emoji = CATEGORY_STYLE[spot.category]?.emoji || '📍';
        ctx.font = `20px ${FONT_STACK}`;
        ctx.fillText(emoji, PAD + 86, rowTop + 39);

        // Badge + duration on right
        const badge = pickKeyBadge(spot.tags);
        const rightReserve = badge ? 150 : 84;

        // Title
        ctx.fillStyle = '#2D251E';
        ctx.font = `700 16px ${FONT_STACK}`;
        ctx.fillText(
          truncateText(ctx, spot.title, CARD_W - 128 - rightReserve),
          PAD + 122,
          rowTop + 29
        );

        // Subtitle (transport or localName)
        ctx.fillStyle = '#7A6E61';
        ctx.font = `500 13px ${FONT_STACK}`;
        const sub = spot.transport || spot.localName || spot.address || spot.category;
        ctx.fillText(
          truncateText(ctx, sub, CARD_W - 128 - rightReserve),
          PAD + 122,
          rowTop + 51
        );

        // Badge pill
        if (badge) {
          ctx.font = `700 11.5px ${FONT_STACK}`;
          const bw = ctx.measureText(badge.label).width + 18;
          const bx = PAD + CARD_W - 76 - bw;
          roundRect(ctx, bx, rowTop + 21, bw, 24, 12);
          ctx.fillStyle = badge.bg;
          ctx.fill();
          ctx.fillStyle = badge.fg;
          ctx.fillText(badge.label, bx + 9, rowTop + 37);
        }

        // Duration on far right
        ctx.fillStyle = '#8A7E70';
        ctx.font = `600 13px ${FONT_STACK}`;
        const durStr = `${spot.durationMins}分`;
        const dw = ctx.measureText(durStr).width;
        ctx.fillText(durStr, PAD + CARD_W - 22 - dw, rowTop + 38);
      });
    }

    y += cardH + DAY_GAP;
  }

  // 4. Footer Signature
  ctx.fillStyle = '#8A7E70';
  ctx.font = `600 13px ${FONT_STACK}`;
  const footerText = '🧸🍡 BoboTrip 行程總覽小卡 · liu88219.github.io/bobo-trip';
  const fw = ctx.measureText(footerText).width;
  ctx.fillText(footerText, (W - fw) / 2, totalH - 22);

  return canvas.toDataURL('image/png');
}
