/**
 * Monitoring awareness. Sentrix only reports status that a monitoring product exposes through an
 * authorized interface (for example a status page or API your school provides). It never tries to
 * detect, evade, disable or hide from monitoring software, and it never claims nobody is watching.
 */
export type MonitoringStatus = "detected" | "not-detected" | "unknown";

export interface MonitoringReport {
  status: MonitoringStatus;
  source: string | null;
  checkedAt: string;
  message: string;
}

export const MONITORING_DISCLAIMER =
  "Monitoring being enabled is different from someone actively viewing your screen. Sentrix cannot know whether a teacher or administrator is watching, and “not detected” never means you are unmonitored.";

export function describeMonitoring(status: MonitoringStatus, source: string | null): string {
  switch (status) {
    case "detected": return `Monitoring status detected${source ? ` (reported by ${source})` : ""}. Assume your activity may be visible.`;
    case "not-detected": return `${source ?? "The configured source"} did not report monitoring. This does not mean your device is unmonitored.`;
    default: return "Unknown. No authorized monitoring status source is configured. School devices are often monitored.";
  }
}
