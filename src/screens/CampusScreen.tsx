// The campus: a drawn map of the company's site. Each building opens one part of the game,
// and grows with the company (factory level, prestige, racing tier, research, markets).
// Stage 1 of the explorable world: the same layout will later become walkable.

import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { FACTORIES, TECH_INFO, TIERS, techLevelCost } from '../engine/data';
import { capacity, companyValue, money, researchPoints, standings } from '../engine/sim';
import type { GameState } from '../engine/types';
import { useActiveGame } from '../state/GameContext';
import { Text } from '../ui/Text';
import { TabIcon } from '../ui/icons';
import { C, Card, Screen, Section, font } from '../ui/kit';
import type { Tab } from '../ui/tabs';
import { EraId, theme } from '../ui/theme';

const VW = 360;
const VH = 470;

interface Pal { ground: string; grass: string; road: string; line: string; asphalt: string; wall: string; wall2: string; roof: string; glass: string; tree: string; trunk: string; shadow: string; smoke: string; solar?: string }

const PALETTES: Record<EraId, Pal> = {
  garage: { ground: '#CDBE8C', grass: '#B9AA73', road: '#9A8768', line: '#E9D9B8', asphalt: '#5B4A3A', wall: '#EAD9B6', wall2: '#D9C49A', roof: '#8C4A2A', glass: '#6B8CA3', tree: '#7C8A3E', trunk: '#6B3A1E', shadow: '#00000022', smoke: '#E9E0CC' },
  turbo: { ground: '#93C26E', grass: '#7FB15B', road: '#5E6470', line: '#FFFFFF', asphalt: '#3B404A', wall: '#FFFFFF', wall2: '#E6EAF0', roof: '#14234B', glass: '#4FA3DB', tree: '#3E8A3E', trunk: '#5A3A22', shadow: '#00000026', smoke: '#E6EAF0' },
  millennium: { ground: '#A3CF80', grass: '#8EC06A', road: '#6F7A88', line: '#F3F5F8', asphalt: '#3E4652', wall: '#DCE2EA', wall2: '#C3CBD6', roof: '#5C6B80', glass: '#5FD2FF', tree: '#3F8F4A', trunk: '#5A3A22', shadow: '#00000026', smoke: '#EEF1F5' },
  electric: { ground: '#D3E5BB', grass: '#C2DBA3', road: '#BDC1B8', line: '#FFFFFF', asphalt: '#2F343C', wall: '#FFFFFF', wall2: '#ECECE7', roof: '#0E1116', glass: '#8E9AAF', tree: '#5E9A55', trunk: '#5A4632', shadow: '#0000001F', smoke: '#FFFFFF', solar: '#24324A' },
};

type Rect4 = { x: number; y: number; w: number; h: number };
interface Building { tab: Tab; name: string; desc: string; hit: Rect4; chip: { x: number; y: number } }

const BUILDINGS: Building[] = [
  { tab: 'track', name: 'Race track', desc: 'Pick a series, sign drivers, develop the car, watch races.', hit: { x: 20, y: 12, w: 320, h: 150 }, chip: { x: 180, y: 78 } },
  { tab: 'marketing', name: 'Marketing', desc: 'Sales report, marketing budget and world markets.', hit: { x: 24, y: 164, w: 124, h: 116 }, chip: { x: 86, y: 152 } },
  { tab: 'lab', name: 'Research lab', desc: 'Research projects, engineers and lab budget.', hit: { x: 212, y: 166, w: 124, h: 112 }, chip: { x: 274, y: 152 } },
  { tab: 'factory', name: 'Factory', desc: 'Design cars, set prices and upgrade manufacturing.', hit: { x: 14, y: 318, w: 204, h: 146 }, chip: { x: 100, y: 306 } },
  { tab: 'hq', name: 'Company HQ', desc: 'Overview, news, competitors, finance and legacy.', hit: { x: 232, y: 318, w: 108, h: 146 }, chip: { x: 288, y: 306 } },
];

/** Point on the track's centre line (a stadium shape) at lap fraction u. */
function trackPoint(u: number) {
  const x0 = 37, y0 = 29, w = 286, h = 98, r = 49;
  const straight = w - 2 * r;
  const arc = Math.PI * r;
  const total = 2 * straight + 2 * arc;
  let d = (((u % 1) + 1) % 1) * total;
  if (d < straight) return { x: x0 + r + d, y: y0 };
  d -= straight;
  if (d < arc) { const a = -Math.PI / 2 + d / r; return { x: x0 + w - r + r * Math.cos(a), y: y0 + r + r * Math.sin(a) }; }
  d -= arc;
  if (d < straight) return { x: x0 + w - r - d, y: y0 + h };
  d -= straight;
  const a = Math.PI / 2 + d / r;
  return { x: x0 + r + r * Math.cos(a), y: y0 + r + r * Math.sin(a) };
}

function statusFor(s: GameState, tab: Tab, short = false): string {
  switch (tab) {
    case 'factory': {
      const used = s.reports[0]?.unitsSold ?? 0;
      return `${Math.round((used / capacity(s)) * 100)}% ${short ? 'capacity' : 'of capacity used'}`;
    }
    case 'marketing':
      return short ? `Awareness ${Math.round(s.awareness)}` : `Awareness ${Math.round(s.awareness)} · ${s.regions.length} market${s.regions.length > 1 ? 's' : ''}`;
    case 'lab': {
      const a = s.researchFocus;
      const left = Math.max(0, techLevelCost(s.tech[a]) - s.researchProgress[a]);
      const q = Math.ceil(left / Math.max(1, researchPoints(s)));
      if (s.tech[a] >= 10) return 'All research done';
      return short ? `Next level in ~${q}q` : `${TECH_INFO[a].name} level ${s.tech[a] + 1} in about ${q} quarter${q === 1 ? '' : 's'}`;
    }
    case 'track': {
      const season = s.racing.season;
      if (s.racing.tier === null || !season) return s.racing.pendingTier !== null ? `Entered: ${TIERS[s.racing.pendingTier].short}` : 'Not racing';
      const pos = standings(season.entrants).findIndex((e) => e.isPlayer) + 1;
      return short ? `${TIERS[s.racing.tier].short} · P${pos}` : `${TIERS[s.racing.tier].name} · P${pos} after ${season.roundsDone} of ${season.totalRounds} rounds`;
    }
    case 'hq':
      return `Worth ${money(companyValue(s))}`;
    default:
      return '';
  }
}

function Tree({ x, y, r, p }: { x: number; y: number; r: number; p: Pal }) {
  return (
    <G>
      <Circle cx={x + 2} cy={y + r * 0.9} r={r * 0.9} fill={p.shadow} />
      <Rect x={x - 1.5} y={y} width={3} height={r} fill={p.trunk} />
      <Circle cx={x} cy={y} r={r} fill={p.tree} />
    </G>
  );
}

function Scene({ s, era }: { s: GameState; era: EraId }) {
  const p = PALETTES[era];
  const brand = s.company.color;
  const tier = s.racing.unlockedTier;
  // factory widens with each factory level
  const fw = 108 + s.factoryLevel * 11;
  const fx = 20;
  const teeth = Math.max(4, Math.round(fw / 22));
  // HQ tower gains floors with prestige
  const floors = Math.max(3, Math.min(9, 3 + Math.floor(s.prestige / 12)));
  const towerTop = 432 - floors * 12;
  const avgTech = (s.tech.engine + s.tech.chassis + s.tech.comfort + s.tech.electronics + s.tech.manufacturing + s.tech.electric) / 6;
  const parked = Math.min(9, Math.floor(Math.log10((s.reports[0]?.unitsSold ?? 0) + 1) * 2));

  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${VW} ${VH}`}>
      <Rect x={0} y={0} width={VW} height={VH} fill={p.ground} />
      {/* grass patches */}
      <Rect x={0} y={166} width={VW} height={130} fill={p.grass} />
      {/* roads */}
      <Rect x={172} y={150} width={16} height={VH - 150} fill={p.road} />
      <Rect x={0} y={296} width={VW} height={18} fill={p.road} />
      <Path d={`M180 300 V310 M60 305 H100 M130 305 H160 M200 305 H240 M270 305 H310`} stroke={p.line} strokeWidth={1.5} strokeDasharray="6 6" />

      {/* race track */}
      <Rect x={22} y={14} width={316} height={128} rx={64} fill={p.asphalt} />
      <Rect x={22} y={14} width={316} height={128} rx={64} fill="none" stroke="#D62828" strokeWidth={3} strokeDasharray="8 8" />
      <Rect x={22} y={14} width={316} height={128} rx={64} fill="none" stroke="#FFFFFF" strokeWidth={3} strokeDasharray="8 8" strokeDashoffset={8} />
      <Rect x={52} y={44} width={256} height={68} rx={34} fill={p.grass} />
      <Rect x={178} y={14} width={4} height={30} fill="#FFFFFF" />
      {/* grandstands: more as you climb the motorsport ladder */}
      <Rect x={124} y={146} width={112} height={12} fill={p.wall2} />
      <Rect x={124} y={144} width={112} height={4} fill={brand} />
      {tier >= 3 && (<><Rect x={40} y={146} width={70} height={10} fill={p.wall2} /><Rect x={40} y={144} width={70} height={3} fill={brand} /></>)}
      {tier >= 6 && (<><Rect x={250} y={146} width={70} height={10} fill={p.wall2} /><Rect x={250} y={144} width={70} height={3} fill={brand} /></>)}
      {tier >= 8 && [30, 330].map((x) => (
        <G key={x}><Rect x={x - 1.5} y={4} width={3} height={22} fill={p.roof} /><Rect x={x - 6} y={2} width={12} height={5} fill="#FFF6C8" /></G>
      ))}

      {/* marketing division: billboard on the roof, a flag per market */}
      <Rect x={34} y={206} width={112} height={8} fill={p.shadow} />
      <Rect x={30} y={198} width={112} height={74} fill={p.wall} />
      <Rect x={30} y={194} width={112} height={6} fill={p.roof} />
      <Rect x={58} y={172} width={3} height={22} fill={p.roof} /><Rect x={110} y={172} width={3} height={22} fill={p.roof} />
      <Rect x={46} y={164} width={80} height={22} fill={brand} />
      <Rect x={52} y={172} width={46} height={5} fill="#FFFFFF" />
      {[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => <Rect key={`${r}${c}`} x={40 + c * 24} y={208 + r * 18} width={16} height={10} fill={p.glass} />))}
      <Rect x={78} y={256} width={16} height={16} fill={p.roof} />
      {s.regions.map((_, i) => (
        <G key={i}><Rect x={36 + i * 12} y={276} width={1.5} height={14} fill={p.roof} /><Path d={`M37.5 ${276} L${45} ${279} L37.5 ${282} Z`} fill={i === 0 ? brand : p.glass} /></G>
      ))}

      {/* research lab: dome, gains a second wing as technology improves */}
      {avgTech >= 4 && <Rect x={300} y={222} width={40} height={50} fill={p.wall2} />}
      <Circle cx={270} cy={206} r={26} fill={p.wall2} />
      <Path d="M270 180 V168" stroke={p.roof} strokeWidth={2} />
      <Circle cx={270} cy={166} r={3} fill={brand} />
      <Rect x={218} y={204} width={104} height={68} fill={p.wall} />
      <Rect x={218} y={204} width={104} height={5} fill={p.roof} />
      <Rect x={226} y={218} width={88} height={12} fill={p.glass} />
      <Rect x={226} y={238} width={88} height={12} fill={p.glass} />
      <Rect x={262} y={256} width={16} height={16} fill={p.roof} />
      {p.solar && <Rect x={302} y={214} width={34} height={6} fill={p.solar} />}

      {/* factory: sawtooth roof, wider with every upgrade */}
      <Rect x={fx + 4} y={366} width={fw} height={74} fill={p.shadow} />
      <Rect x={fx} y={360} width={fw} height={76} fill={p.wall} />
      {Array.from({ length: teeth }, (_, i) => {
        const tw = fw / teeth;
        const x = fx + i * tw;
        return <Path key={i} d={`M${x} 360 L${x} 342 L${x + tw} 360 Z`} fill={p.roof} />;
      })}
      {Array.from({ length: teeth }, (_, i) => {
        const tw = fw / teeth;
        return <Rect key={`g${i}`} x={fx + i * tw + 2} y={346} width={2.5} height={13} fill={p.glass} />;
      })}
      <Rect x={fx + fw - 22} y={318} width={12} height={42} fill={p.roof} />
      <Circle cx={fx + fw - 14} cy={312} r={6} fill={p.smoke} opacity={0.9} />
      <Circle cx={fx + fw - 6} cy={302} r={8} fill={p.smoke} opacity={0.7} />
      <Rect x={fx + 14} y={404} width={34} height={32} fill={p.roof} />
      <Path d={`M${fx + 14} 412 H${fx + 48} M${fx + 14} 420 H${fx + 48} M${fx + 14} 428 H${fx + 48}`} stroke={p.wall2} strokeWidth={1.5} />
      <Rect x={fx + 60} y={376} width={fw - 80} height={12} fill={p.glass} />
      {p.solar && <Rect x={fx + 8} y={364} width={fw - 40} height={5} fill={p.solar} />}
      {/* finished cars waiting outside */}
      {Array.from({ length: parked }, (_, i) => (
        <Rect key={`c${i}`} x={fx + 6 + i * 18} y={448} width={13} height={7} rx={2.5} fill={i % 3 === 0 ? brand : i % 3 === 1 ? p.glass : p.wall2} />
      ))}

      {/* company HQ: a tower that grows a floor with every 12 prestige */}
      <Rect x={256} y={towerTop + 6} width={66} height={432 - towerTop} fill={p.shadow} />
      <Rect x={252} y={towerTop} width={66} height={432 - towerTop} fill={p.wall} />
      {Array.from({ length: floors }, (_, i) => (
        <Rect key={i} x={258} y={towerTop + 6 + i * 12} width={54} height={6} fill={p.glass} />
      ))}
      <Rect x={240} y={420} width={90} height={18} fill={p.wall2} />
      <Rect x={274} y={424} width={22} height={14} fill={p.roof} />
      <Rect x={284} y={towerTop - 18} width={1.5} height={18} fill={p.roof} />
      <Path d={`M285.5 ${towerTop - 18} L298 ${towerTop - 14} L285.5 ${towerTop - 10} Z`} fill={brand} />

      {/* trees */}
      {[[160, 196], [196, 230], [160, 262], [12, 300], [348, 290], [228, 452], [196, 446], [348, 448], [10, 180], [350, 178]].map(([x, y]) => (
        <Tree key={`${x}-${y}`} x={x} y={y} r={7} p={p} />
      ))}
    </Svg>
  );
}

/** Cars lapping the circuit: your brand colour leads a small pack. */
function TrackCars({ scale, brand }: { scale: number; brand: string }) {
  const [u, setU] = useState(0);
  useEffect(() => {
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      setU((x) => x + (now - last) / 9000);
      last = now;
    }, 60);
    return () => clearInterval(id);
  }, []);
  const cars = [
    { off: 0, color: brand, size: 9 },
    { off: -0.035, color: '#F2F3F5', size: 7 },
    { off: -0.07, color: '#4FA3DB', size: 7 },
    { off: -0.42, color: '#F5C400', size: 7 },
  ];
  return (
    <>
      {cars.map((c, i) => {
        const pt = trackPoint(u + c.off);
        return (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: pt.x * scale - c.size / 2, top: pt.y * scale - c.size / 2, width: c.size, height: c.size, borderRadius: c.size / 2, backgroundColor: c.color, borderWidth: 1.5, borderColor: '#0B0C0F' }} />
        );
      })}
    </>
  );
}

export default function CampusScreen({ go }: { go: (t: Tab) => void }) {
  const { game: s } = useActiveGame();
  const t = theme();
  const [w, setW] = useState(0);
  const scale = w / VW;
  const h = VH * scale;
  const [pressed, setPressed] = useState<Tab | null>(null);

  return (
    <Screen>
      <View>
        <Text style={font.title}>{s.company.name} campus</Text>
        <Text style={font.small}>Tap a building to go inside. The campus grows as your company does.</Text>
      </View>

      <View
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        style={{ width: '100%', height: h || 420, borderRadius: Math.min(t.radius, 16), overflow: 'hidden', borderWidth: Math.max(1, t.cardBorderWidth), borderColor: t.cardBorder, backgroundColor: PALETTES[t.id].ground }}
      >
        {w > 0 && (
          <>
            <Scene s={s} era={t.id} />
            <TrackCars scale={scale} brand={s.company.color} />
            {BUILDINGS.map((b) => (
              <Pressable
                key={`hit-${b.tab}`}
                accessibilityRole="button"
                accessibilityLabel={`Go to ${b.name}`}
                onPress={() => go(b.tab)}
                onPressIn={() => setPressed(b.tab)}
                onPressOut={() => setPressed(null)}
                style={{
                  position: 'absolute', left: b.hit.x * scale, top: b.hit.y * scale, width: b.hit.w * scale, height: b.hit.h * scale,
                  borderRadius: 10, backgroundColor: pressed === b.tab ? '#FFFFFF33' : 'transparent',
                }}
              />
            ))}
            {BUILDINGS.map((b) => (
              <Pressable
                key={`chip-${b.tab}`}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                onPress={() => go(b.tab)}
                style={({ pressed: p }) => ({
                  position: 'absolute', left: b.chip.x * scale - 62, top: b.chip.y * scale - 18, width: 124,
                  backgroundColor: t.panel, borderRadius: Math.min(t.radius, 10), borderWidth: Math.max(1, t.cardBorderWidth), borderColor: t.cardBorder,
                  paddingVertical: 4, paddingHorizontal: 7, alignItems: 'center', opacity: p ? 0.8 : 0.96,
                  shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3,
                })}
              >
                <Text style={{ fontFamily: 'display', fontSize: 13, lineHeight: 16 }} numberOfLines={1}>{b.name}</Text>
                <Text style={{ fontSize: 10.5, fontWeight: '600', color: t.dim }} numberOfLines={1}>{statusFor(s, b.tab, true)}</Text>
              </Pressable>
            ))}
          </>
        )}
      </View>

      <Section title="Buildings">
        {BUILDINGS.map((b) => (
          <Pressable key={b.tab} accessibilityRole="button" onPress={() => go(b.tab)} style={({ pressed: p }) => ({ opacity: p ? 0.8 : 1 })}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: t.radius <= 4 ? 0 : 10, backgroundColor: t.panel2, alignItems: 'center', justifyContent: 'center' }}>
                <TabIcon tab={b.tab} color={t.text} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: 'display', fontSize: 16 }}>{b.name}</Text>
                <Text style={{ fontSize: 13, color: t.dim }}>{b.desc}</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.blue, marginTop: 2 }}>{statusFor(s, b.tab)}</Text>
              </View>
              <Text style={{ fontSize: 20, color: t.faint }}>›</Text>
            </Card>
          </Pressable>
        ))}
        <Text style={font.small}>{FACTORIES[s.factoryLevel].name} · {floorsText(s)}</Text>
      </Section>
    </Screen>
  );
}

function floorsText(s: GameState) {
  const floors = Math.max(3, Math.min(9, 3 + Math.floor(s.prestige / 12)));
  return floors >= 9 ? 'HQ tower at full height' : `HQ tower: ${floors} floors, next floor at ${(floors - 2) * 12} prestige`;
}
