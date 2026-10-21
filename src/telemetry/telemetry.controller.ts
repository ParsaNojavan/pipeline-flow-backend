// src/telemetry/telemetry.controller.ts
import { Controller, Get, Param, Query, UseGuards, ParseUUIDPipe } from '@nestjs/common';
import { TelemetryService } from './telemetry.service';
import { QueryTelemetryDto } from './dto/query-telemetry.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role } from '@prisma/client';

@Controller('telemetry')
@UseGuards(JwtAuthGuard)
export class TelemetryController {
    constructor(private readonly telemetryService: TelemetryService) { }

    @Get(':deviceId')
    async getTelemetry(
        @Param('deviceId', ParseUUIDPipe) deviceId: string,
        @Query() query: QueryTelemetryDto,
        @CurrentUser() user,
    ) {
        return this.telemetryService.getDeviceTelemetry(deviceId, query, user);
    }

    @Get(':deviceId/latest')
    async getLatest(
        @Param('deviceId', ParseUUIDPipe) deviceId: string,
        @CurrentUser() user: any,
    ) {
        return this.telemetryService.getLatestTelemetry(deviceId, user);
    }

    @Get(':deviceId/summary')
    async getSummary(
        @Param('deviceId', ParseUUIDPipe) deviceId: string,
        @Query() dto: QueryTelemetryDto,
        @CurrentUser() user: any,
    ) {
        return this.telemetryService.getTelemetrySummary(deviceId, dto, user);
    }
}
