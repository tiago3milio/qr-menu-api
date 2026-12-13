import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AuthRepository } from './auth.repository.js';
import { ChangePasswordInput, ForgotPasswordInput, InviteUserInput, LoginInput, RegisterUserInput, ResetPasswordInput, UpdateProfileInput, VerifyResetCodeInput } from './auth.schema.js';
import { sendInviteEmail, sendPasswordResetEmail, assertMailConfigured } from '../../lib/mail.js';
import { newResetCode, resetCodeExpiry, resetCodeHash } from '../../lib/reset-code.js';

export class AuthService {
  constructor(private authRepository: AuthRepository) {}

  async register(data: RegisterUserInput) {
    const existingUser = await this.authRepository.findByEmail(data.email);

    if (existingUser) {
      throw new Error('EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    return this.authRepository.createUser({
      name: data.name,
      email: data.email,
      passwordHash,
      role: 'ADMIN',
    });
  }

  async invite(restaurantId: string, data: InviteUserInput) {
    assertMailConfigured();
    const existingUser = await this.authRepository.findByEmail(data.email);

    if (existingUser) {
      throw new Error('EMAIL_ALREADY_EXISTS');
    }

    const passwordHash = await bcrypt.hash(randomBytes(24).toString('base64url'), 10);
    const role = data.role ?? 'ADMIN';
    const user = await this.authRepository.createUser({
      restaurantId,
      name: data.name,
      email: data.email,
      passwordHash,
      role,
    });
    const code = newResetCode();
    await this.authRepository.replaceResetToken(user.id, resetCodeHash(user.id, code), resetCodeExpiry(60 * 24));

    try {
      await sendInviteEmail({
        to: user.email,
        name: user.name,
        restaurant: await this.authRepository.findRestaurantName(restaurantId),
        role: role === 'KITCHEN' ? 'cozinha' : 'gestor',
        code,
      });
    } catch (error) {
      await this.authRepository.deleteUser(user.id);
      throw error;
    }

    return user;
  }

  async listTeam(restaurantId: string) {
    return this.authRepository.listByRestaurant(restaurantId);
  }

  async setMemberActive(actorId: string, restaurantId: string, userId: string, active: boolean) {
    if (actorId === userId) {
      throw new Error('CANNOT_DEACTIVATE_SELF');
    }

    const member = await this.authRepository.findById(userId);

    if (!member || member.restaurantId !== restaurantId) {
      throw new Error('MEMBER_NOT_FOUND');
    }

    return this.authRepository.setActive(userId, active);
  }

  async validateCredentials(data: LoginInput) {
    const user = await this.authRepository.findByEmail(data.email);

    if (!user || !user.active) {
      throw new Error('INVALID_CREDENTIALS');
    }

    const isPasswordValid = await bcrypt.compare(data.password, user.passwordHash);

    if (!isPasswordValid) {
      throw new Error('INVALID_CREDENTIALS');
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      restaurantId: user.restaurantId,
      tokenVersion: user.tokenVersion,
    };
  }

  async requestPasswordReset(data: ForgotPasswordInput) {
    assertMailConfigured();
    const user = await this.authRepository.findByEmail(data.email);
    if (!user?.active) {
      return;
    }

    const code = newResetCode();
    await this.authRepository.replaceResetToken(user.id, resetCodeHash(user.id, code), resetCodeExpiry());

    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        code,
      });
    } catch (error) {
      await this.authRepository.deleteResetTokens(user.id);
      if (error instanceof Error && error.message === 'EMAIL_DELIVERY_FAILED') {
        throw error;
      }
      throw new Error('EMAIL_DELIVERY_FAILED');
    }
  }

  async verifyResetCode(data: VerifyResetCodeInput) {
    await this.findActiveReset(data.email, data.code);
  }

  async resetPassword(data: ResetPasswordInput) {
    const record = await this.findActiveReset(data.email, data.code);
    const passwordHash = await bcrypt.hash(data.password, 10);
    await this.authRepository.consumeResetToken(record.id, record.user.id, passwordHash);
  }

  async getProfile(userId: string) {
    const user = await this.authRepository.findById(userId);
    if (!user || !user.active) {
      throw new Error('USER_NOT_FOUND');
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      restaurantId: user.restaurantId,
    };
  }

  async updateProfile(userId: string, data: UpdateProfileInput) {
    const user = await this.authRepository.findById(userId);
    if (!user || !user.active) {
      throw new Error('USER_NOT_FOUND');
    }
    return this.authRepository.updateName(userId, data.name.trim());
  }

  async changePassword(userId: string, data: ChangePasswordInput) {
    const user = await this.authRepository.findWithPasswordById(userId);
    if (!user || !user.active) {
      throw new Error('USER_NOT_FOUND');
    }
    const matches = await bcrypt.compare(data.currentPassword, user.passwordHash);
    if (!matches) {
      throw new Error('CURRENT_PASSWORD_INVALID');
    }
    const passwordHash = await bcrypt.hash(data.newPassword, 10);
    return this.authRepository.updatePassword(userId, passwordHash);
  }

  private async findActiveReset(email: string, code: string) {
    const user = await this.authRepository.findByEmail(email);

    if (!user?.active) {
      throw new Error('RESET_CODE_INVALID');
    }

    const record = await this.authRepository.findResetToken(resetCodeHash(user.id, code));

    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now() || record.user.id !== user.id || !record.user.active) {
      throw new Error('RESET_CODE_INVALID');
    }

    return record;
  }
}