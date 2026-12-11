-- Varias zonas por servicio: se guardan juntas separadas por coma, por eso el límite pasa de 80 a 300 caracteres.
alter table public.eh_services drop constraint if exists eh_services_zone_check;
alter table public.eh_services add constraint eh_services_zone_check check (length(trim(zone)) between 2 and 300);
