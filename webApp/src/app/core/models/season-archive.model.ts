import { Player } from './player.model';
import { SeasonConfig } from './season-config.model';
import { WeeklyRecord } from './weekly-record.model';
import { PlayerScoreSummary } from '../services/scoring.service';

export interface SeasonArchivePlayer {
  player: Player;
  summary: PlayerScoreSummary;
  rating: number;
  weeklyRecords: WeeklyRecord[];
}

export interface SeasonArchive {
  year: number;
  closedAt: string;
  seasonConfig: SeasonConfig;
  players: SeasonArchivePlayer[];
}
