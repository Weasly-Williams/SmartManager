export type ViewMode = 'list' | 'calendar' | 'assistant' | 'account';

export interface RoutineTask {
  id: string;
  title: string;
  date: string;
  completed: boolean;
  createdAt: string;
  rank: number;
  priority?: 'low' | 'medium' | 'high';
  archived?: boolean;
  timeStart: string;
  timeEnd: string;
  reminderOffset?: number;
  notificationId?: string;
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
