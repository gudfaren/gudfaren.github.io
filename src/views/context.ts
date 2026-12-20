import type { Model, State } from '../types';
import type { SyncStatus } from '../sync';

export interface ViewContext {
  s: State;
  M: Model;
  /** Melding etter CSV-import */
  csvMsg: string;
  /** Melding etter sikkerhetskopi/gjenoppretting */
  dataMsg: string;
  sync: SyncStatus;
}

export type View = (ctx: ViewContext) => string;
