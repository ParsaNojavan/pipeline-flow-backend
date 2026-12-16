import { Module } from '@nestjs/common';
import { DevicesService } from './devices.service';
import { DevicesController } from './devices.controller';
import { MqttModule } from 'src/mqtt/mqtt.module';
import { WebsocketModule } from 'src/websocket/websocket.module';
import { MessageService } from 'src/message/message.service';
import { MessageModule } from 'src/message/message.module';

@Module({
  imports: [
    MqttModule,
    WebsocketModule,
    MessageModule
  ],
  providers: [DevicesService],
  controllers: [DevicesController],
  exports: [DevicesService]
})
export class DevicesModule { }
