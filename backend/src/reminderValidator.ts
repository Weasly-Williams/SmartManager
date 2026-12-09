export function setReminder(reminderOffset: number): boolean {
  return Number.isInteger(reminderOffset) && reminderOffset >= 0 && reminderOffset <= 1440;
}
