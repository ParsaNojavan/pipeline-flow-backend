import { IsOptional, IsString } from 'class-validator';

export class ShortMessageDto {

    @IsOptional()
    @IsString()
    to?: string;

    @IsString()
    text: string;

}
