import { Global, Module } from '@nestjs/common';
import { SchemaValidationService } from './schema-validation.service';
import { PolicyGateService } from './policy-gate.service';

@Global()
@Module({
  providers: [SchemaValidationService, PolicyGateService],
  exports: [SchemaValidationService, PolicyGateService],
})
export class GuardrailsModule {}
