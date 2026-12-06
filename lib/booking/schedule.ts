export type ScheduledTime = {
  doctorId: string;
  time: string;
  durationMinutes: number;
};

export function timeToMinutes(value: string): number {
  const labelMatch = value.match(/^(\d{1,2}):(\d{2}) (AM|PM)$/i);

  if (labelMatch) {
    const hour = Number(labelMatch[1]);
    const minute = Number(labelMatch[2]);

    if (hour < 1 || hour > 12 || minute > 59) return -1;

    return (
      ((hour % 12) + (labelMatch[3].toUpperCase() === "PM" ? 12 : 0)) *
        60 +
      minute
    );
  }

  const timeMatch = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);

  if (!timeMatch) return -1;

  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (hour > 23 || minute > 59) return -1;

  return hour * 60 + minute;
}

export function toTimeLabel(value: string): string {
  const totalMinutes = timeToMinutes(value);

  if (totalMinutes < 0) return value;

  const hour24 = Math.floor(totalMinutes / 60);
  const minute = totalMinutes % 60;
  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;

  return `${hour12}:${String(minute).padStart(2, "0")} ${meridiem}`;
}

export function hasScheduleConflict(
  doctorId: string,
  time: string,
  durationMinutes: number,
  otherAppointments: readonly ScheduledTime[],
): boolean {
  const start = timeToMinutes(time);

  if (!doctorId || start < 0 || durationMinutes <= 0) return false;

  const end = start + durationMinutes;

  return otherAppointments.some((appointment) => {
    if (
      appointment.doctorId !== doctorId ||
      appointment.durationMinutes <= 0
    ) {
      return false;
    }

    const otherStart = timeToMinutes(appointment.time);

    return (
      otherStart >= 0 &&
      start < otherStart + appointment.durationMinutes &&
      otherStart < end
    );
  });
}
