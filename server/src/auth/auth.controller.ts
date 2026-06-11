import { Body, Controller, HttpCode, Post } from '@nestjs/common';

import { AuthService } from './auth.service.js';

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  login(@Body() body: Record<string, unknown>) {
    return this.authService.login(body);
  }

  @Post('updateToken')
  @HttpCode(200)
  updateToken() {
    return this.authService.updateToken();
  }
}
