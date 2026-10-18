import { IsEnum, IsNotEmpty } from 'class-validator';
import { ValveState } from '@prisma/client';

export class ControlValveDto {
  @IsNotEmpty()
  @IsEnum(ValveState, { message: 'Command must be OPEN or CLOSE' })
  command: ValveState;
}
