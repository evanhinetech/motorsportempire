// Campus colours for each era, shared by the map and the walkable world.
import type { EraId } from '../ui/theme';

export interface Pal { ground: string; grass: string; road: string; line: string; asphalt: string; wall: string; wall2: string; roof: string; glass: string; tree: string; trunk: string; shadow: string; smoke: string; solar?: string }

export const PALETTES: Record<EraId, Pal> = {
  garage: { ground: '#CDBE8C', grass: '#B9AA73', road: '#9A8768', line: '#E9D9B8', asphalt: '#5B4A3A', wall: '#EAD9B6', wall2: '#D9C49A', roof: '#8C4A2A', glass: '#6B8CA3', tree: '#7C8A3E', trunk: '#6B3A1E', shadow: '#00000022', smoke: '#E9E0CC' },
  turbo: { ground: '#93C26E', grass: '#7FB15B', road: '#5E6470', line: '#FFFFFF', asphalt: '#3B404A', wall: '#FFFFFF', wall2: '#E6EAF0', roof: '#14234B', glass: '#4FA3DB', tree: '#3E8A3E', trunk: '#5A3A22', shadow: '#00000026', smoke: '#E6EAF0' },
  millennium: { ground: '#A3CF80', grass: '#8EC06A', road: '#6F7A88', line: '#F3F5F8', asphalt: '#3E4652', wall: '#DCE2EA', wall2: '#C3CBD6', roof: '#5C6B80', glass: '#5FD2FF', tree: '#3F8F4A', trunk: '#5A3A22', shadow: '#00000026', smoke: '#EEF1F5' },
  electric: { ground: '#D3E5BB', grass: '#C2DBA3', road: '#BDC1B8', line: '#FFFFFF', asphalt: '#2F343C', wall: '#FFFFFF', wall2: '#ECECE7', roof: '#0E1116', glass: '#8E9AAF', tree: '#5E9A55', trunk: '#5A4632', shadow: '#0000001F', smoke: '#FFFFFF', solar: '#24324A' },
};
