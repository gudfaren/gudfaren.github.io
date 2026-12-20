import type { Model, State } from '../types';
import type { SyncStatus } from '../sync';
import type { NotifyView } from './notify';

export interface ViewContext {
  s: State;
  M: Model;
  /** Melding etter CSV-import */
  csvMsg: string;
  /** Melding etter sikkerhetskopi/gjenoppretting */
  dataMsg: string;
  /** Melding etter bankimport eller AI-kategorisering */
  bankMsg: string;
  /** Om appen kan installeres, og hvordan */
  install: 'prompt' | 'ios' | 'installed' | 'none';
  sync: SyncStatus;
  /** Push-varsler for denne enheten */
  notify: NotifyView;
}

export type View = (ctx: ViewContext) => string;
