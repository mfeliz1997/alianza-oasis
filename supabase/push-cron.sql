-- Recordatorios de servicios: cada 10 minutos llama a la función push-send.
-- Sustituye <PUSH_CRON_SECRET> por el mismo valor del secreto de la función. No subas este archivo con el valor real.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('eh-service-reminders') where exists (select 1 from cron.job where jobname = 'eh-service-reminders');
select cron.schedule('eh-service-reminders', '*/10 * * * *', $$
  select net.http_post(
    url := 'https://xbzcplreslzhqsoyqpzi.supabase.co/functions/v1/push-send',
    headers := jsonb_build_object('Content-Type','application/json','x-push-secret','<PUSH_CRON_SECRET>'),
    body := '{"mode":"reminders"}'::jsonb
  );
$$);
