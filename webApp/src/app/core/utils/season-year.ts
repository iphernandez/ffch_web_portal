import { SeasonConfig } from '../models/season-config.model';
import { WeeklyRecord } from '../models/weekly-record.model';

export function recordSeasonYear(record: WeeklyRecord): number {
  return record.seasonYear ?? Number(record.fecha.slice(0, 4));
}

export function seasonYearForDate(fecha: string, config: SeasonConfig): number {
  const dateYear = Number(fecha.slice(0, 4));
  if (config.activeYearStartedAt && config.activeYear && config.activeYear > dateYear && fecha >= config.activeYearStartedAt) {
    return config.activeYear;
  }
  return dateYear;
}
