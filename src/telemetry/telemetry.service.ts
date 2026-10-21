// src/telemetry/telemetry.service.ts
import {
    Injectable,
    BadRequestException,
    NotFoundException,
    ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { QueryTelemetryDto } from './dto/query-telemetry.dto';
import { TelemetryRangePreset } from './models/enums/telemetry-range.dto';
import { Role } from '@prisma/client';

@Injectable()
export class TelemetryService {
    constructor(private readonly prisma: PrismaService) { }

    private resolveDateRange(dto: QueryTelemetryDto): {
        from: Date;
        to: Date;
        bucketInterval: string;
    } {
        const now = new Date();

        let from: Date;
        const to = dto.endDate ? new Date(dto.endDate) : now;

        let autoBucketInterval = '1 minute';

        if (dto.preset === TelemetryRangePreset.CUSTOM) {
            if (!dto.startDate) {
                throw new BadRequestException('startDate should exist on custom preset');
            }
            from = new Date(dto.startDate);

            const diffHours = (to.getTime() - from.getTime()) / (1000 * 3600);
            if (diffHours <= 2) autoBucketInterval = '10 seconds';
            else if (diffHours <= 24) autoBucketInterval = '1 minute';
            else if (diffHours <= 168) autoBucketInterval = '15 minutes';
            else autoBucketInterval = '1 hour';
        } else {
            switch (dto.preset) {
                case TelemetryRangePreset.LAST_1H:
                    from = new Date(now.getTime() - 1 * 60 * 60 * 1000);
                    autoBucketInterval = '10 seconds';
                    break;

                case TelemetryRangePreset.LAST_6H:
                    from = new Date(now.getTime() - 6 * 60 * 60 * 1000);
                    autoBucketInterval = '30 seconds';
                    break;

                case TelemetryRangePreset.LAST_7D:
                    from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                    autoBucketInterval = '15 minutes';
                    break;

                case TelemetryRangePreset.LAST_30D:
                    from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                    autoBucketInterval = '1 hour';
                    break;

                case TelemetryRangePreset.LAST_24H:
                default:
                    from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
                    autoBucketInterval = '2 minutes';
                    break;
            }
        }

        if (from >= to) {
            throw new BadRequestException('startDate should be earlier than finishDate');
        }

        const bucketInterval = dto.bucketInterval ?? autoBucketInterval;

        return { from, to, bucketInterval };
    }

    async getDeviceTelemetry(deviceId: string, dto: QueryTelemetryDto, user: any) {
        const device = await this.prisma.device.findUnique({
            where: { id: deviceId },
            select: { id: true, ownerId: true, macAddress: true },
        });

        if (!device) throw new NotFoundException('Device not found');

        if (user.role !== Role.SUPER && device.ownerId !== user.id) {
            throw new ForbiddenException('You do not have access to this device');
        }

        const { from, to, bucketInterval } = this.resolveDateRange(dto);

        try {
            const aggregatedData = await this.prisma.$queryRawUnsafe<
                Array<{
                    bucket: Date;
                    avgFlowRate: number;
                    maxFlowRate: number;
                    minFlowRate: number;
                    avgSignalStrength: number;
                }>
            >(
                `
        SELECT 
            time_bucket($1::interval, "date_time") AS bucket,
            ROUND(AVG("flow_rate")::numeric, 2) AS "avgFlowRate",
            MAX("flow_rate") AS "maxFlowRate",
            MIN("flow_rate") AS "minFlowRate",
            ROUND(AVG("signal_strength")::numeric, 1) AS "avgSignalStrength"
        FROM "telemetry_logs"
        WHERE "device_id" = $2::uuid
          AND "date_time" >= $3::timestamp
          AND "date_time" <= $4::timestamp
        GROUP BY bucket
        ORDER BY bucket ASC;
        `,
                bucketInterval,
                deviceId,
                from,
                to,
            );

            return {
                deviceId: device.id,
                macAddress: device.macAddress,
                preset: dto.preset,
                from,
                to,
                bucketInterval,
                count: aggregatedData.length,
                data: aggregatedData,
            };
        } catch (error) {

            const rawLogs = await this.prisma.telemetryLog.findMany({
                where: {
                    deviceId,
                    dateTime: { gte: from, lte: to },
                },
                orderBy: { dateTime: 'asc' },
                take: dto.maxPoints ?? 300,
            });

            return {
                deviceId: device.id,
                macAddress: device.macAddress,
                preset: dto.preset,
                from,
                to,
                bucketInterval,
                count: rawLogs.length,
                data: rawLogs.map((log) => ({
                    bucket: log.dateTime,
                    avgFlowRate: log.flowRate,
                    avgSignalStrength: log.signalStrength,
                })),
            };
        }
    }
}
