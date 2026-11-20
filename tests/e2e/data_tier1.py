"""Tier 1 parameterized test case definitions (31 features x 5 = 155 cases)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class TierCase:
    case_id: str
    feature: str
    stage: int
    viewport: str
    use_clock: bool
    description: str


TIER1_CASES: tuple[TierCase, ...] = (
    # F01: 130 BPM Constant-Speed Motor (Stage 1)
    TierCase("T1-F01-01", "F01", 1, "desktop", False, "130 BPM real-clock BAR_MS=1846ms rotates ~2*pi rad"),
    TierCase("T1-F01-02", "F01", 1, "mobile", True, "Mobile half-bar 923ms advances ~6.0 frames clockwise"),
    TierCase("T1-F01-03", "F01", 1, "desktop", True, "Untouched 3000ms auto-advances zombie and triggers Cleave"),
    TierCase("T1-F01-04", "F01", 1, "desktop", True, "Motor pauses cleanly during inter-wave drafting"),
    TierCase("T1-F01-05", "F01", 1, "desktop", True, "500ms single clock jump clamps dt <= 0.05s per frame"),
    # F02: Instant Clutch Brake & Resume (Stage 1)
    TierCase("T1-F02-01", "F02", 1, "desktop", True, "Holding turntable stationary brakes omega=0 and freezes theta/x"),
    TierCase("T1-F02-02", "F02", 1, "desktop", True, "Releasing stationary hold immediately resumes omega0"),
    TierCase("T1-F02-03", "F02", 1, "mobile", True, "Touch drag moves disc by user input then resumes motor on release"),
    TierCase("T1-F02-04", "F02", 1, "desktop", False, "Grabbing after motor spin increments workletSyncCount with peakDbfs < 0"),
    TierCase("T1-F02-05", "F02", 1, "desktop", True, "Three rapid grab-hold-release cycles brake and resume cleanly"),
    # F03: Full Lower-Screen Hitbox (Stage 1)
    TierCase("T1-F03-01", "F03", 1, "desktop", True, "Grabbing center hub (cx, cy) engages turntable"),
    TierCase("T1-F03-02", "F03", 1, "desktop", True, "Grabbing bottom-left corner (24, H-20) engages turntable"),
    TierCase("T1-F03-03", "F03", 1, "mobile", True, "Touch at top-right of lower zone (W-20, bfH+10) engages turntable"),
    TierCase("T1-F03-04", "F03", 1, "desktop", True, "Pointer down in upper battlefield (y < bfH) does NOT grab turntable"),
    TierCase("T1-F03-05", "F03", 1, "desktop", True, "Clicking muteBtn toggles mute without grabbing turntable"),
    # F04: Horizontal / Tangential Hybrid Gesture (Stage 1)
    TierCase("T1-F04-01", "F04", 1, "desktop", True, "Bottom-half horizontal drag +0.45R produces +1.0 rad clockwise"),
    TierCase("T1-F04-02", "F04", 1, "mobile", True, "Mobile bottom-half horizontal oscillation +-20px rocks theta smoothly"),
    TierCase("T1-F04-03", "F04", 1, "desktop", True, "Horizontal drag straight through center (cx, cy) has zero deadzone jump"),
    TierCase("T1-F04-04", "F04", 1, "desktop", True, "Right-edge downward vertical drag produces clockwise +dTheta"),
    TierCase("T1-F04-05", "F04", 1, "desktop", True, "Left-edge upward vertical drag produces clockwise +dTheta"),
    # F05: Desktop Trackpad wheel Scratching (Stage 1)
    TierCase("T1-F05-01", "F05", 1, "desktop", True, "wheel deltaY=+220 enters wheel grab and rotates +1.0 rad"),
    TierCase("T1-F05-02", "F05", 1, "desktop", True, "wheel deltaX=+220 rotates counter-clockwise -1.0 rad"),
    TierCase("T1-F05-03", "F05", 1, "desktop", True, "Alternating wheel events across 7.0 trigger rapid chainsaw hits"),
    TierCase("T1-F05-04", "F05", 1, "desktop", False, "Single wheel auto-releases after 140ms idle and resumes motor"),
    TierCase("T1-F05-05", "F05", 1, "desktop", True, "Continuous wheel bursts every 80ms keep grab active past 400ms"),
    # F06: 4-Sector 12-Frame Disc & Top Stylus (Stage 1)
    TierCase("T1-F06-01", "F06", 1, "desktop", True, "Full 12-frame sweep visits all frameIndex 0..11 in sequence"),
    TierCase("T1-F06-02", "F06", 1, "desktop", True, "Four distinct sector colors rendered around 0.64R ring"),
    TierCase("T1-F06-03", "F06", 1, "mobile", True, "Fixed 12 o'clock needle stays stationary while disc rotates"),
    TierCase("T1-F06-04", "F06", 1, "desktop", True, "Counter-clockwise wrap 0.2 -> -0.3 lands cleanly at frameIndex 11"),
    TierCase("T1-F06-05", "F06", 1, "mobile", True, "Mobile 390x844 disc bounds stay inside lower turntable area"),
    # F07: Green Sector: Iron-Boot March 0~4 (Stage 1)
    TierCase("T1-F07-01", "F07", 1, "desktop", True, "Forward scrub 0.5 -> 3.5 advances zombie.x by +3.0 * stridePx"),
    TierCase("T1-F07-02", "F07", 1, "desktop", True, "Backward scrub 3.5 -> 0.5 retreats zombie.x by -2.1 * stridePx"),
    TierCase("T1-F07-03", "F07", 1, "desktop", True, "Repeated forward scrubs clamp cleanly at xMax"),
    TierCase("T1-F07-04", "F07", 1, "desktop", True, "Repeated backward scrubs clamp cleanly at xMin"),
    TierCase("T1-F07-05", "F07", 1, "desktop", True, "Scrubbing 5.2 -> 11.5 outside green produces zero horizontal movement"),
    # F08: Blue Sector: Bone-Saw Guard 5~6 (Stage 1)
    TierCase("T1-F08-01", "F08", 1, "desktop", True, "Holding stationary at T=5.5 activates isParrying=true"),
    TierCase("T1-F08-02", "F08", 1, "desktop", True, "Holding stationary at T=6.5 activates isParrying=true"),
    TierCase("T1-F08-03", "F08", 1, "desktop", True, "Fast entry into T=5.3 keeps isParrying=true within 150ms window"),
    TierCase("T1-F08-04", "F08", 1, "desktop", True, "Leaving {5,6} into 7.1 clears isParrying=false"),
    TierCase("T1-F08-05", "F08", 1, "desktop", True, "Releasing pointer in 5~6 clears isParrying=false"),
    # F09: Red Sector: Cleave 7~8 (Stage 1)
    TierCase("T1-F09-01", "F09", 1, "desktop", True, "Forward crossing 6.7 -> 7.2 in range triggers slash and 12 dmg"),
    TierCase("T1-F09-02", "F09", 1, "desktop", True, "Motor auto-spin across 7.0 in range triggers Cleave (12 dmg)"),
    TierCase("T1-F09-03", "F09", 1, "desktop", True, "Wait 200ms and re-cross 7.0 emits slash/saw and raises heat"),
    TierCase("T1-F09-04", "F09", 1, "mobile", True, "Mobile touch drag across 7.0 in range deals 12 dmg"),
    TierCase("T1-F09-05", "F09", 1, "desktop", True, "Cleave during Penitent 1.5x parry stun deals 18 dmg"),
    # F10: Red Sector: Frenzy Chainsaw 7~8 (Stage 1)
    TierCase("T1-F10-01", "F10", 1, "desktop", True, "Oscillating 6.85 <-> 7.15 at 55ms triggers >=8 saw hits (6 dmg each)"),
    TierCase("T1-F10-02", "F10", 1, "desktop", True, "1000ms mouse oscillation across 7.0 achieves 15..20 hitsPerSec"),
    TierCase("T1-F10-03", "F10", 1, "desktop", True, "Trackpad wheel oscillation across 7.0 triggers >=5 saw hits"),
    TierCase("T1-F10-04", "F10", 1, "mobile", True, "Mobile touch oscillation around 7.0 triggers >=5 saw hits"),
    TierCase("T1-F10-05", "F10", 1, "desktop", True, "Chainsaw flurry updates hitsNormal and stats.maxStreak >= 5"),
    # F11: Red Sector: Reverse Draw-Slash 8->6 (Stage 1)
    TierCase("T1-F11-01", "F11", 1, "desktop", True, "Arm at T=7.9 (sawEmbedded=true) then pull to 6.1 triggers rip (30 dmg)"),
    TierCase("T1-F11-02", "F11", 1, "desktop", True, "Pull from 8.4 -> 5.9 triggers rip (30 dmg) + CRIT text"),
    TierCase("T1-F11-03", "F11", 1, "mobile", True, "Mobile touch pull 8.0 -> 6.0 triggers rip (30 dmg)"),
    TierCase("T1-F11-04", "F11", 1, "desktop", True, "Reverse Draw during 1.5x stun deals 45 dmg"),
    TierCase("T1-F11-05", "F11", 1, "desktop", True, "stats.rips increments and second pull without re-arming does not re-fire"),
    # F12: Purple Sector: Galvanic Cooling 9~11 (Stage 1)
    TierCase("T1-F12-01", "F12", 1, "desktop", True, "Purple sector (9.5) cools heat by 0.75 * 0.5 = 0.375 in 500ms"),
    TierCase("T1-F12-02", "F12", 1, "desktop", True, "Green sector (2.0) cools heat at 0.25 * 0.5 = 0.125 in 500ms (1/3 rate)"),
    TierCase("T1-F12-03", "F12", 1, "desktop", True, "Red idle (7.5) cools slowly at 0.05 * 0.5 = 0.025 in 500ms"),
    TierCase("T1-F12-04", "F12", 1, "desktop", True, "Entering purple at heat ~0.40 (<0.75) cools rapidly without discharge"),
    TierCase("T1-F12-05", "F12", 1, "desktop", True, "3x cooling applies across frames 9, 10, and 11"),
    # F13: Purple Sector: Overload Lightning Burst (Stage 1/2/4)
    TierCase("T1-F13-01", "F13", 1, "desktop", True, "Crossing 9.0 at heat ~0.80 resets heat=0 and deals 45 dmg"),
    TierCase("T1-F13-02", "F13", 2, "desktop", True, "Overload Burst hits enemy for 45 dmg even from xMin (ranged)"),
    TierCase("T1-F13-03", "F13", 2, "desktop", True, "Overload Burst paralyzes enemy (stunned) for 1000ms"),
    TierCase("T1-F13-04", "F13", 1, "mobile", True, "Mobile touch Overload triggers discharge=1, overloads=1, LIGHTNING text"),
    TierCase("T1-F13-05", "F13", 4, "desktop", True, "Overload deals 45 base dmg (or 45*vulnMult) and spawns lightningBolts"),
    # F14: Friction Heat & Thermometer Arc (Stage 1)
    TierCase("T1-F14-01", "F14", 1, "desktop", True, "Scrubbing |dTheta|=2.0 rad in red raises heat by ~0.32"),
    TierCase("T1-F14-02", "F14", 1, "desktop", True, "Scrubbing |dTheta|=3.0 rad in 0~6 keeps heat=0"),
    TierCase("T1-F14-03", "F14", 1, "desktop", True, "Both clockwise and counter-clockwise motion in 7~8 increase heat"),
    TierCase("T1-F14-04", "F14", 1, "desktop", True, "Thermometer center ring highlights sweet spot when heat=0.82 vs heat=0"),
    TierCase("T1-F14-05", "F14", 1, "desktop", True, "Initial state at run start has heat=0 and maxHeat=1.0"),
    # F15: Tendon Burnout Penalty (Stage 1/4)
    TierCase("T1-F15-01", "F15", 1, "desktop", True, "Scrubbing in 7~8 to heat=1.0 triggers burnout=1 and 1500ms lockout"),
    TierCase("T1-F15-02", "F15", 1, "desktop", True, "Red Cleave and Reverse Draw deal 0 dmg during burnout lockout"),
    TierCase("T1-F15-03", "F15", 1, "desktop", True, "After 1550ms lockout ends, burnoutRemainingMs=0, heat=0, attacks resume"),
    TierCase("T1-F15-04", "F15", 1, "desktop", True, "Green 0~4 movement still works during burnout lockout"),
    TierCase("T1-F15-05", "F15", 4, "desktop", True, "Burnout spawns smokeParticles > 0 and triggers sfxCounts.burnout"),
    # F16: Remove Legacy Rhythm Judgement (Stage 1)
    TierCase("T1-F16-01", "F16", 1, "desktop", True, "5000ms motor spin emits zero EARLY/抢拍/-5 feedback"),
    TierCase("T1-F16-02", "F16", 1, "desktop", True, "Chaotic scratching emits no rhythm miss and does not drain zombie HP"),
    TierCase("T1-F16-03", "F16", 1, "desktop", True, "Desktop HUD shows no Day 2 score/stakeHp/beat judgment fields"),
    TierCase("T1-F16-04", "F16", 1, "mobile", True, "Mobile HUD displays Wave/HP/Patches only without Day 2 beat counter"),
    TierCase("T1-F16-05", "F16", 1, "desktop", True, "Crossing 7.0 deals full damage regardless of 130 BPM beat phase"),
    # F17: Zombie HP & Spatial Attack Range (Stage 2)
    TierCase("T1-F17-01", "F17", 2, "desktop", True, "Wave 1 starts with zombie.hp=100, maxHp=100, enemy to the right"),
    TierCase("T1-F17-02", "F17", 2, "desktop", True, "Cleave out of range at xMin whiffs (0 dmg, whiff>=1, MISS)"),
    TierCase("T1-F17-03", "F17", 2, "desktop", True, "Marching into attackRangePx then Cleave deals 12 dmg"),
    TierCase("T1-F17-04", "F17", 2, "desktop", True, "Reverse Draw-Slash out of range whiffs with 0 enemy dmg"),
    TierCase("T1-F17-05", "F17", 2, "desktop", True, "Taking repeated unparried hits to zombie.hp=0 transitions to defeat"),
    # F18: Wave 1: Church Penitent (Stage 2)
    TierCase("T1-F18-01", "F18", 2, "desktop", True, "Wave 1 spawns penitent (200 HP, 0 shield) approaching zombie"),
    TierCase("T1-F18-02", "F18", 2, "desktop", True, "Penitent 800ms yellow windup deals 15 unparried dmg (hp 100->85)"),
    TierCase("T1-F18-03", "F18", 2, "desktop", True, "Blue Parry on Penitent strike gives 0 dmg, 1500ms 1.5x stun, -0.30 heat"),
    TierCase("T1-F18-04", "F18", 2, "desktop", True, "Cleave during Penitent 1.5x parry stun deals 18 dmg"),
    TierCase("T1-F18-05", "F18", 2, "desktop", True, "Reducing Penitent HP to 0 transitions cleanly to drafting"),
    # F19: Wave 2: Silver Heavy Shieldbearer (Stage 2)
    TierCase("T1-F19-01", "F19", 2, "desktop", True, "Wave 2 spawns shield_knight (380 HP, 100 Shield)"),
    TierCase("T1-F19-02", "F19", 2, "desktop", True, "Shielded Cleave/Chainsaw deflect for 1 dmg each (DEFLECT)"),
    TierCase("T1-F19-03", "F19", 2, "desktop", True, "Reverse Draw-Slash shatters shield to 0 + 800ms stunned"),
    TierCase("T1-F19-04", "F19", 2, "desktop", True, "Overload Burst deals full 45 mixed dmg through shield"),
    TierCase("T1-F19-05", "F19", 2, "desktop", True, "Unparried Shieldbearer hammer deals 18 dmg to zombie"),
    # F20: Shieldbearer Holy Chant Heal (Stage 2)
    TierCase("T1-F20-01", "F20", 2, "desktop", True, "5.0s after shield break Shieldbearer enters channel_heal (2500ms)"),
    TierCase("T1-F20-02", "F20", 2, "desktop", True, "Uninterrupted 2.5s channel_heal restores ~50 HP (capped at 380)"),
    TierCase("T1-F20-03", "F20", 2, "desktop", True, "Dealing >=40 cumulative damage interrupts channel_heal immediately"),
    TierCase("T1-F20-04", "F20", 2, "desktop", True, "Overload Burst interrupts channel_heal and paralyzes 1.0s"),
    TierCase("T1-F20-05", "F20", 2, "desktop", True, "channel_heal re-triggers 5.0s after completion or interruption"),
    # F21: Wave 3 Boss: Guillotine Executioner (Stage 2)
    TierCase("T1-F21-01", "F21", 2, "desktop", True, "Wave 3 spawns executioner (750 HP, 0 Shield)"),
    TierCase("T1-F21-02", "F21", 2, "desktop", True, "Both 700ms Boss hammers (18 dmg each) are parryable in Blue 5~6"),
    TierCase("T1-F21-03", "F21", 2, "desktop", True, "Boss windup_aoe red ring is unblockable: Blue Parry inside takes 35 dmg"),
    TierCase("T1-F21-04", "F21", 2, "desktop", True, "Rewinding 0~4 outside centerX - 70 before 1000ms takes 0 AoE dmg"),
    TierCase("T1-F21-05", "F21", 2, "desktop", True, "Post-AoE vulnerable phase (2500ms, 1.25x) amplifies Cleave to 15 dmg"),
    # F22: Inter-Wave 3-Choose-1 Card Draft (Stage 3)
    TierCase("T1-F22-01", "F22", 3, "desktop", True, "Wave 1 defeat shows 3 unique draft cards and 3 valid draftCard rects"),
    TierCase("T1-F22-02", "F22", 3, "desktop", True, "Picking card equips patch, heals +30 HP (60->90), starts Wave 2"),
    TierCase("T1-F22-03", "F22", 3, "mobile", True, "Mobile 390x844 draft cards unclipped/disjoint; tap equips and starts Wave 2"),
    TierCase("T1-F22-04", "F22", 3, "desktop", True, "Wave 2 draft offers 3 unique patches excluding Wave 1 equipped patch"),
    TierCase("T1-F22-05", "F22", 3, "desktop", True, "Wave 3 Boss defeat skips draft and transitions directly to victory"),
    # F23: Patch #1 Double-Edged Saw (Stage 3)
    TierCase("T1-F23-01", "F23", 3, "desktop", True, "Equipping double_edge_saw adds Patch #1 and renders dual red line"),
    TierCase("T1-F23-02", "F23", 3, "desktop", True, "Single stroke across 7.0 and 7.5 triggers hits on both lines"),
    TierCase("T1-F23-03", "F23", 3, "desktop", True, "High-frequency oscillation across 7.0..7.5 achieves >=30 hitsPerSec"),
    TierCase("T1-F23-04", "F23", 3, "mobile", True, "Mobile touch oscillation across 7.0..7.5 doubles chainsaw hit cadence"),
    TierCase("T1-F23-05", "F23", 3, "desktop", True, "Crossing only 7.5 (7.3 -> 7.7 -> 7.3) triggers saw hit independently"),
    # F24: Patch #2 Barbed Soul Hook (Stage 3)
    TierCase("T1-F24-01", "F24", 3, "desktop", True, "barbed_soul_hook Reverse Draw shatters shield and deals 60 dmg"),
    TierCase("T1-F24-02", "F24", 3, "desktop", True, "barbed_soul_hook Reverse Draw hit heals zombie +12 HP"),
    TierCase("T1-F24-03", "F24", 3, "desktop", True, "Unshielded Reverse Draw deals 60 base dmg (75 during 1.25x Boss vuln)"),
    TierCase("T1-F24-04", "F24", 3, "desktop", True, "Two Reverse Draws heal +12 HP each time"),
    TierCase("T1-F24-05", "F24", 3, "desktop", True, "Normal Cleave remains 12 dmg (Patch #2 buffs Reverse Draw only)"),
    # F25: Patch #3 Seam Arc Patch (Stage 3)
    TierCase("T1-F25-01", "F25", 3, "desktop", True, "seam_arc_splice crossing 9.0 at heat=0.10 fires 15 dmg mini-lightning"),
    TierCase("T1-F25-02", "F25", 3, "desktop", True, "Reverse crossing 9.2 -> 8.8 after 120ms fires 15 dmg mini-lightning"),
    TierCase("T1-F25-03", "F25", 3, "desktop", True, "Seam Arc at xMin hits enemy for 15 dmg (ignores melee range)"),
    TierCase("T1-F25-04", "F25", 3, "desktop", True, "Three Seam Arc hits (45 dmg) interrupt Shieldbearer channel_heal"),
    TierCase("T1-F25-05", "F25", 3, "desktop", True, "Four Seam Arc crossings spaced 140ms deal 60 dmg & spawn lightningBolts"),
    # F26: Patch #4 Recoil Spring Boots (Stage 3)
    TierCase("T1-F26-01", "F26", 3, "desktop", True, "recoil_spring_boots retreats 1.8x faster (-1.26 * stridePx/frame)"),
    TierCase("T1-F26-02", "F26", 3, "desktop", True, "Forward advance remains 1.0 * stridePx/frame with Patch #4"),
    TierCase("T1-F26-03", "F26", 3, "desktop", True, "Retreating out of melee windup before impact sets dodgeCritReady=true"),
    TierCase("T1-F26-04", "F26", 3, "desktop", True, "With dodgeCritReady=true, Cleave deals 36 dmg (3.0x) and consumes buff"),
    TierCase("T1-F26-05", "F26", 3, "desktop", True, "Evading Boss windup_aoe enables 90 dmg (3.0x) Reverse Draw-Slash"),
    # F27: Patch #5 Charged Iron Maiden (Stage 3)
    TierCase("T1-F27-01", "F27", 3, "desktop", True, "charged_iron_maiden Perfect Parry grants 0 dmg and increments parry"),
    TierCase("T1-F27-02", "F27", 3, "desktop", True, "Perfect Parry with Patch #5 sets heat=0.85 instead of -0.30"),
    TierCase("T1-F27-03", "F27", 3, "desktop", True, "Perfect Parry with Patch #5 fires free 45 dmg Overload + paralyze"),
    TierCase("T1-F27-04", "F27", 3, "desktop", True, "Pushing 8->9 right after Patch #5 Parry fires SECOND 45 dmg Overload"),
    TierCase("T1-F27-05", "F27", 4, "desktop", True, "Patch #5 Parry increments sfxCounts.parry, sfxCounts.overload, lightningBolts"),
    # F28: Patch #6 Superconduct Oil (Stage 3)
    TierCase("T1-F28-01", "F28", 3, "desktop", True, "superconduct_oil raises maxHeat to 1.20"),
    TierCase("T1-F28-02", "F28", 3, "desktop", True, "Heat at 1.05 (< 1.20) causes zero burnout with Patch #6"),
    TierCase("T1-F28-03", "F28", 3, "desktop", True, "Cleave at heat >= 0.50 deals 18 dmg (1.5x)"),
    TierCase("T1-F28-04", "F28", 3, "desktop", True, "Chainsaw (9 dmg) and Reverse Draw (45 dmg) get 1.5x at heat >= 0.50"),
    TierCase("T1-F28-05", "F28", 3, "desktop", True, "Burnout triggers at 1.20 for 1500ms then resets heat=0"),
    # F29: 5 Procedural Combat SFX (Stage 4)
    TierCase("T1-F29-01", "F29", 4, "desktop", False, "Perfect Parry emits sfxCounts.parry >= 1 with peakDbfs < 0"),
    TierCase("T1-F29-02", "F29", 4, "desktop", False, "Shield deflect emits sfxCounts.deflect >= 1 with peakDbfs < 0"),
    TierCase("T1-F29-03", "F29", 4, "desktop", False, "Shield shatter emits sfxCounts.shatter >= 1 with peakDbfs < 0"),
    TierCase("T1-F29-04", "F29", 4, "desktop", False, "Overload Burst emits sfxCounts.overload >= 1 with peakDbfs < 0"),
    TierCase("T1-F29-05", "F29", 4, "desktop", False, "Burnout emits sfxCounts.burnout >= 1, peakDbfs < 0, MP3 200/206"),
    # F30: Disc & Battlefield VFX (Stage 4)
    TierCase("T1-F30-01", "F30", 4, "desktop", True, "Rapid red sector scratching spawns vfxCounts.sparks > 0"),
    TierCase("T1-F30-02", "F30", 4, "desktop", True, "Overload Burst spawns vfxCounts.lightningBolts >= 1"),
    TierCase("T1-F30-03", "F30", 4, "desktop", True, "Shield shatter spawns vfxCounts.shatterParticles > 0"),
    TierCase("T1-F30-04", "F30", 4, "desktop", True, "Tendon Burnout spawns vfxCounts.smokeParticles > 0"),
    TierCase("T1-F30-05", "F30", 4, "desktop", True, "Equipped patches draw sector rim dots; Wave 1-3 enemy silhouettes distinct"),
    # F31: Top HUD, End-Screen & 1-Click Restart (Stage 4)
    TierCase("T1-F31-01", "F31", 4, "desktop", True, "Desktop HUD Wave/HP/Patches non-overlapping inside [0,W]x[0,bfH]"),
    TierCase("T1-F31-02", "F31", 4, "mobile", True, "Mobile HUD Wave/HP/Patches non-overlapping with muteBtn in 390x844"),
    TierCase("T1-F31-03", "F31", 4, "desktop", True, "Victory endModal, restartBtn, and CC BY 4.0 creditShown=true"),
    TierCase("T1-F31-04", "F31", 4, "desktop", True, "Clicking restartBtn after 1050ms resets run without page reload"),
    TierCase("T1-F31-05", "F31", 4, "mobile", True, "Tapping lower turntable on defeat after 1050ms restarts run cleanly"),
)

assert len(TIER1_CASES) == 155
