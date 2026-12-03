import { SetMetadata } from '@nestjs/common';

export const CUSTOMER_REGISTRATION = 'auth:customer-registration';
// Only the registration handler may accept a verified identity without a role yet.
export const CustomerRegistration = () => SetMetadata(CUSTOMER_REGISTRATION, true);
