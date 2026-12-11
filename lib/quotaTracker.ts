interface DailyUsage {
  date: string;
  used: number;
  limit: number;
}

const usageMap: Record<string, DailyUsage> = {
  goplus: { date: '', used: 0, limit: 30_000 },
  helius: { date: '', used: 0, limit: 33_000 },
};

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getEntry(provider: 'goplus' | 'helius'): DailyUsage {
  const today = todayKey();
  const entry = usageMap[provider];
  if (entry.date !== today) {
    entry.date = today;
    entry.used = 0;
  }
  return entry;
}

export function canConsumeQuota(provider: 'goplus' | 'helius', units: number): boolean {
  const entry = getEntry(provider);
  return entry.used + units <= entry.limit;
}

export function consumeQuota(provider: 'goplus' | 'helius', units: number): void {
  const entry = getEntry(provider);
  entry.used += units;
}

export function getQuotaWarnings(): Array<{
  provider: string;
  used: number;
  limit: number;
  percent: number;
  warning: boolean;
}> {
  return (['goplus', 'helius'] as const).map((provider) => {
    const entry = getEntry(provider);
    const percent = Math.round((entry.used / entry.limit) * 100);
    return {
      provider,
      used: entry.used,
      limit: entry.limit,
      percent,
      warning: percent >= 80,
    };
  });
}
