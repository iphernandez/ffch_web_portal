import { TdpWeights } from './tdp.model';

export interface SeasonConfig {
  id: string;
  activeYear?: number;
  activeYearStartedAt?: string;
  /** Whether PtsTemporadaAnterior is added into the sum feeding Puntos (confirmed: true). */
  ptsTemporadaAnteriorIncludedInSum: boolean;
  weights: TdpWeights;
}
