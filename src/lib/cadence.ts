const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;

function assertDateOnly(value: string): void {
  if (!dateOnlyPattern.test(value)) {
    throw new Error(`Expected YYYY-MM-DD date, received ${value}`);
  }
}

function addDays(dateOnly: string, days: number): string {
  assertDateOnly(dateOnly);
  const [year, month, day] = dateOnly.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function nextSequenceDate({
  currentStep,
  fromDate,
  offsets,
}: {
  currentStep: number;
  fromDate: string;
  offsets: readonly number[];
}): string {
  const nextIndex = currentStep;
  const offset = offsets[nextIndex];

  if (offset === undefined) {
    throw new Error("No next sequence step");
  }

  return addDays(fromDate, offset);
}

export function reviveDate(today: string): string {
  return addDays(today, 45);
}
