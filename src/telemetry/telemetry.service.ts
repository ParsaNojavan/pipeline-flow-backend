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

        if (user.role !== Role.SUPER && device.ownerId !== user.sub) {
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

    async getLatestTelemetry(deviceId: string, user: any) {
        const device = await this.prisma.device.findUnique({
            where: { id: deviceId },
            select: {
                id: true,
                ownerId: true,
                macAddress: true,
                isOnline: true,
                currentValveState: true,
                updatedAt: true,
            },
        });

        if (!device) {
            throw new NotFoundException('Device not found');
        }

        if (user.role !== Role.SUPER && device.ownerId !== user.sub) {
            throw new ForbiddenException('You do not have access to this device');
        }

        const latestLog = await this.prisma.telemetryLog.findFirst({
            where: { deviceId },
            orderBy: { dateTime: 'desc' },
        });

        return {
            deviceId: device.id,
            macAddress: device.macAddress,
            isOnline: device.isOnline,
            currentValveState: device.currentValveState,
            telemetry: latestLog
                ? {
                    flowRate: latestLog.flowRate,
                    signalStrength: latestLog.signalStrength,
                    recordedAt: latestLog.dateTime,
                }
                : null,
        };
    }

    async getTelemetrySummary(deviceId: string, dto: QueryTelemetryDto, user: any) {
        const device = await this.prisma.device.findUnique({
            where: { id: deviceId },
            select: { id: true, ownerId: true, macAddress: true },
        });

        if (!device) {
            throw new NotFoundException('Device not found');
        }

        if (user.role !== Role.SUPER && device.ownerId !== user.sub) {
            throw new ForbiddenException('You do not have access to this device');
        }

        const { from, to } = this.resolveDateRange(dto);

        try {
            const stats = await this.prisma.$queryRawUnsafe<
                Array<{
                    count: number;
                    avgFlow: number;
                    maxFlow: number;
                    minFlow: number;
                    avgSignal: number;
                }>
            >(
                `
                SELECT 
                    COUNT(*)::int AS count,
                    ROUND(AVG("flow_rate")::numeric, 2) AS "avgFlow",
                    MAX("flow_rate") AS "maxFlow",
                    MIN("flow_rate") AS "minFlow",
                    ROUND(AVG("signal_strength")::numeric, 1) AS "avgSignal"
                FROM "telemetry_logs"
                WHERE "device_id" = $1::uuid
                  AND "date_time" >= $2::timestamp
                  AND "date_time" <= $3::timestamp;
                `,
                deviceId,
                from,
                to,
            );

            const row = stats[0] || { count: 0, avgFlow: 0, maxFlow: 0, minFlow: 0, avgSignal: 0 };

            const durationMinutes = (to.getTime() - from.getTime()) / (1000 * 60);
            const totalVolumeLiters = row.count > 0
                ? Number(((row.avgFlow || 0) * (durationMinutes)).toFixed(2))
                : 0;

            return {
                deviceId: device.id,
                preset: dto.preset,
                from,
                to,
                totalPoints: row.count || 0,
                metrics: {
                    avgFlowRate: Number(row.avgFlow) || 0,
                    maxFlowRate: Number(row.maxFlow) || 0,
                    minFlowRate: Number(row.minFlow) || 0,
                    avgSignalStrength: Number(row.avgSignal) || 0,
                    estimatedTotalVolumeLiters: totalVolumeLiters,
                },
            };
        } catch (error) {

            const logs = await this.prisma.telemetryLog.findMany({
                where: {
                    deviceId,
                    dateTime: { gte: from, lte: to },
                },
                select: { flowRate: true, signalStrength: true },
            });

            if (logs.length === 0) {
                return {
                    deviceId: device.id,
                    preset: dto.preset,
                    from,
                    to,
                    totalPoints: 0,
                    metrics: {
                        avgFlowRate: 0,
                        maxFlowRate: 0,
                        minFlowRate: 0,
                        avgSignalStrength: 0,
                        estimatedTotalVolumeLiters: 0,
                    },
                };
            }

            const flows = logs.map((l) => l.flowRate);
            const signals = logs.map((l) => l.signalStrength).filter((s): s is number => s !== null);

            const avgFlow = flows.reduce((a, b) => a + b, 0) / flows.length;
            const avgSignal = signals.length ? signals.reduce((a, b) => a + b, 0) / signals.length : 0;
            const durationMinutes = (to.getTime() - from.getTime()) / (1000 * 60);

            return {
                deviceId: device.id,
                preset: dto.preset,
                from,
                to,
                totalPoints: logs.length,
                metrics: {
                    avgFlowRate: Number(avgFlow.toFixed(2)),
                    maxFlowRate: Math.max(...flows),
                    minFlowRate: Math.min(...flows),
                    avgSignalStrength: Math.round(avgSignal),
                    estimatedTotalVolumeLiters: Number((avgFlow * durationMinutes).toFixed(2)),
                },
            };
        }
    }

}
