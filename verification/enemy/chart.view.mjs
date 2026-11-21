export const title = "Necro-Jockey 敌人状态机 Wave 1-3";

export const state = (v) => {
  if (v.outcome === "victory") return "胜利 战斗冻结";
  if (v.outcome === "defeat") return "战败 战斗冻结";
  const waveTag =
    v.wave === 1
      ? "Wave 1 教廷苦修者"
      : v.wave === 2
        ? "Wave 2 圣银重盾卫"
        : "Wave 3 断头台处刑官";
  if (v.phase === "approaching") return [waveTag, "逼近 approaching"];
  if (v.phase === "idle_ready") return [waveTag, "待命 idle_ready"];
  if (v.phase === "windup_melee") return [waveTag, "近战蓄力 windup_melee"];
  if (v.phase === "windup_aoe") return [waveTag, "红圈蓄力 windup_aoe"];
  if (v.phase === "vulnerable") return [waveTag, "拔锤虚弱 vulnerable 1.25x"];
  if (v.phase === "channel_heal") return [waveTag, "吟唱回血 channel_heal"];
  if (v.phase === "stunned") {
    if (v.vulnMult > 100) return [waveTag, "弹反眩晕 stunned 1.5x"];
    if (v.stunReason === "shatter") return [waveTag, "破盾僵直 stunned 1.0x"];
    return [waveTag, "紫电麻痹 stunned 1.0x"];
  }
  return v.phase;
};

export const step = (action, from, to) => {
  if (to.wave === 2 && from.wave === 1) {
    return "Wave 1 归零 → 刷出圣银重盾卫";
  }
  if (to.wave === 3 && from.wave === 2) {
    return "Wave 2 归零 → 刷出断头台处刑官";
  }
  if (to.outcome === "victory" && from.outcome === "ongoing") {
    return "断头台处刑官 HP 归零 → 胜利";
  }
  if (to.outcome === "defeat" && from.outcome === "ongoing") {
    return from.phase === "windup_aoe"
      ? "圣火红圈爆燃且僵尸 HP 归零 → 战败"
      : "重锤命中且僵尸 HP 归零 → 战败";
  }
  if (from.outcome !== "ongoing") return null;

  if (action === "ZombieMove") return null;
  if (action === "ApplyPlayerActions") {
    if (from.phase === "channel_heal" && to.phase === "stunned") {
      return "紫电打断吟唱 → 麻痹";
    }
    if (from.phase === "channel_heal" && to.phase !== "channel_heal") {
      return "累计实际HP伤达标 → 打断吟唱";
    }
    if (to.phase === "stunned" && from.phase !== "stunned") {
      if (to.stunReason === "shatter") return "逆向拔刀破盾 → 僵直 800ms";
      return "紫电命中 → 麻痹 1.0s";
    }
    return null;
  }
  if (action === "TickBattle") {
    if (to.phase === "windup_aoe" && from.phase !== "windup_aoe") {
      return "二连重锤结束 → 放下圣火红圈";
    }
    if (from.phase === "windup_aoe" && to.phase === "vulnerable") {
      return "红圈爆燃 → 进入拔锤虚弱期";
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
    if (from.phase === "windup_melee" && to.phase === "stunned") return "招架态命中 → 完美弹反";
    if (from.phase === "windup_melee" && to.phase === "channel_heal") return "蓄力结算后立即吟唱";
    if (from.phase === "windup_melee" && to.phase === "windup_melee") return "第1锤结束 → 第2锤蓄力";
    if (from.phase === "windup_melee" && to.phase === "approaching") return "蓄力结束 → 重新逼近";
    if (from.phase === "windup_melee" && to.phase === "idle_ready") {
      return to.zombieHp < from.zombieHp ? "蓄力满条命中僵尸" : "满条躲开";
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
