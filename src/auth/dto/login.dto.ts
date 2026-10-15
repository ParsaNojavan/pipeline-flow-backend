import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @IsEmail({}, { message: 'Email is not valid' })
  @IsNotEmpty({ message: 'Email is reqired' })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Password is valid' })
  @MinLength(6, { message: 'Password must be at least 6 characters long' })
  password: string;
}
