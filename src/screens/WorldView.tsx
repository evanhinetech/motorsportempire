// The walkable campus. A top-down world that scrolls with your character: walk to a door to
// go inside a building, bump into people for tips. Layout, collision and doors live in
// src/world/layout.ts; this file only draws and handles input.

import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { TECH_INFO, TIERS, techLevelCost } from '../engine/data';
import { capacity, raceCarRating, researchPoints } from '../engine/sim';
import type { GameState } from '../engine/types';
import { useActiveGame } from '../state/GameContext';
import { Text } from '../ui/Text';
import { Button } from '../ui/kit';
import type { Tab } from '../ui/tabs';
import { EraId, theme } from '../ui/theme';
import {
  DOOR_RANGE, Poi, SPAWN, TALK_RANGE, WALK_SPEED, WORLD, buildings, cameraFor, factoryWidth, findPath, nearest, pointsOfInterest, solids, step, tapTarget,
} from '../world/layout';
import { PALETTES, Pal } from '../world/palette';

/** Where the character is, kept between visits so you come back out of the door you went in. */
const saved = { x: SPAWN.x, y: SPAWN.y, facing: 1 as 1 | -1, helpSeen: false };

// ---------- the character ----------
const OUTFITS: Record<EraId, { body: string; legs: string; hair: string }> = {
  garage: { body: '#3E5C8A', legs: '#2E4568', hair: '#4A2C1D' },
  turbo: { body: '#14234B', legs: '#0E1838', hair: '#2A1A10' },
  millennium: { body: '#5C6B80', legs: '#3B4554', hair: '#3A2A1E' },
  electric: { body: '#0E1116', legs: '#2A2F38', hair: '#2A1E14' },
};

function Person({ body, legs, hair, accent, phase, facing, size = 1 }: { body: string; legs: string; hair: string; accent: string; phase: number; facing: 1 | -1; size?: number }) {
  const swing = Math.sin(phase) * 3;
  return (
    <Svg width={30 * size} height={40 * size} viewBox="0 0 30 40" style={{ transform: [{ scaleX: facing }] }}>
      <Ellipse cx={15} cy={37} rx={9} ry={3} fill="#00000030" />
      <Rect x={10} y={26 + Math.max(0, swing)} width={4} height={9 - Math.max(0, swing)} rx={2} fill={legs} />
      <Rect x={16} y={26 + Math.max(0, -swing)} width={4} height={9 - Math.max(0, -swing)} rx={2} fill={legs} />
      <Rect x={8} y={14} width={14} height={15} rx={5} fill={body} />
      <Rect x={14} y={15} width={2.5} height={10} fill={accent} />
      <Circle cx={15} cy={9} r={6} fill="#E8B48A" />
      <Path d="M9 8 Q15 1 21 8 L21 6 Q15 0 9 6 Z" fill={hair} />
      <Circle cx={17.5} cy={9} r={1} fill="#2A1A10" />
    </Svg>
  );
}

// ---------- the world drawing (re-drawn only when the company changes, not every step) ----------
const Scene = memo(function Scene({ s, era }: { s: GameState; era: EraId }) {
  const p: Pal = PALETTES[era];
  const brand = s.company.color;
  const tier = s.racing.unlockedTier;
  const fw = factoryWidth(s);
  const teeth = Math.max(6, Math.round(fw / 36));
  const floors = Math.max(3, Math.min(9, 3 + Math.floor(s.prestige / 12)));
  const towerTop = 1062 - floors * 18;
  const avgTech = (s.tech.engine + s.tech.chassis + s.tech.comfort + s.tech.electronics + s.tech.manufacturing + s.tech.electric) / 6;
  const parked = Math.min(14, Math.floor(Math.log10((s.reports[0]?.unitsSold ?? 0) + 1) * 3));
  const trees = [[30, 470], [870, 470], [30, 760], [380, 560], [520, 560], [380, 680], [520, 680], [870, 830], [30, 840], [470, 1240], [540, 1200], [620, 1260], [700, 1200], [860, 1290], [20, 1290]];

  return (
    <Svg width={WORLD.w} height={WORLD.h} viewBox={`0 0 ${WORLD.w} ${WORLD.h}`}>
      <Rect x={0} y={0} width={WORLD.w} height={WORLD.h} fill={p.ground} />
      <Rect x={0} y={480} width={WORLD.w} height={280} fill={p.grass} />
      <Rect x={0} y={0} width={WORLD.w} height={22} fill={p.roof} />

      {/* roads */}
      <Rect x={430} y={440} width={40} height={WORLD.h - 440} fill={p.road} />
      <Rect x={0} y={760} width={WORLD.w} height={50} fill={p.road} />
      <Rect x={0} y={1110} width={WORLD.w} height={44} fill={p.road} />
      <Rect x={190} y={700} width={30} height={60} fill={p.road} />
      <Rect x={680} y={700} width={30} height={60} fill={p.road} />
      <Path d="M450 450 V750 M450 820 V1100 M450 1164 V1320" stroke={p.line} strokeWidth={2} strokeDasharray="12 12" />
      <Path d="M0 785 H420 M480 785 H900 M0 1132 H420 M480 1132 H900" stroke={p.line} strokeWidth={2} strokeDasharray="12 12" />

      {/* race track */}
      <Rect x={60} y={50} width={780} height={330} rx={165} fill={p.asphalt} />
      <Rect x={60} y={50} width={780} height={330} rx={165} fill="none" stroke="#D62828" strokeWidth={6} strokeDasharray="16 16" />
      <Rect x={60} y={50} width={780} height={330} rx={165} fill="none" stroke="#FFFFFF" strokeWidth={6} strokeDasharray="16 16" strokeDashoffset={16} />
      <Rect x={130} y={120} width={640} height={190} rx={95} fill={p.grass} />
      <Rect x={446} y={50} width={8} height={70} fill="#FFFFFF" />
      <Rect x={300} y={386} width={300} height={30} fill={p.wall2} />
      <Rect x={300} y={382} width={300} height={8} fill={brand} />
      {[0, 1, 2, 3, 4, 5].map((i) => <Rect key={i} x={312 + i * 48} y={396} width={36} height={4} fill={p.roof} />)}
      {tier >= 3 && (<><Rect x={90} y={388} width={180} height={24} fill={p.wall2} /><Rect x={90} y={384} width={180} height={6} fill={brand} /></>)}
      {tier >= 6 && (<><Rect x={630} y={388} width={180} height={24} fill={p.wall2} /><Rect x={630} y={384} width={180} height={6} fill={brand} /></>)}
      {tier >= 8 && [70, 830].map((x) => (
        <G key={x}><Rect x={x - 3} y={28} width={6} height={50} fill={p.roof} /><Rect x={x - 14} y={24} width={28} height={10} fill="#FFF6C8" /></G>
      ))}
      <Rect x={430} y={416} width={40} height={24} fill={p.road} />
      <Path d="M430 416 H470" stroke={p.line} strokeWidth={4} />

      {/* marketing */}
      <Rect x={78} y={566} width={262} height={138} fill={p.shadow} />
      <Rect x={70} y={560} width={270} height={140} fill={p.wall} />
      <Rect x={70} y={552} width={270} height={12} fill={p.roof} />
      <Rect x={140} y={520} width={5} height={34} fill={p.roof} /><Rect x={265} y={520} width={5} height={34} fill={p.roof} />
      <Rect x={110} y={498} width={190} height={40} fill={brand} />
      <Rect x={124} y={512} width={100} height={10} fill="#FFFFFF" />
      {[0, 1, 2].map((r) => [0, 1, 2, 3, 4].map((c) => <Rect key={`${r}${c}`} x={88 + c * 50} y={578 + r * 30} width={34} height={18} fill={p.glass} />))}
      <Rect x={190} y={668} width={30} height={32} fill={p.roof} />
      {s.regions.map((_, i) => (
        <G key={i}><Rect x={80 + i * 20} y={706} width={2.5} height={26} fill={p.roof} /><Path d={`M82.5 706 L96 711 L82.5 716 Z`} fill={i === 0 ? brand : p.glass} /></G>
      ))}

      {/* research lab */}
      {avgTech >= 4 && <Rect x={790} y={600} width={60} height={100} fill={p.wall2} />}
      <Circle cx={695} cy={560} r={58} fill={p.wall2} />
      <Path d="M695 502 V478" stroke={p.roof} strokeWidth={4} />
      <Circle cx={695} cy={474} r={6} fill={brand} />
      <Rect x={560} y={556} width={240} height={144} fill={p.wall} />
      <Rect x={560} y={556} width={240} height={10} fill={p.roof} />
      <Rect x={578} y={584} width={204} height={22} fill={p.glass} />
      <Rect x={578} y={622} width={204} height={22} fill={p.glass} />
      <Rect x={680} y={668} width={30} height={32} fill={p.roof} />
      {p.solar && <Rect x={796} y={608} width={50} height={10} fill={p.solar} />}

      {/* factory */}
      <Rect x={48} y={928} width={fw} height={166} fill={p.shadow} />
      <Rect x={40} y={920} width={fw} height={170} fill={p.wall} />
      {Array.from({ length: teeth }, (_, i) => {
        const tw = fw / teeth;
        const x = 40 + i * tw;
        return <Path key={i} d={`M${x} 920 L${x} 884 L${x + tw} 920 Z`} fill={p.roof} />;
      })}
      <Rect x={40 + fw - 44} y={830} width={22} height={90} fill={p.roof} />
      <Circle cx={40 + fw - 30} cy={818} r={12} fill={p.smoke} opacity={0.9} />
      <Circle cx={40 + fw - 14} cy={798} r={16} fill={p.smoke} opacity={0.7} />
      <Rect x={40 + 140} y={950} width={fw - 170} height={22} fill={p.glass} />
      <Rect x={40 + 50} y={1040} width={40} height={50} fill={p.roof} />
      <Rect x={40 + 140} y={1010} width={80} height={80} fill={p.roof} />
      <Path d="M180 1026 H260 M180 1042 H260 M180 1058 H260 M180 1074 H260" stroke={p.wall2} strokeWidth={3} />
      {p.solar && <Rect x={52} y={926} width={fw - 80} height={8} fill={p.solar} />}

      {/* company HQ */}
      <Rect x={648} y={towerTop + 8} width={140} height={1062 - towerTop} fill={p.shadow} />
      <Rect x={640} y={towerTop} width={140} height={1062 - towerTop} fill={p.wall} />
      {Array.from({ length: floors }, (_, i) => (
        <Rect key={i} x={652} y={towerTop + 6 + i * 18} width={116} height={9} fill={p.glass} />
      ))}
      <Rect x={600} y={1058} width={220} height={32} fill={p.wall2} />
      <Rect x={690} y={1062} width={40} height={28} fill={p.roof} />
      <Rect x={709} y={towerTop - 34} width={3} height={34} fill={p.roof} />
      <Path d={`M712 ${towerTop - 34} L736 ${towerTop - 27} L712 ${towerTop - 20} Z`} fill={brand} />

      {/* car park: finished cars, more as sales grow */}
      <Rect x={60} y={1180} width={340} height={110} fill={p.asphalt} opacity={0.35} />
      {Array.from({ length: 8 }, (_, i) => <Rect key={`l${i}`} x={64 + i * 42} y={1186} width={2} height={44} fill={p.line} />)}
      {Array.from({ length: 8 }, (_, i) => <Rect key={`m${i}`} x={64 + i * 42} y={1240} width={2} height={44} fill={p.line} />)}
      {Array.from({ length: parked }, (_, i) => (
        <Rect key={`c${i}`} x={72 + (i % 7) * 42} y={i < 7 ? 1192 : 1246} width={26} height={34} rx={6} fill={i % 3 === 0 ? brand : i % 3 === 1 ? p.glass : p.wall2} />
      ))}

      {trees.map(([x, y]) => (
        <G key={`${x}-${y}`}>
          <Circle cx={x + 4} cy={y + 12} r={14} fill={p.shadow} />
          <Circle cx={x} cy={y} r={15} fill={p.tree} />
          <Circle cx={x - 4} cy={y - 4} r={6} fill="#FFFFFF22" />
        </G>
      ))}
    </Svg>
  );
});

/** Building name signs, drawn in the era's lettering. */
const Signs = memo(function Signs({ s }: { s: GameState }) {
  const t = theme();
  return (
    <>
      {buildings(s).map((b) => (
        <View key={b.tab} pointerEvents="none" style={{ position: 'absolute', left: b.door.x - 70, top: b.door.y - (b.tab === 'track' ? 30 : 12), width: 140, alignItems: 'center' }}>
          <View style={{ backgroundColor: t.panel, borderColor: t.cardBorder, borderWidth: Math.max(1, t.cardBorderWidth), borderRadius: Math.min(t.radius, 8), paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ fontFamily: 'display', fontSize: 12 }} numberOfLines={1}>{b.name}</Text>
          </View>
        </View>
      ))}
    </>
  );
});

function poiLine(s: GameState, id: string): string {
  switch (id) {
    case 'news':
      return s.news[0]?.text ?? 'No news yet.';
    case 'mechanic': {
      const t = s.racing.tier ?? s.racing.pendingTier;
      if (t === null) return "We're not entered in a series. Pick one inside the track.";
      return `Our car is rated ${raceCarRating(s)}. The ${TIERS[t].short} field averages ${TIERS[t].fieldAvg}.`;
    }
    case 'foreman': {
      const used = s.reports[0]?.unitsSold ?? 0;
      const pct = Math.round((used / capacity(s)) * 100);
      if (!s.cars.some((c) => c.status === 'production')) return 'The line is quiet. Design a car and we will build it.';
      return pct >= 95 ? `We built ${used.toLocaleString()} cars and we're flat out. We need a bigger factory!` : `We built ${used.toLocaleString()} cars last quarter, ${pct}% of what we can make.`;
    }
    case 'scientist': {
      const a = s.researchFocus;
      if (s.tech[a] >= 10) return 'Every project is finished. Remarkable work.';
      const q = Math.ceil(Math.max(0, techLevelCost(s.tech[a]) - s.researchProgress[a]) / Math.max(1, researchPoints(s)));
      return `${TECH_INFO[a].name} level ${s.tech[a] + 1} in about ${q} quarter${q === 1 ? '' : 's'}.`;
    }
    case 'marketer':
      return s.marketingLevel === 0 ? `Awareness is only ${Math.round(s.awareness)}. Give us a marketing budget!` : `Awareness is ${Math.round(s.awareness)} across ${s.regions.length} market${s.regions.length > 1 ? 's' : ''}.`;
    default:
      return '';
  }
}

const NPC_LOOK: Record<string, { body: string; legs: string; hair: string; accent: string }> = {
  mechanic: { body: '#D62828', legs: '#2A2F38', hair: '#2A1A10', accent: '#FFFFFF' },
  foreman: { body: '#F5A524', legs: '#3E5C8A', hair: '#5A3A22', accent: '#3B2416' },
  scientist: { body: '#FFFFFF', legs: '#4A5878', hair: '#8A8A8A', accent: '#4FA3DB' },
  marketer: { body: '#7B2CBF', legs: '#2A2F38', hair: '#1A1A1A', accent: '#F5C400' },
};

const People = memo(function People() {
  return (
    <>
      {pointsOfInterest().map((poi) => (
        <View key={poi.id} pointerEvents="none" style={{ position: 'absolute', left: poi.x - 15, top: poi.y - 34 }}>
          {poi.kind === 'board' ? (
            <Svg width={30} height={40} viewBox="0 0 30 40">
              <Rect x={13} y={18} width={4} height={20} fill="#5A3A22" />
              <Rect x={1} y={2} width={28} height={20} rx={2} fill="#F7EDD8" stroke="#5A3A22" strokeWidth={2} />
              <Path d="M6 8 H24 M6 12 H20 M6 16 H22" stroke="#5A3A22" strokeWidth={1.5} />
            </Svg>
          ) : (
            <Person {...NPC_LOOK[poi.id]} phase={0} facing={-1} />
          )}
        </View>
      ))}
    </>
  );
});

// ---------- input: on-screen joystick ----------
function Joystick({ onMove }: { onMove: (v: { x: number; y: number } | null) => void }) {
  const t = theme();
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const R = 44;
  const handle = (lx: number, ly: number) => {
    let x = lx - 60;
    let y = ly - 60;
    const d = Math.hypot(x, y);
    if (d > R) { x = (x / d) * R; y = (y / d) * R; }
    setKnob({ x, y });
    onMove(d < 6 ? null : { x: x / R, y: y / R });
  };
  const end = () => { setKnob({ x: 0, y: 0 }); onMove(null); };
  return (
    <View
      accessibilityLabel="Joystick: drag to walk"
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => handle(e.nativeEvent.locationX, e.nativeEvent.locationY)}
      onResponderMove={(e) => handle(e.nativeEvent.locationX, e.nativeEvent.locationY)}
      onResponderRelease={end}
      onResponderTerminate={end}
      style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: t.text + '22', borderWidth: 2, borderColor: t.text + '44' }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: 60 - 24 + knob.x, top: 60 - 24 + knob.y, width: 48, height: 48, borderRadius: 24, backgroundColor: t.panel, borderWidth: 2, borderColor: t.cardBorder, opacity: 0.95 }} />
    </View>
  );
}

// ---------- the view ----------
export default function WorldView({ go, onMap }: { go: (t: Tab) => void; onMap: () => void }) {
  const { game: s } = useActiveGame();
  const t = theme();
  const [view, setView] = useState({ w: 0, h: 0 });
  const [frame, setFrame] = useState({ x: saved.x, y: saved.y, phase: 0, facing: saved.facing, moving: false });
  const [help, setHelp] = useState(!saved.helpSeen);

  const boxes = useMemo(() => solids(s), [s.factoryLevel]); // eslint-disable-line react-hooks/exhaustive-deps
  const doors = useMemo(() => buildings(s).map((b) => b.door), [s.factoryLevel]); // eslint-disable-line react-hooks/exhaustive-deps
  const pois = useMemo(() => pointsOfInterest(), []);

  const input = useRef({ stick: null as { x: number; y: number } | null, keys: new Set<string>(), path: [] as { x: number; y: number }[] });
  const pos = useRef({ x: saved.x, y: saved.y, phase: 0, facing: saved.facing });

  // keyboard on web: arrows and WASD
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const map: Record<string, string> = { ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r', w: 'u', s: 'd', a: 'l', d: 'r', W: 'u', S: 'd', A: 'l', D: 'r' };
    const down = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = map[e.key];
      if (k) { input.current.keys.add(k); input.current.path = []; e.preventDefault(); }
    };
    const up = (e: KeyboardEvent) => { const k = map[e.key]; if (k) input.current.keys.delete(k); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  // movement loop
  useEffect(() => {
    let raf = 0;
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const inp = input.current;
      let vx = 0;
      let vy = 0;
      if (inp.stick) { vx = inp.stick.x; vy = inp.stick.y; }
      else if (inp.keys.size) {
        vx = (inp.keys.has('r') ? 1 : 0) - (inp.keys.has('l') ? 1 : 0);
        vy = (inp.keys.has('d') ? 1 : 0) - (inp.keys.has('u') ? 1 : 0);
        const m = Math.hypot(vx, vy) || 1; vx /= m; vy /= m;
      } else if (inp.path.length) {
        const wp = inp.path[0];
        const dx = wp.x - pos.current.x;
        const dy = wp.y - pos.current.y;
        const d = Math.hypot(dx, dy);
        if (d < 4) inp.path.shift(); else { vx = dx / d; vy = dy / d; }
      }
      const p = pos.current;
      if (vx || vy) {
        const r = step(p, vx * WALK_SPEED * dt, vy * WALK_SPEED * dt, boxes);
        if (!r.moved) inp.path = [];
        const dist = Math.hypot(r.x - p.x, r.y - p.y);
        p.x = r.x; p.y = r.y; p.phase += dist / 6;
        if (Math.abs(vx) > 0.2) p.facing = vx > 0 ? 1 : -1;
        saved.x = p.x; saved.y = p.y; saved.facing = p.facing;
        setFrame({ x: p.x, y: p.y, phase: p.phase, facing: p.facing, moving: dist > 0 });
      } else {
        setFrame((f) => (f.moving ? { ...f, moving: false } : f));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [boxes]);

  const cam = cameraFor(frame, view);
  const door = nearest(frame, doors, DOOR_RANGE);
  const poi: Poi | null = nearest(frame, pois, TALK_RANGE);
  const outfit = OUTFITS[t.id];
  const dismissHelp = () => { if (help) { setHelp(false); saved.helpSeen = true; } };

  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: PALETTES[t.id].ground }} onLayout={(e: LayoutChangeEvent) => setView({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {/* the world, moved so the character stays centred; tap anywhere to walk there */}
      <View
        onStartShouldSetResponder={() => true}
        onResponderRelease={(e) => {
          const tapped = tapTarget({ x: e.nativeEvent.locationX + cam.x, y: e.nativeEvent.locationY + cam.y }, s);
          input.current.path = findPath(pos.current, tapped, boxes) ?? [];
          dismissHelp();
        }}
        style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
      >
        <View pointerEvents="none" style={{ position: 'absolute', left: -cam.x, top: -cam.y, width: WORLD.w, height: WORLD.h }}>
          <Scene s={s} era={t.id} />
          <Signs s={s} />
          <People />
          <View style={{ position: 'absolute', left: frame.x - 15, top: frame.y - 34 }}>
            <Person {...outfit} accent={s.company.color} phase={frame.moving ? frame.phase : 0} facing={frame.facing} />
          </View>
          {poi && (
            <View style={{ position: 'absolute', left: Math.max(8, Math.min(WORLD.w - 228, poi.x - 110)), top: poi.y - 110, width: 220 }}>
              <View style={{ backgroundColor: t.panel, borderColor: t.cardBorder, borderWidth: Math.max(1, t.cardBorderWidth), borderRadius: Math.min(t.radius, 12), padding: 10, gap: 2, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 6, elevation: 4 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: t.dim }}>{poi.label}</Text>
                <Text style={{ fontSize: 13, lineHeight: 17 }} numberOfLines={4}>{poiLine(s, poi.id)}</Text>
              </View>
            </View>
          )}
        </View>
      </View>

      {/* controls */}
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, top: 10, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Button small label="Map view" onPress={onMap} />
        {help && (
          <Pressable onPress={dismissHelp} style={{ flex: 1, marginLeft: 10, backgroundColor: t.panel, borderColor: t.cardBorder, borderWidth: Math.max(1, t.cardBorderWidth), borderRadius: Math.min(t.radius, 10), padding: 8 }}>
            <Text style={{ fontSize: 12, lineHeight: 16 }}>Drag the joystick or tap where to go{Platform.OS === 'web' ? ' (arrow keys work too)' : ''}. Tap a building to walk to its door.</Text>
          </Pressable>
        )}
      </View>

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, bottom: 150, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <Joystick onMove={(v) => { input.current.stick = v; if (v) { input.current.path = []; dismissHelp(); } }} />
        {door && (
          <Button kind="primary" label={`Enter ${door.name}`} onPress={() => go(door.tab)} style={{ minWidth: 150 }} />
        )}
      </View>
    </View>
  );
}
