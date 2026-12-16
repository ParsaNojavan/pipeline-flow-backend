import { Module } from '@nestjs/common';
import { MessageService } from './message.service';
import { HttpModule } from '@nestjs/axios';

@Module({
  imports: [
    HttpModule.register({
      baseURL: process.env.SMS_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    })
  ],
  providers: [MessageService],
  exports: [MessageService]
})
export class MessageModule { }
