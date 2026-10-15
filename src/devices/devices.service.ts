import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeviceDto } from './dto/create-device.dto';

@Injectable()
export class DevicesService {
    constructor(private readonly prisma: PrismaService) { }

    private normalizeMac(mac: string): string {
        return mac.trim().toUpperCase();
    }

    async create(createDeviceDto: CreateDeviceDto) {
        const normalizedMac = this.normalizeMac(createDeviceDto.macAddress);

        const existingDevice = await this.prisma.device.findUnique({
            where: { macAddress: normalizedMac },
        });
        if (existingDevice) {
            throw new ConflictException(`Device with MAC ${normalizedMac} already exists`);
        }

        if (createDeviceDto.ownerId) {
            await this.validateAvailableOwner(createDeviceDto.ownerId);
        }

        return this.prisma.device.create({
            data: {
                ...createDeviceDto,
                macAddress: normalizedMac,
            },
            include: {
                owner: {
                    select: {
                        id: true,
                        fullName: true,
                        email: true,
                    },
                },
            },
        });
    }

    private async validateAvailableOwner(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            include: { device: true },
        });

        if (!user) {
            throw new NotFoundException(`User with ID ${userId} not found`);
        }

        if (!user.isActive) {
            throw new BadRequestException(`Cannot assign device to an inactive user`);
        }

        if (user.device) {
            throw new ConflictException(
                `User ${user.fullName} (${userId}) already owns device ${user.device.name} (MAC: ${user.device.macAddress})`,
            );
        }
    }

}
