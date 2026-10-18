import { Module } from '@nestjs/common';
import { DevicesService } from './devices.service';
import { DevicesController } from './devices.controller';
import { MqttModule } from 'src/mqtt/mqtt.module';
import { WebsocketModule } from 'src/websocket/websocket.module';

@Module({
  imports: [
    MqttModule,
    WebsocketModule
  ],
  providers: [DevicesService],
  controllers: [DevicesController],
  exports: [DevicesService]
})
export class DevicesModule { }
