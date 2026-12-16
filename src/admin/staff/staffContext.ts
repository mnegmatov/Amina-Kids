import { createContext, useContext } from 'react';

export type StaffRole = 'owner' | 'manager' | 'seller';
export type EmployeeRole = Exclude<StaffRole, 'owner'>;
export const ROLE_LABELS: Record<StaffRole, string> = {
  owner: 'Владелец', manager: 'Менеджер', seller: 'Продавец',
};

export interface StaffSession {
  role: StaffRole;
  display_name: string;
  allowed: boolean;
  can_manage_staff: boolean;
}

export const StaffContext = createContext<StaffSession | null>(null);
export const useStaff = () => useContext(StaffContext);
