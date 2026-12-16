import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import * as mqtt from 'mqtt';
import { PrismaService } from '../prisma/prisma.service';
import { WebsocketGateway } from 'src/websocket/websocket.gateway';
import { ValveState, CommandStatus } from '@prisma/client';

@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
    private client!: mqtt.MqttClient;
    private readonly logger = new Logger(MqttService.name);

    private readonly lastSeenMap = new Map<string, number>();
    private offlineCheckerInterval?: NodeJS.Timeout;

    private readonly offlineTimeoutMs = Number(process.env.DEVICE_OFFLINE_TIMEOUT_MS) || 60_000;
    private readonly checkIntervalMs = Number(process.env.DEVICE_OFFLINE_CHECK_MS) || 15_000;

    constructor(
        private readonly prisma: PrismaService,
        private readonly eventsGateway: WebsocketGateway,
    ) { }

    onModuleInit() {
        this.connectBroker();
        this.startOfflineMonitor();
    }

    onModuleDestroy() {
        if (this.offlineCheckerInterval) {
            clearInterval(this.offlineCheckerInterval);
        }
        if (this.client) {
            this.client.end();
        }
    }

    private connectBroker() {
        const brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
        this.client = mqtt.connect(brokerUrl, {
            clientId: process.env.MQTT_CLIENT_ID || `backend_${Math.random().toString(16).slice(2, 8)}`,
            username: process.env.MQTT_User || "",
            password: process.env.MQTT_PASSWORD || "",
            clean: true,
            reconnectPeriod: 5000,
        });

        this.client.on('connect', () => {
            this.logger.log('Connected successfully to MQTT Broker');
            this.client.subscribe(['devices/+/telemetry', 'devices/+/status', 'devices/+/ack'], (err) => {
                if (err) this.logger.error('Failed to subscribe to MQTT topics', err);
                else this.logger.log('Subscribed to device topics: telemetry, status, ack');
            });
        });

        this.client.on('error', (err) => {
            this.logger.error(`MQTT Error: ${err.message}`);
        });

        this.client.on('message', (topic, payload) => {
            this.handleIncomingMessage(topic, payload.toString());
        });
    }

    private markDeviceSeen(deviceId: string) {
        this.lastSeenMap.set(deviceId, Date.now());
    }

    private startOfflineMonitor() {
        this.offlineCheckerInterval = setInterval(async () => {
            try {
                const now = Date.now();
                const thresholdDate = new Date(now - this.offlineTimeoutMs);

                const staleDevices = await this.prisma.device.findMany({
                    where: {
                        isOnline: true,
                        updatedAt: { lt: thresholdDate },
                    },
                    select: { id: true, macAddress: true, updatedAt: true },
                });

                for (const dev of staleDevices) {
                    const lastSeen = this.lastSeenMap.get(dev.id) ?? dev.updatedAt.getTime();
                    if (now - lastSeen >= this.offlineTimeoutMs) {
                        this.lastSeenMap.delete(dev.id);
                        await this.setDeviceOffline(dev.id, 'timeout');
                    }
                }
            } catch (err: any) {
                this.logger.error(`Error in offline monitor: ${err.message}`);
            }
        }, this.checkIntervalMs);
    }

    private async setDeviceOffline(deviceId: string, reason: 'mqtt_status' | 'timeout') {
        await this.prisma.device.update({
            where: { id: deviceId },
            data: { isOnline: false },
        });

        this.eventsGateway.sendDeviceStatusUpdate(deviceId, false);
        this.logger.warn(`Device ${deviceId} marked OFFLINE (${reason})`);
    }

    private async handleIncomingMessage(topic: string, message: string) {
        try {
            const parts = topic.split('/');
            const macAddress = parts[1]?.toUpperCase();
            const action = parts[2];

            if (!macAddress) return;

            const device = await this.prisma.device.findUnique({
                where: { macAddress },
            });

            if (!device) {
                this.logger.warn(`Received message from unregistered MAC: ${macAddress}`);
                return;
            }

            let data: any;
            try {
                data = JSON.parse(message);
            } catch {

                if (action === 'status') {
                    const normalized = message.trim().toLowerCase();
                    data = { online: normalized === 'online' || normalized === 'true' || normalized === '1' };
                } else {
                    throw new Error('Invalid JSON payload');
                }
            }

            if (action === 'telemetry') {
                this.markDeviceSeen(device.id);
                await this.processTelemetry(device.id, data);
            } else if (action === 'status') {
                await this.processStatus(device.id, data);
            } else if (action === 'ack') {
                this.markDeviceSeen(device.id);
                await this.processAck(device.id, data);
            }
        } catch (error: any) {
            this.logger.error(`Error processing MQTT topic ${topic}: ${error.message}`);
        }
    }

    private async processAck(
        deviceId: string,
        data: { commandId?: string; status?: string; valveState?: ValveState }
    ) {
        this.logger.log(`Processing ACK for device ${deviceId}: ${JSON.stringify(data)}`);

        if (!data.commandId) {
            this.logger.warn(`ACK received without commandId for device ${deviceId}`);
            return;
        }

        const targetStatus: CommandStatus =
            data.status === 'FAILED' ? CommandStatus.FAILED : CommandStatus.ACKNOWLEDGED;

        try {
            await this.prisma.$transaction([
                this.prisma.commandLog.update({
                    where: { id: data.commandId },
                    data: {
                        commandStatus: targetStatus,
                        acknowledgeAt: new Date(),
                    },
                }),
                this.prisma.device.update({
                    where: { id: deviceId },
                    data: {
                        isOnline: true,
                        ...(data.valveState && { currentValveState: data.valveState }),
                    },
                }),
            ]);

            this.eventsGateway.sendTelemetryToDeviceRoom(deviceId, {
                event: 'command_ack',
                commandId: data.commandId,
                status: targetStatus,
                valveState: data.valveState,
            });
            this.eventsGateway.sendDeviceStatusUpdate(deviceId, true);

            this.logger.log(`Command ${data.commandId} updated to ${targetStatus}`);
        } catch (err: any) {
            this.logger.error(`Failed to update command ${data.commandId} ACK in database: ${err.message}`);
        }
    }

    private async processTelemetry(deviceId: string, data: { flowRate: number; signalStrength?: number; valveState?: ValveState }) {
        this.eventsGateway.sendTelemetryToDeviceRoom(deviceId, {
            ...data,
            timestamp: new Date(),
        });

        await Promise.all([
            this.prisma.telemetryLog.create({
                data: {
                    deviceId,
                    flowRate: data.flowRate,
                    signalStrength: data.signalStrength ?? 0,
                    dateTime: new Date(),
                },
            }),
            this.prisma.device.update({
                where: { id: deviceId },
                data: {
                    isOnline: true,
                    ...(data.valveState && { currentValveState: data.valveState }),
                },
            }),
        ]);

        this.eventsGateway.sendDeviceStatusUpdate(deviceId, true);
    }

    private async processStatus(deviceId: string, data: { online: boolean }) {
        const isOnline = Boolean(data.online);

        if (isOnline) {
            this.markDeviceSeen(deviceId);
        } else {
            this.lastSeenMap.delete(deviceId);
        }

        await this.prisma.device.update({
            where: { id: deviceId },
            data: { isOnline },
        });

        this.eventsGateway.sendDeviceStatusUpdate(deviceId, isOnline);
    }

    publishCommand(macAddress: string, command: object) {
        const topic = `devices/${macAddress.toUpperCase()}/command`;
        this.client.publish(topic, JSON.stringify(command), { qos: 1 });
        this.logger.log(`Published command to ${topic}`);
    }
}
