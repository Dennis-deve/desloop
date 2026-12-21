import { RequiresModule } from '../modules/requires-module';
import { Body, Controller, Delete, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { AuthUser } from '../auth/auth.types';
import { CurrentUser, Roles } from '../auth/decorators';
import { ZodPipe } from '../common/zod.pipe';
import {
  AddTeacherDto, CreateClassDto, CreateSchoolDto, JoinClassDto,
  addTeacherSchema, createClassSchema, campusSchema, classCampusSchema, createSchoolSchema, joinClassSchema, previewQuerySchema,
} from './school.schemas';
import { SchoolService } from './school.service';

@RequiresModule('schools')
@Controller()
export class SchoolController {
  constructor(private readonly svc: SchoolService) {}

  // --- school admins ---
  @Roles('school_admin') @Post('schools')
  createSchool(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createSchoolSchema)) dto: CreateSchoolDto, @Ip() ip: string) {
    return this.svc.createSchool(u.id, dto.name, ip);
  }

  @Roles('school_admin', 'teacher') @Get('schools')
  mySchools(@CurrentUser() u: AuthUser) {
    return this.svc.mySchools(u.id);
  }

  @Roles('school_admin') @HttpCode(200) @Post('schools/:id/teachers')
  addTeacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(addTeacherSchema)) dto: AddTeacherDto, @Ip() ip: string) {
    return this.svc.addTeacher(u.id, id, dto.email, ip);
  }

  @Roles('school_admin') @Get('schools/:id/overview')
  overview(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.overview(u.id, id);
  }

  @Roles('school_admin') @HttpCode(201) @Post('schools/:id/campuses')
  addCampus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(campusSchema)) dto: { name: string }) {
    return this.svc.addCampus(u.id, id, dto.name);
  }

  @Roles('school_admin') @HttpCode(200) @Post('schools/:id/classes/:classId/campus')
  setCampus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('classId', ParseUUIDPipe) classId: string, @Body(new ZodPipe(classCampusSchema)) dto: { campusId: string | null }) {
    return this.svc.setClassCampus(u.id, id, classId, dto.campusId);
  }

  // --- teachers ---
  @Roles('teacher') @Post('classes')
  createClass(@CurrentUser() u: AuthUser, @Body(new ZodPipe(createClassSchema)) dto: CreateClassDto, @Ip() ip: string) {
    return this.svc.createClass(u.id, dto.schoolId, dto.name, ip);
  }

  @Roles('teacher') @Get('classes')
  myClasses(@CurrentUser() u: AuthUser) {
    return this.svc.myClasses(u.id);
  }

  @Roles('teacher') @Get('classes/:id/progress')
  progress(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Ip() ip: string) {
    return this.svc.classProgress(u.id, id, ip);
  }

  @Roles('teacher') @HttpCode(204) @Delete('classes/:id/students/:studentId')
  async removeStudent(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('studentId', ParseUUIDPipe) sid: string, @Ip() ip: string) {
    await this.svc.removeStudentFromClass(u.id, id, sid, ip);
  }

  @Roles('teacher') @HttpCode(200) @Post('classes/:id/archive')
  async archive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body(new ZodPipe(z.object({ archived: z.boolean() }))) b: { archived: boolean }) {
    await this.svc.setArchived(u.id, id, b.archived);
    return { ok: true };
  }

  // --- parents ---
  @Roles('parent') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Get('classes-preview')
  preview(@Query(new ZodPipe(previewQuerySchema)) q: JoinClassDto) {
    return this.svc.preview(q.code);
  }

  @Roles('parent') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('children/:childId/classes')
  join(@CurrentUser() u: AuthUser, @Param('childId', ParseUUIDPipe) childId: string, @Body(new ZodPipe(joinClassSchema)) dto: JoinClassDto, @Ip() ip: string) {
    return this.svc.joinClass(u.id, childId, dto.code, ip);
  }

  @Roles('parent') @HttpCode(204) @Delete('children/:childId/classes/:classId')
  async leave(@CurrentUser() u: AuthUser, @Param('childId', ParseUUIDPipe) childId: string, @Param('classId', ParseUUIDPipe) classId: string, @Ip() ip: string) {
    await this.svc.leaveClass(u.id, childId, classId, ip);
  }

  @Roles('parent') @Get('parent/overview')
  parentOverview(@CurrentUser() u: AuthUser) {
    return this.svc.parentOverview(u.id);
  }
}
