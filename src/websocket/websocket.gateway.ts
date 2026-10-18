import { Logger } from '@nestjs/common';
import { ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  cors: {
    origin: '*'
  }
})
export class WebsocketGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(WebSocketGateway.name);

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('join:device')
  handleJoinDevice(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { deviceId: string },
  ) {
    const room = `device_${data.deviceId}`;
    client.join(room);
    this.logger.log(`Socket ${client.id} joined room ${room}`);
    return { event: 'joined', room };
  }

  @SubscribeMessage('leave:device')
  handleLeaveDevice(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { deviceId: string },
  ) {
    const room = `device_${data.deviceId}`;
    client.leave(room);
    this.logger.log(`Socket ${client.id} left room ${room}`);
    return { event: 'left', room };
  }

  sendTelemetryToDeviceRoom(deviceId: string, data: any) {
    this.server.to(`device_${deviceId}`).emit('telemetry:update', data);
  }

  sendDeviceStatusUpdate(deviceId: string, isOnline: boolean) {
    this.server.to(`device_${deviceId}`).emit('device:status', { deviceId, isOnline });
  }
}
