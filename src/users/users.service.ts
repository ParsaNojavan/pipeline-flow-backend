// src/users/users.service.ts
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import * as bcrypt from 'bcrypt';
import { Prisma, Role } from '@prisma/client';
import { UpdateUserDto } from './dto/update-user.dto';
import { QueryUserDto } from './dto/query-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) { }

  async create(dto: CreateUserDto) {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(dto.password, salt);

    const user = await this.prisma.user.create({
      data: {
        fullName: dto.fullName.trim(),
        email: normalizedEmail,
        passwordHash,
        avatarUrl: dto.avatarUrl,
        role: dto.role ?? Role.ADMIN,
      },
    });

    const { passwordHash: _, ...result } = user;
    return result;
  }

  async findAll(query: QueryUserDto) {
    const { page = 1, limit = 10, search, role, isActive, hasDevice } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {};

    if (isActive !== undefined) {
      where.isActive = isActive;
    }

    if (role) {
      where.role = role;
    }

    if (hasDevice !== undefined) {
      where.device = hasDevice ? { isNot: null } : { is: null };
    }

    if (search) {
      const trimmedSearch = search.trim();
      where.OR = [
        { fullName: { contains: trimmedSearch, mode: 'insensitive' } },
        { email: { contains: trimmedSearch, mode: 'insensitive' } },
      ];
    }

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          fullName: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
          device: {
            select: {
              id: true,
              name: true,
              macAddress: true,
              isOnline: true,
              currentValveState: true,
            },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    return {
      data: users,
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        device: {
          select: {
            id: true,
            name: true,
            macAddress: true,
            isOnline: true,
            currentValveState: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException(`User with ID "${id}" was not found`);
    }

    return user;
  }

  async update(id: string, updateUserDto: UpdateUserDto) {
    const existingUser = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!existingUser) {
      throw new NotFoundException(`User with ID "${id}" was not found`);
    }

    if (updateUserDto.email && updateUserDto.email !== existingUser.email) {
      const emailExists = await this.prisma.user.findUnique({
        where: { email: updateUserDto.email.toLowerCase().trim() },
      });

      if (emailExists) {
        throw new ConflictException('Email is already registered with another account');
      }
    }

    const dataToUpdate: Prisma.UserUpdateInput = {};

    if (updateUserDto.fullName !== undefined) {
      dataToUpdate.fullName = updateUserDto.fullName.trim();
    }

    if (updateUserDto.email !== undefined) {
      dataToUpdate.email = updateUserDto.email.toLowerCase().trim();
    }

    if (updateUserDto.role !== undefined) {
      dataToUpdate.role = updateUserDto.role;
    }

    if (updateUserDto.isActive !== undefined) {
      dataToUpdate.isActive = updateUserDto.isActive;
    }

    if (updateUserDto.password) {
      const salt = await bcrypt.genSalt(10);
      dataToUpdate.passwordHash = await bcrypt.hash(updateUserDto.password, salt);
    }

    return this.prisma.user.update({
      where: { id },
      data: dataToUpdate,
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        device: {
          select: {
            id: true,
            name: true,
            macAddress: true,
            isOnline: true,
            currentValveState: true,
          },
        },
      },
    });
  }

}
