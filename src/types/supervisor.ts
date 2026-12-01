import type { DockEdge } from './pet';

export type QuoteCategory = 'guzhenren' | 'claude' | 'custom';
export type QuoteBadgeCategory = QuoteCategory | 'agy-warn' | 'agy-critical';

export type AlarmStyle = 'claude-ban' | 'no-overtime' | 'random';
export type AlarmModalMode = 'claude-ban' | 'no-overtime' | 'quota-exhausted';

export type CardTemplateId = 'ban-notice' | 'exemption-medal' | 'escape-pass' | 'quota-leave';

export type PanelTab = 'workshop' | 'settings' | 'radar';
export type CapsuleDisplayMode = 'both' | 'agy' | 'offwork';
export type AgyConnectionState = 'connected' | 'offline' | 'error';
export type AgyHealthLevel = 'offline' | 'healthy' | 'warning' | 'critical';

export interface AgyModelItem {
  label: string;
  modelId: string;
  poolKey: string;
  poolName: string;
  remainingFraction: number;
  remainingPercent: number;
  resetTimeIso: string | null;
}

export interface AgyPoolQuota {
  key: string;
  name: string;
  color: string;
  remainingPercent: number;
  resetTimeIso: string | null;
  modelLabels: string[];
  disabled?: boolean;
}

export interface AgyUsageSnapshot {
  status: AgyConnectionState;
  statusMessage: string;
  fetchedAt: number;
  planName: string;
  lowestRemainingPercent: number | null;
  primaryPoolKey: string | null;
  primaryPoolName: string | null;
  nextResetIso: string | null;
  pools: AgyPoolQuota[];
  models: AgyModelItem[];
  source?: string;
  diagnostic?: string;
}

export interface QuotaAlertPayload {
  poolName: string;
  remainingPercent: number;
  resetTimeIso: string | null;
}

export interface WorkshopPresetPayload {
  template: CardTemplateId;
  reason?: string;
  nonce?: number;
}

export interface AgyLifecycleState {
  enabled: boolean;
  watcherRunning: boolean;
  watcherPid: number | null;
  startupRegistered: boolean;
  platformSupported: boolean;
}

export interface QuoteItem {
  id: string;
  category: QuoteBadgeCategory;
  text: string;
  author?: string;
}

export interface SupervisorConfig {
  offWorkTime: string;
  alarmEnabled: boolean;
  alarmStyle: AlarmStyle;
  quoteIntervalSec: number;
  enabledQuoteCategories: QuoteCategory[];
  customQuotes: string[];
  escapeStreak: number;
  lastTriggeredDate: string;
  muted: boolean;
  petSize: number;
  capsuleMode: CapsuleDisplayMode;
  agyWarningThreshold: number;
  agyCriticalThreshold: number;
  agyPollIntervalSec: number;
  agyAutoAlertEnabled: boolean;
}

export interface DesktopPetBridge {
  isDesktop: true;
  setIgnoreMouseEvents: (ignore: boolean) => void;
  getWindowPosition: () => Promise<[number, number]>;
  setWindowPosition: (x: number, y: number, persist?: boolean) => void;
  dragStart: () => void;
  dragMove: () => void;
  dragEnd: () => void;
  getDockEdge: () => Promise<DockEdge>;
  dockToEdge: (edge: DockEdge) => void;
  setPetSize: (size: number) => void;
  openPanel: (tab?: PanelTab, preset?: WorkshopPresetPayload | null) => void;
  openGame: () => void;
  openAlarm: (style?: AlarmModalMode, quotaAlert?: QuotaAlertPayload | null) => void;
  minimizeCurrentWindow: () => void;
  toggleMaximizeCurrentWindow: () => Promise<boolean>;
  closeCurrentWindow: () => void;
  copyImageDataUrl: (dataUrl: string) => Promise<boolean>;
  getAgyUsage: () => Promise<AgyUsageSnapshot>;
  refreshAgyUsage: () => Promise<AgyUsageSnapshot>;
  setAgyPollInterval: (seconds: number) => void;
  getAgyLifecycleState: () => Promise<AgyLifecycleState>;
  setAgyLifecycleEnabled: (enabled: boolean) => Promise<AgyLifecycleState>;
  getQuotaAlert: () => Promise<QuotaAlertPayload | null>;
  broadcast: (event: string, payload?: unknown) => void;
  onSync: (callback: (event: string, payload?: unknown) => void) => () => void;
}

declare global {
  interface Window {
    desktopPet?: DesktopPetBridge;
  }
}
