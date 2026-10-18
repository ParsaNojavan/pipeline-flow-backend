import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    ParseUUIDPipe,
    Patch,
    Post,
    Query,
    UseGuards,
} from '@nestjs/common';
import { DevicesService } from './devices.service';
import { CreateDeviceDto } from './dto/create-device.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Role } from '@prisma/client';
import { UpdateDeviceDto } from './dto/update-device.dto';
import { AssignDeviceDto } from './dto/assign-device.dto';
import { QueryDeviceDto } from './dto/query-device.dto';

@Controller('devices')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DevicesController {
    constructor(private readonly devicesService: DevicesService) { }

    @Post()
    @Roles(Role.SUPER)
    @HttpCode(HttpStatus.CREATED)
    create(@Body() createDeviceDto: CreateDeviceDto) {
        return this.devicesService.create(createDeviceDto);
    }

    @Patch(':id')
    @Roles(Role.SUPER)
    update(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() updateDeviceDto: UpdateDeviceDto,
    ) {
        return this.devicesService.update(id, updateDeviceDto);
    }

    @Patch(':id/assign')
    @Roles(Role.SUPER)
    assignOwner(
        @Param('id', ParseUUIDPipe) id: string,
        @Body() assignDeviceDto: AssignDeviceDto,
    ) {
        return this.devicesService.assignOwner(id, assignDeviceDto.userId);
    }

    @Delete(':id/owner')
    @Roles(Role.SUPER)
    @HttpCode(HttpStatus.OK)
    unassignOwner(@Param('id', ParseUUIDPipe) id: string) {
        return this.devicesService.unassignOwner(id);
    }

    @Get()
    @Roles(Role.SUPER)
    findAll(@Query() query: QueryDeviceDto) {
        return this.devicesService.findAll(query);
    }

    @Get('me')
    @Roles(Role.ADMIN)
    getMyDevice(@CurrentUser() user) {
        return this.devicesService.getMyDevice(user.sub);
    }


    @Get(':id')
    @Roles(Role.SUPER, Role.ADMIN)
    findOne(
        @Param('id', ParseUUIDPipe) id: string,
        @CurrentUser() user,
    ) {
        return this.devicesService.findOne(id, user);
    }
}
