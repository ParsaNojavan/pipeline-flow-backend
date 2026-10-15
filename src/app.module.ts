import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { DevicesModule } from './devices/devices.module';

@Module({
  imports: [PrismaModule, UsersModule, AuthModule, DevicesModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
