import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { DevicesModule } from './devices/devices.module';
import { MqttModule } from './mqtt/mqtt.module';
import { WebsocketModule } from './websocket/websocket.module';
import { TelemetryModule } from './telemetry/telemetry.module';
import { MessageModule } from './message/message.module';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule, DevicesModule, MqttModule, WebsocketModule, TelemetryModule, MessageModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
