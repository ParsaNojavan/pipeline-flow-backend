import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeviceDto } from './dto/create-device.dto';
import { UpdateDeviceDto } from './dto/update-device.dto';
import { CommandType, Prisma, Role, ValveState } from '@prisma/client';
import { QueryDeviceDto } from './dto/query-device.dto';
import { JwtPayload } from 'src/auth/interfaces/jwt-payload.interface';
import { MqttService } from 'src/mqtt/mqtt.service';
import { MessageService } from 'src/message/message.service';

@Injectable()
export class DevicesService {
    constructor(private readonly prisma: PrismaService,
        private readonly mqttService: MqttService,
        private readonly messageService: MessageService
    ) { }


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

    async findAll(query: QueryDeviceDto) {
        const { page = 1, limit = 10, search, isOnline, valveState, isAssigned } = query;
        const skip = (page - 1) * limit;

        const where: Prisma.DeviceWhereInput = {};

        if (isAssigned !== undefined) {
            where.owner = isAssigned ? { isNot: null } : { is: null };
        }

        if (search) {
            const trimmedSearch = search.trim();
            where.OR = [
                { name: { contains: trimmedSearch, mode: 'insensitive' } },
                { macAddress: { contains: trimmedSearch.toUpperCase() } },
            ];
        }

        if (isOnline !== undefined) {
            where.isOnline = isOnline;
        }

        if (valveState) {
            where.currentValveState = valveState;
        }

        const [total, items] = await Promise.all([
            this.prisma.device.count({ where }),
            this.prisma.device.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    owner: {
                        select: {
                            id: true,
                            fullName: true,
                            email: true,
                        },
                    },
                },
            }),
        ]);

        const totalPages = Math.ceil(total / limit);

        return {
            data: items,
            meta: {
                total,
                page,
                limit,
                totalPages,
                hasNextPage: page < totalPages,
                hasPrevPage: page > 1,
            },
        };
    }

    async findOne(id: string, currentUser) {
        const device = await this.prisma.device.findUnique({
            where: { id },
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

        if (!device) {
            throw new NotFoundException(`Device with ID ${id} not found`);
        }

        if (currentUser.role === Role.ADMIN && device.ownerId !== currentUser.sub) {
            throw new NotFoundException(`Device with ID ${id} not found`);
        }

        return device;
    }

    async getMyDevice(userId: string) {
        const device = await this.prisma.device.findUnique({
            where: { ownerId: userId },
            include: {
                owner: {
                    select: { id: true, fullName: true, email: true },
                },
            },
        });

        if (!device) {
            throw new NotFoundException('No device is assigned to your account');
        }

        return device;
    }

    async controlValve(deviceId: string, command: ValveState, user: JwtPayload) {
        const device = await this.prisma.device.findUnique({
            where: { id: deviceId },
        });

        const commandMap: Record<ValveState, CommandType> = {
            [ValveState.OPEN]: CommandType.VALVE_OPEN,
            [ValveState.CLOSE]: CommandType.VALVE_CLOSE,
        };

        if (!device) throw new NotFoundException('Device not found');

        if (user.role === Role.ADMIN && device.ownerId !== user.sub) {
            throw new ForbiddenException('Access denied to this device');
        }

        const log = await this.prisma.commandLog.create({
            data: {
                deviceId,
                issuerUserId: user.sub,
                commandType: commandMap[command],
                commandStatus: 'PENDING',
            },
        });

        this.mqttService.publishCommand(device.macAddress, {
            commandId: log.id,
            action: command,
            timestamp: Math.floor(Date.now() / 1000),
        });

        return { message: `Command ${command} dispatched to device`, logId: log.id };
    }

    async sendMessage(id: string, text: string, user: JwtPayload) {
        const device = await this.findOne(id, user);
        if (!device.simPhoneNumber)
            throw new BadRequestException('No sim number for this device')

        return this.messageService.sendMessage(device.simPhoneNumber, text);
    }
}
