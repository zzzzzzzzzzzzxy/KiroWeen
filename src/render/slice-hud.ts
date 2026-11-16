import type { SectionId } from '../slice/chart';
import { sectionAt, sectionProgress } from '../slice/chart';
import { stakeHp, type RoundState } from '../slice/round';
import type { HitJudgementResult, Judgement } from '../slice/scoring';
import {
  ATTRIBUTION,
  BANNER_MS,
  JUDGE_TEXT_MS,
  POP_MS,
  RESULT_LOCK_MS,
  SHAKE_MS,
  SHAKE_PX,
  STAKE_FLASH_MS,
  STAKE_HP,
} from '../slice/slice-config';
import type { Layout } from './layout';

const SECTION_NAMES: Record<SectionId, string> = {
  open: '① 开路',
  rewind: '② 倒带',
  chain: '③ 连斩',
  finale: '④ 收尾',
};

const SECTION_HINTS: Record<SectionId, string> = {
  open: '正搓越过红线，踩在每小节第 3 拍',
  rewind: '受击桩上甲：只有反搓暴击能破甲',
  chain: '在红线上来回搓，连斩不断',
  finale: '正反都行，跟着拍子砍',
};

const SECTION_ORDER: readonly SectionId[] = ['open', 'rewind', 'chain', 'finale'];

const JUDGE_STYLE: Partial<Record<Judgement, { text: string; color: string }>> = {
  perfect: { text: 'Perfect', color: '#ffe14d' },
  good: { text: 'Good', color: '#7fd7ff' },
  early: { text: '抢拍', color: '#999999' },
  block: { text: '格挡', color: '#aaaaaa' },
  miss: { text: 'Miss', color: '#ff5a5a' },
};

export function fs(k: number, layout: Layout): number {
  return Math.max(12, Math.round(k * Math.min(layout.W, layout.bfH)));
}

export function fitFont(
  ctx: CanvasRenderingContext2D,
  text: string,
  baseSize: number,
  maxWidth: number,
  bold = false,
): number {
  const weight = bold ? 'bold ' : '';
  ctx.font = `${weight}${baseSize}px sans-serif`;
  const w = ctx.measureText(text).width;
  if (w > maxWidth && w > 0) {
    const scaled = Math.max(10, Math.floor((baseSize * maxWidth) / w));
    ctx.font = `${weight}${scaled}px sans-serif`;
    return scaled;
  }
  return baseSize;
}

export class SliceHud {
  private lastSection: SectionId | null = null;
  private banner: { text: string; since: number } | null = null;
  private judgeText: { text: string; color: string; since: number } | null = null;
  private lastCombo = 0;
  private comboPopSince = -Infinity;
  private stakeFlashUntil = -Infinity;
  private shakeSince = -Infinity;
  songLoading = true;

  reset(): void {
    this.lastSection = null;
    this.banner = null;
    this.judgeText = null;
    this.lastCombo = 0;
    this.comboPopSince = -Infinity;
    this.stakeFlashUntil = -Infinity;
    this.shakeSince = -Infinity;
  }

  onHit(res: HitJudgementResult | null, crit: boolean, now: number): void {
    if (!res) return;
    if (res.combo > this.lastCombo && res.combo >= 2) {
      this.comboPopSince = now;
    }
    this.lastCombo = res.combo;

    if (
      res.judgement === 'perfect' ||
      res.judgement === 'good' ||
      res.judgement === 'chain'
    ) {
      this.stakeFlashUntil = now + STAKE_FLASH_MS;
    }

    if (
      res.judgement === 'perfect' ||
      (res.judgement === 'good' && crit)
    ) {
      this.shakeSince = now;
    }

    const style = JUDGE_STYLE[res.judgement];
    if (style) {
      this.judgeText = { text: style.text, color: style.color, since: now };
    }
  }

  onMiss(now: number): void {
    this.lastCombo = 0;
    const style = JUDGE_STYLE.miss!;
    this.judgeText = { text: style.text, color: style.color, since: now };
  }

  updateSection(sec: SectionId | null, now: number): void {
    if (sec !== null && sec !== this.lastSection) {
      this.banner = { text: SECTION_NAMES[sec], since: now };
    }
    this.lastSection = sec;
  }

  isStumpFlashing(now: number): boolean {
    return now < this.stakeFlashUntil;
  }

  getShakeOffset(now: number): { x: number; y: number } {
    const t = now - this.shakeSince;
    if (t < 0 || t >= SHAKE_MS) {
      return { x: 0, y: 0 };
    }
    const amp = SHAKE_PX * (1 - t / SHAKE_MS);
    return {
      x: amp * Math.sin((2 * Math.PI * t) / 25),
      y: amp * Math.cos((2 * Math.PI * t) / 31),
    };
  }

  getHintText(round: RoundState, roundMs: number): string {
    if (round.phase === 'ready') {
      return '按住中圈开始，30 秒内打爆受击桩';
    }
    const sec = sectionAt(roundMs);
    return sec ? SECTION_HINTS[sec] : '';
  }

  draw(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    round: RoundState,
    roundMs: number,
    now: number,
  ): void {
    const { W, bfH, stump } = layout;
    const sec = round.phase === 'ready' ? null : sectionAt(roundMs);

    // 1. 段落进度条（战场顶部，x=12，y=56，宽 W-24，高 6）
    const barX = 12;
    const barY = 12 + 36 + 8;
    const barW = W - 24;
    const barH = 6;
    const gap = 4;
    const segW = (barW - gap * 3) / 4;
    const curIdx = sec ? SECTION_ORDER.indexOf(sec) : -1;
    const prog = sec ? sectionProgress(roundMs) : 0;

    for (let i = 0; i < 4; i++) {
      const sx = barX + i * (segW + gap);
      ctx.fillStyle = '#2a2a2a';
      ctx.fillRect(sx, barY, segW, barH);
      if (round.phase !== 'ready') {
        if (curIdx === -1 && round.phase === 'result') {
          ctx.fillStyle = '#555555';
          ctx.fillRect(sx, barY, segW, barH);
        } else if (i < curIdx) {
          ctx.fillStyle = '#555555';
          ctx.fillRect(sx, barY, segW, barH);
        } else if (i === curIdx && prog > 0) {
          ctx.fillStyle = '#cc3333';
          ctx.fillRect(sx, barY, segW * prog, barH);
        }
      }
    }

    // 2. 段落名（进度条下方左对齐）
    const secLabel =
      round.phase === 'ready'
        ? '按住唱片开始'
        : sec
          ? SECTION_NAMES[sec]
          : '结算';
    const labelY = barY + barH + 8;
    ctx.fillStyle = '#dddddd';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    fitFont(ctx, secLabel, fs(0.045, layout), W * 0.5 - 16, false);
    ctx.fillText(secLabel, 12, labelY);

    // 3. 分数 & 连击（战场右上，进度条下方右对齐）
    const scoreStr = `${Math.round(round.score.score)}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    const scoreSize = fitFont(ctx, scoreStr, fs(0.06, layout), W * 0.4, true);
    ctx.fillText(scoreStr, W - 12, labelY);

    if (round.score.combo >= 2) {
      const comboAge = now - this.comboPopSince;
      const popScale =
        comboAge >= 0 && comboAge < POP_MS
          ? 1 + 0.3 * (1 - comboAge / POP_MS)
          : 1;
      const comboText = `${round.score.combo} 连击`;
      ctx.fillStyle = '#ffcc33';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      fitFont(
        ctx,
        comboText,
        Math.round(fs(0.05, layout) * popScale),
        W * 0.4,
        true,
      );
      ctx.fillText(comboText, W - 12, labelY + scoreSize + 4);
    }

    // 4. 受击桩破坏值条（受击桩正上方）
    const hpW = stump.w * 2;
    const hpH = 8;
    const hpX = stump.x + stump.w / 2 - hpW / 2;
    const hpY = stump.y - hpH - 6;
    const hpRatio = stakeHp(round) / STAKE_HP;
    ctx.fillStyle = '#333333';
    ctx.fillRect(hpX, hpY, hpW, hpH);
    ctx.fillStyle = '#cc3333';
    ctx.fillRect(hpX, hpY, hpW * hpRatio, hpH);

    // 5. 判定文字（受击桩左上方）
    if (this.judgeText) {
      const age = now - this.judgeText.since;
      if (age >= 0 && age < JUDGE_TEXT_MS) {
        const p = age / JUDGE_TEXT_MS;
        const jy = stump.y - 20 - p * 0.04 * bfH;
        const jx = Math.max(12, stump.x - 6);
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = this.judgeText.color;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        fitFont(ctx, this.judgeText.text, fs(0.05, layout), jx - 8, true);
        ctx.fillText(this.judgeText.text, jx, jy);
        ctx.restore();
      } else if (age >= JUDGE_TEXT_MS) {
        this.judgeText = null;
      }
    }

    // 6. 段落切换横幅（战场中央）
    if (this.banner && round.phase === 'playing') {
      const age = now - this.banner.since;
      if (age >= 0 && age < BANNER_MS) {
        const fadeStart = BANNER_MS - 200;
        const alpha =
          age > fadeStart ? Math.max(0, 1 - (age - fadeStart) / 200) : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        fitFont(ctx, this.banner.text, fs(0.09, layout), W - 40, true);
        ctx.fillText(this.banner.text, W / 2, bfH / 2);
        ctx.restore();
      } else if (age >= BANNER_MS) {
        this.banner = null;
      }
    }

    // 7. 音乐加载提示（加载未完成时）
    if (this.songLoading && round.phase === 'ready') {
      const msg = '音乐加载中…';
      ctx.save();
      ctx.fillStyle = '#cccccc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      fitFont(ctx, msg, fs(0.045, layout), W - 40, false);
      ctx.fillText(msg, W / 2, bfH * 0.35);
      ctx.restore();
    }
  }

  drawResult(
    ctx: CanvasRenderingContext2D,
    layout: Layout,
    round: RoundState,
    now: number,
  ): void {
    const { W, bfH } = layout;
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(0, 0, W, bfH);

    const title =
      round.outcome === 'win'
        ? '胜！受击桩已粉碎'
        : `败…受击桩还剩 ${Math.round(stakeHp(round))}`;
    const titleColor = round.outcome === 'win' ? '#ffcc33' : '#ff5a5a';

    const titleSize = fs(0.09, layout);
    const bodySize = fs(0.05, layout);
    const lineGap = Math.round(bodySize * 1.45);
    const showRetry = now - round.resultSincePerf >= RESULT_LOCK_MS;

    const lines = [
      `分数 ${Math.round(round.score.score)}`,
      `最大连击 ${round.score.maxCombo}`,
      `Perfect ${round.score.counts.perfect} / Good ${round.score.counts.good} / Miss ${round.score.counts.miss}（判拍点 22）`,
    ];

    const totalH = titleSize + 16 + lines.length * lineGap + (showRetry ? lineGap : 0);
    let y = Math.max(16, (bfH - 28 - totalH) / 2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = titleColor;
    const fittedTitle = fitFont(ctx, title, titleSize, W - 24, true);
    ctx.fillText(title, W / 2, y);
    y += fittedTitle + 16;

    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < lines.length; i++) {
      fitFont(ctx, lines[i], bodySize, W - 24, false);
      ctx.fillText(lines[i], W / 2, y);
      y += lineGap;
    }

    if (showRetry) {
      ctx.fillStyle = '#ffcc33';
      fitFont(ctx, '按住唱片再来一局', bodySize, W - 24, true);
      ctx.fillText('按住唱片再来一局', W / 2, y);
    }

    // 底部 8px 署名
    ctx.fillStyle = '#888888';
    ctx.textBaseline = 'bottom';
    fitFont(ctx, ATTRIBUTION, fs(0.028, layout), W - 24, false);
    ctx.fillText(ATTRIBUTION, W / 2, bfH - 8);
    ctx.restore();
  }
}
