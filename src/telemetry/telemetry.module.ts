import { Module } from '@nestjs/common';
import { TelemetryService } from './telemetry.service';
import { TelemetryController } from './telemetry.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  providers: [TelemetryService],
  imports: [PrismaModule],
  controllers: [TelemetryController],
  exports: [TelemetryService],
})
export class TelemetryModule { }
