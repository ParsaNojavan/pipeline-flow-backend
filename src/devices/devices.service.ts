import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';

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

    async update(id: string, updateDeviceDto: UpdateDeviceDto) {
        const device = await this.prisma.device.findUnique({ where: { id } });
        if (!device) {
            throw new NotFoundException(`Device with ID ${id} not found`);
        }

        let normalizedMac: string | undefined;
        if (updateDeviceDto.macAddress) {
            normalizedMac = this.normalizeMac(updateDeviceDto.macAddress);
            if (normalizedMac !== device.macAddress) {
                const macExists = await this.prisma.device.findUnique({
                    where: { macAddress: normalizedMac },
                });
                if (macExists) {
                    throw new ConflictException(`Device with MAC ${normalizedMac} already exists`);
                }
            }
        }

        if (updateDeviceDto.ownerId && updateDeviceDto.ownerId !== device.ownerId) {
            await this.validateAvailableOwner(updateDeviceDto.ownerId);
        }

        return this.prisma.device.update({
            where: { id },
            data: {
                ...updateDeviceDto,
                ...(normalizedMac ? { macAddress: normalizedMac } : {}),
            },
            include: {
                owner: {
                    select: { id: true, fullName: true, email: true },
                },
            },
        });
    }

    async assignOwner(deviceId: string, userId: string) {
        await this.validateAvailableOwner(userId);

        const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
        if (!device) {
            throw new NotFoundException(`Device with ID ${deviceId} not found`);
        }

        return this.prisma.device.update({
            where: { id: deviceId },
            data: { ownerId: userId },
            include: {
                owner: {
                    select: { id: true, fullName: true, email: true },
                },
            },
        });
    }

    async unassignOwner(deviceId: string) {
        const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
        if (!device) {
            throw new NotFoundException(`Device with ID ${deviceId} not found`);
        }

        return this.prisma.device.update({
            where: { id: deviceId },
            data: {
                owner: {
                    disconnect: true,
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
