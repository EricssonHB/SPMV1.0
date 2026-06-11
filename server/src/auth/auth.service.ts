import { Injectable } from '@nestjs/common';

type ApiResponse<T> = {
  code: number;
  message: string;
  data: T;
};

type LoginPayload = {
  id: number;
  userName: string;
  nickName: string;
  roles: string[];
  avatar: string;
  accessToken: string;
  refreshToken: string;
};

@Injectable()
export class AuthService {
  login(body: Record<string, unknown>): ApiResponse<LoginPayload> {
    const userName = typeof body.userName === 'string' && body.userName.trim().length > 0
      ? body.userName.trim()
      : 'super';

    return this.ok({
      id: 1,
      userName,
      nickName: userName === 'super' ? '系统管理员' : '安全负责人',
      roles: [userName === 'super' ? 'super' : 'safety_manager'],
      avatar: '',
      accessToken: `dev-access-token-${Date.now()}`,
      refreshToken: `dev-refresh-token-${Date.now()}`,
    });
  }

  updateToken(): ApiResponse<{ accessToken: string; refreshToken: string }> {
    return this.ok({
      accessToken: `dev-access-token-${Date.now()}`,
      refreshToken: `dev-refresh-token-${Date.now()}`,
    });
  }

  private ok<T>(data: T): ApiResponse<T> {
    return {
      code: 200,
      message: 'success',
      data,
    };
  }
}
