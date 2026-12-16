import { HttpException, Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class MessageService {
    constructor(private readonly http: HttpService) { }

    async sendMessage(to: string, text: string) {
        try {
            const { data } = await firstValueFrom(
                this.http.post(process.env.SMS_PATH!, {
                    from: process.env.SMS_FROM,
                    to,
                    text,
                }),
            );
            return data;
        } catch (error: any) {
            throw new HttpException(
                error.response?.data || 'error in recieving',
                error.response?.status || 500,
            );
        }
    }
}
