import type { AppSettings } from '../../application/ports.js';
import type { AuthService } from '../../application/use-cases/auth.service.js';
import type { ReportService } from '../../application/use-cases/report.service.js';
import type { ShiftService } from '../../application/use-cases/shift.service.js';
import type { TimeTrackingService } from '../../application/use-cases/time-tracking.service.js';

export interface Services {
  auth: AuthService;
  shifts: ShiftService;
  time: TimeTrackingService;
  reports: ReportService;
}

export interface RouteDeps {
  services: Services;
  settings: AppSettings;
  authRateLimit: number;
}
