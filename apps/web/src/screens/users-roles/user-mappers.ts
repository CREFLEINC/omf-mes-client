import type { components } from '@omf-mes/api-client';

import { defaultInitialPassword } from './initial-password';
import type { AppUser, UserFormValues } from './types';
import { formatPhone, normalizePhone } from './user-validation';

type AppUserCreate = components['schemas']['AppUserCreate'];
type AppUserUpdate = components['schemas']['AppUserUpdate'];

const phoneToBody = (value: string): string | null =>
  value.trim() === '' ? null : (normalizePhone(value) ?? value.trim());

export const appUserToFormValues = (appUser: AppUser): UserFormValues => ({
  loginId: appUser.loginId,
  password: '',
  userName: appUser.userName,
  departmentId:
    appUser.departmentId === null || appUser.departmentId === undefined
      ? ''
      : String(appUser.departmentId),
  plantId: '',
  email: appUser.email ?? '',
  phoneNumber: formatPhone(appUser.phoneNumber),
  statusCode: appUser.statusCode,
});

export const emptyUserFormValues = (): UserFormValues => ({
  loginId: '',
  password: defaultInitialPassword(),
  userName: '',
  departmentId: '',
  plantId: '',
  email: '',
  phoneNumber: '',
  statusCode: 'EMPLOYED',
});

export const toAppUserUpdate = (values: UserFormValues): AppUserUpdate => ({
  userName: values.userName.trim(),
  departmentId: values.departmentId === '' ? null : Number(values.departmentId),
  email: values.email.trim() === '' ? null : values.email.trim(),
  phoneNumber: phoneToBody(values.phoneNumber),
  statusCode: values.statusCode,
});

export const toAppUserCreate = (values: UserFormValues): AppUserCreate => ({
  loginId: values.loginId.trim(),
  password: values.password,
  userName: values.userName.trim(),
  departmentId: values.departmentId === '' ? null : Number(values.departmentId),
  email: values.email.trim() === '' ? null : values.email.trim(),
  phoneNumber: phoneToBody(values.phoneNumber),
  ...(values.statusCode === '' ? {} : { statusCode: values.statusCode }),
});

export const isSameUserValues = (a: UserFormValues, b: UserFormValues): boolean =>
  a.loginId === b.loginId &&
  a.password === b.password &&
  a.userName === b.userName &&
  a.departmentId === b.departmentId &&
  a.plantId === b.plantId &&
  a.email === b.email &&
  a.phoneNumber === b.phoneNumber &&
  a.statusCode === b.statusCode;
