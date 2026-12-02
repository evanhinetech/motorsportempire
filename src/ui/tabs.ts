export type Tab = 'campus' | 'factory' | 'marketing' | 'lab' | 'track' | 'hq';

export const TABS: { id: Tab; label: string; building: string }[] = [
  { id: 'campus', label: 'Campus', building: 'Campus map' },
  { id: 'factory', label: 'Factory', building: 'Factory' },
  { id: 'marketing', label: 'Marketing', building: 'Marketing division' },
  { id: 'lab', label: 'Lab', building: 'Research lab' },
  { id: 'track', label: 'Track', building: 'Race track' },
  { id: 'hq', label: 'HQ', building: 'Company HQ' },
];
