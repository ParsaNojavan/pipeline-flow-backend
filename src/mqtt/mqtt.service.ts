import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import * as mqtt from 'mqtt';
import { PrismaService } from '../prisma/prisma.service';
import { WebsocketGateway } from 'src/websocket/websocket.gateway';
import { ValveState, CommandStatus } from '@prisma/client'; // CommandStatus را از پریسمای خود ایمپورت کنید

@Injectable()
export class MqttService implements OnModuleInit, OnModuleDestroy {
    private client!: mqtt.MqttClient;
    private readonly logger = new Logger(MqttService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly eventsGateway: WebsocketGateway,
    ) { }

    onModuleInit() {
        this.connectBroker();
    }

    onModuleDestroy() {
        if (this.client) {
            this.client.end();
        }
    }

    private connectBroker() {
        const brokerUrl = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
        this.client = mqtt.connect(brokerUrl, {
            clientId: process.env.MQTT_CLIENT_ID || `backend_${Math.random().toString(16).slice(2, 8)}`,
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

            const data = JSON.parse(message);

            if (action === 'telemetry') {
                await this.processTelemetry(device.id, data);
            } else if (action === 'status') {
                await this.processStatus(device.id, data);
            } else if (action === 'ack') {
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
    }

    private async processStatus(deviceId: string, data: { online: boolean }) {
        this.eventsGateway.sendDeviceStatusUpdate(deviceId, data.online);

        await this.prisma.device.update({
            where: { id: deviceId },
            data: { isOnline: data.online },
        });
    }

    publishCommand(macAddress: string, command: object) {
        const topic = `devices/${macAddress.toUpperCase()}/command`;
        this.client.publish(topic, JSON.stringify(command), { qos: 1 });
        this.logger.log(`Published command to ${topic}`);
    }
}
