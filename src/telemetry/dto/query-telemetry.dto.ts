
import { IsOptional, IsEnum, IsDateString, IsInt, Min, Max, IsString } from 'class-validator';
import { Type } from 'class-transformer';
import { TelemetryRangePreset } from '../models/enums/telemetry-range.dto';
import { BucketInterval } from '../models/enums/bucket-interval.enum';

export class QueryTelemetryDto {
    @IsOptional()
    @IsEnum(TelemetryRangePreset)
    preset?: TelemetryRangePreset = TelemetryRangePreset.LAST_24H;

    @IsOptional()
    @IsDateString()
    startDate?: string;

    @IsOptional()
    @IsDateString()
    endDate?: string;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(10)
    @Max(1000)
    maxPoints?: number = 100;


    @IsOptional()
    @IsEnum(BucketInterval, {
        message: 'bucketInterval must be one of valid intervals like "10 seconds", "1 minute", "5 minutes", "1 hour", etc.',
    })
    bucketInterval?: BucketInterval;
}
