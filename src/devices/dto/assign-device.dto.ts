import { IsNotEmpty, IsUUID } from 'class-validator';

export class AssignDeviceDto {
  @IsUUID('4')
  @IsNotEmpty()
  userId: string;
}
