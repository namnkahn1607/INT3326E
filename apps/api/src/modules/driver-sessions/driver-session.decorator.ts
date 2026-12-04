import { SetMetadata } from '@nestjs/common';
export const DRIVER_SESSION_EXEMPT = 'driverSessionExempt';
export const DriverSessionExempt = () => SetMetadata(DRIVER_SESSION_EXEMPT, true);
