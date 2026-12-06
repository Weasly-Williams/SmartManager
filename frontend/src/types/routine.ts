export type ViewMode = 'list' | 'calendar' | 'assistant';

export interface RoutineTask {
  id: string;
  title: string;
  date: string;
  completed: boolean;
  createdAt: string;
  rank: number;
  timeStart: string;
  timeEnd: string;
}

export interface TimeSlotOption {
  value: string;
  label: string;
  minutes: number;
}

export interface TimelinePeriod {
  id: string;
  label: string;
  startHour: number;
  endHour: number;
}

export interface TimelineBlock {
  task: RoutineTask;
  topMinutes: number;
  durationMinutes: number;
  timeLabel: string;
  laneIndex: number;
  laneCount: number;
}
