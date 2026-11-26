export const title = "Necro-Jockey 敌人状态机 Wave 1-3 与选牌 drafting";

const ENEMY_NAME = {
  1: "Wave 1 教廷苦修者",
  2: "Wave 2 圣银重盾卫",
  3: "Wave 3 断头台处刑官",
};

const isDrafting = (v) => v.outcome === "ongoing" && v.draftChoices.length > 0;

const phaseLabel = (v) => {
  if (v.phase === "approaching") return "逼近 approaching";
  if (v.phase === "idle_ready") return "待命 idle_ready";
  if (v.phase === "windup_melee") return "近战蓄力 windup_melee";
  if (v.phase === "windup_aoe") return "红圈蓄力 windup_aoe";
  if (v.phase === "vulnerable") return "拔锤虚弱 vulnerable 1.25x";
  if (v.phase === "channel_heal") return "吟唱回血 channel_heal";
  if (v.phase === "stunned") {
    if (v.vulnMult > 100) return "弹反眩晕 stunned 1.5x";
    if (v.stunReason === "shatter") return "破盾僵直 stunned 1.0x";
    return "紫电麻痹 stunned 1.0x";
  }
  return v.phase;
};

export const state = (v) => {
  if (v.outcome === "victory") return "胜利 战斗冻结";
  if (v.outcome === "defeat") return "战败 战斗冻结";
  if (isDrafting(v)) return `选牌 drafting（Wave ${v.wave} 击败后）战局暂停`;
  return [ENEMY_NAME[v.wave], phaseLabel(v)];
};

export const flag = (v) => {
  if (v.outcome !== "ongoing" || isDrafting(v) || v.wave === 1) return null;
  return v.dodgeCritReady ? "蓄势 dodgeCritReady" : "无蓄势";
};

export const flagStep = (action, from, to) => {
  const a = flag(from);
  const b = flag(to);
  if (a === null || b === null || a === b) return null;
  if (b === "蓄势 dodgeCritReady") {
    return from.phase === "windup_aoe"
      ? "红圈爆燃时僵尸在圈外 dodge → 获得蓄势"
      : "满条躲开 dodge → 获得蓄势";
  }
  return "顺劈或逆向拔刀命中 → 消耗蓄势（鬼畜电锯不消耗）";
};

export const groupEdge = (label) =>
  label.startsWith("Wave ") ||
  label.startsWith("断头台处刑官 HP 归零") ||
  label.startsWith("chooseSplice");

export const step = (action, from, to) => {
  if (from.outcome !== "ongoing") return null;

  if (isDrafting(from)) {
    if (action === "ChooseSplice") {
      if (to.step.kind === "choose") {
        return to.wave === 2
          ? "chooseSplice 选 1 张贴片 → 回血并刷出圣银重盾卫"
          : "chooseSplice 选 1 张贴片 → 回血并刷出断头台处刑官";
      }
      return "候选以外的 id 无效，战局不变";
    }
    if (action === "ApplyPlayerActions" || action === "TickBattle") {
      return "任何动作与 tick 都不改变战局";
    }
    return null;
  }

  if (isDrafting(to)) {
    if (from.phase === "windup_melee") return "完美弹反后免费紫电击败 → 波次清除，进入选牌 drafting";
    return `${ENEMY_NAME[from.wave]} HP 归零 → 波次清除，进入选牌 drafting`;
  }

  if (to.outcome === "victory") {
    return from.phase === "windup_melee"
      ? "完美弹反后免费紫电击败断头台处刑官 → 胜利"
      : "断头台处刑官 HP 归零 → 胜利";
  }
  if (to.outcome === "defeat") {
    return from.phase === "windup_aoe"
      ? "圣火红圈爆燃且僵尸 HP 归零 → 战败"
      : "重锤命中且僵尸 HP 归零 → 战败";
  }

  if (action === "ZombieMove" || action === "ChooseSplice") return null;

  const act = to.step.action;

  if (action === "ApplyPlayerActions") {
    if (from.phase === "channel_heal" && to.phase === "stunned") return "紫电打断吟唱 → 麻痹";
    if (from.phase === "channel_heal" && to.phase !== "channel_heal") {
      return act === "seam_arc"
        ? "交界电弧累计伤害达标 → 打断吟唱，不进入 stunned"
        : "累计实际HP伤达标 → 打断吟唱";
    }
    if (
      from.phase === "channel_heal" &&
      to.phase === "channel_heal" &&
      act === "seam_arc" &&
      to.healInterruptAccDmg > from.healInterruptAccDmg
    ) {
      return "交界电弧只累计伤害，未达标不打断";
    }
    if (to.phase === "stunned" && from.phase !== "stunned") {
      return to.stunReason === "shatter" ? "逆向拔刀破盾 → 僵直 800ms" : "紫电命中 → 麻痹 1.0s";
    }
    return null;
  }

  if (action === "TickBattle") {
    const maiden = from.equipped.includes("charged_iron_maiden");
    if (to.phase === "windup_aoe" && from.phase !== "windup_aoe") {
      return "二连重锤结束 → 放下圣火红圈";
    }
    if (from.phase === "windup_aoe" && to.phase === "vulnerable") {
      return to.zombieHp < from.zombieHp
        ? "红圈爆燃命中 → 进入拔锤虚弱期"
        : "红圈爆燃，僵尸在圈外 dodge → 进入拔锤虚弱期";
    }
    if (from.phase === "vulnerable" && to.phase !== "vulnerable") {
      return to.phase === "approaching" ? "虚弱结束 → 重新逼近" : "虚弱结束 → 下一轮";
    }
    if (from.phase === "approaching" && to.phase === "idle_ready") return "进入交战距离";
    if (from.phase === "approaching" && to.phase === "windup_melee") return "进入交战距离并蓄力";
    if (from.phase === "approaching" && to.phase === "channel_heal") return "进入交战距离并吟唱";
    if (from.phase === "idle_ready" && to.phase === "approaching") return "僵尸远离，重新逼近";
    if (from.phase === "idle_ready" && to.phase === "windup_melee") return "冷却结束，开始近战蓄力";
    if (from.phase === "idle_ready" && to.phase === "channel_heal") return "回血冷却到点，开始吟唱";
    if (from.phase === "windup_melee" && to.phase === "stunned") {
      return maiden
        ? "招架态命中 → 完美弹反，带电铁处女放免费紫电（不叠加、不刷新）"
        : "招架态命中 → 完美弹反";
    }
    if (from.phase === "windup_melee" && to.phase === "channel_heal") return "蓄力结算后立即吟唱";
    if (from.phase === "windup_melee" && to.phase === "windup_melee") return "第1锤结束 → 第2锤蓄力";
    if (from.phase === "windup_melee" && to.phase === "approaching") {
      return from.windupStartedInRange ? "满条躲开 dodge → 重新逼近" : "蓄力结束 → 重新逼近";
    }
    if (from.phase === "windup_melee" && to.phase === "idle_ready") {
      return to.zombieHp < from.zombieHp ? "蓄力满条命中僵尸" : "满条躲开 dodge";
    }
    if (from.phase === "channel_heal" && to.phase === "idle_ready") return "吟唱回血完成";
    if (from.phase === "channel_heal" && to.phase === "windup_melee") return "吟唱完成立即近战蓄力";
    if (from.phase === "channel_heal" && to.phase === "approaching") return "吟唱完成，重新逼近";
    if (from.phase === "stunned" && to.phase === "idle_ready") return "眩晕结束（近距）";
    if (from.phase === "stunned" && to.phase === "windup_melee") return "眩晕结束立即蓄力";
    if (from.phase === "stunned" && to.phase === "channel_heal") return "眩晕结束立即吟唱";
    if (from.phase === "stunned" && to.phase === "approaching") return "眩晕结束（远距）";
    return null;
  }
  return null;
};
