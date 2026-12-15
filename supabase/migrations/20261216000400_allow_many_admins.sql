-- Ahora puede haber varios administradores: las acciones delicadas se aprueban entre ellos (eh_approvals).
drop index if exists public.eh_one_admin_per_church;
