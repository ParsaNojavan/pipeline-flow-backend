import {
    IsEnum,
    IsNotEmpty,
    IsOptional,
    IsPhoneNumber,
    IsString,
    IsUUID,
    Matches,
} from 'class-validator';
import { ValveState } from '@prisma/client';

export class CreateDeviceDto {
    @IsString()
    @IsNotEmpty()
    @Matches(/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$|^[0-9A-Fa-f]{12}$/, {
        message: 'Invalid MAC address format (e.g. AA:BB:CC:DD:EE:FF or AABBCCDDEEFF)',
    })
    macAddress: string;

    @IsString()
    @IsNotEmpty()
    name: string;

    @IsOptional()
    @IsPhoneNumber('IR', { message: 'SIM card phone number must be a valid Iranian number' })
    simPhoneNumber?: string;

    @IsOptional()
    @IsString()
    firmwareVersion?: string;

    @IsOptional()
    @IsUUID('4')
    ownerId?: string;

    @IsOptional()
    @IsEnum(ValveState)
    currentValveState?: ValveState;
}
