# Supabase · Entre Hermanos

Proyecto vinculado: AlianzaOasis (`xbzcplreslzhqsoyqpzi`). La migración y `membership-notify` se desplegaron el 12 de octubre de 2026. No se han enviado correos ni creado usuarios de prueba en producción.

## Flujo de acceso

1. Buscar servicios publicados es público. El miembro acepta publicar su nombre y contacto en el último paso del formulario.
2. Para publicar o guardar servicios, el usuario entra con un código enviado a su correo por Supabase Auth.
3. Un usuario nuevo escribe nombre y teléfono después de verificar el correo. El teléfono es un contacto declarado, no una identidad verificada por SMS.
4. Con una invitación individual válida queda aprobado. Sin invitación queda pendiente y se registra una notificación al administrador.
5. El administrador aprueba, rechaza o suspende desde la web. Los miembros suspendidos dejan de aparecer en el directorio y no pueden publicar.
6. Las sesiones existentes se conservan mediante Supabase Auth; un correo conocido sigue requiriendo verificación para iniciar una sesión nueva.

No se permite entrar solo porque un teléfono exista. No hay una consulta pública que revele si un teléfono está registrado.

## Estado y pasos pendientes

La URL y la clave pública ya están en `.env.local`, que está ignorado por git. No se guarda ninguna clave `service_role` en el cliente. Las claves de servidor incorporadas a Edge Functions las proporciona Supabase.

Antes de abrir el registro a miembros:

- Configurar SMTP propio en Authentication. El SMTP integrado de Supabase solo permite correos autorizados del equipo y no es un proveedor para producción.
- Configurar la plantilla Magic Link para mostrar `{{ .Token }}`. El contenido está en `auth-email-template.html`.
- Configurar la URL del sitio y las URLs permitidas de la app. Actualmente los orígenes de la función incluyen solo `localhost:3000` y `127.0.0.1:3000`.
- Activar la protección CAPTCHA y revisar los límites de Auth antes del lanzamiento público. El formulario deberá pasar el token CAPTCHA si se activa esta opción.
- Verificar el correo del primer administrador en Auth y ejecutar `bootstrap-admin.sql` con ese correo. No hay autoasignación del rol admin desde el navegador.
- Configurar los secretos de `supabase/functions/.env.example`: API de Resend, remitente verificado y correo del administrador. Estos secretos son independientes del SMTP de Supabase Auth, aunque se puede utilizar Resend para ambos.

No pegar claves secretas en el chat ni en `NEXT_PUBLIC_*`. Configurarlas con Supabase Secrets o con un archivo local ignorado:

```sh
supabase secrets set --env-file supabase/functions/.env.local
```

Crear ese archivo a partir del ejemplo y añadir el dominio final a `EH_ALLOWED_ORIGINS`. El proyecto gestiona una iglesia; `EH_ADMIN_EMAIL` es el destinatario de sus solicitudes.

## Tablas y permisos

Las seis tablas públicas tienen el prefijo `eh_`: iglesias, miembros, perfiles, servicios, favoritos e invitaciones. No se alteran tablas de otras aplicaciones ni usuarios existentes.

- Iglesias y servicios publicados de miembros aprobados: lectura pública.
- Perfiles: datos privados del propietario y administradores de su iglesia.
- Miembros: propietario y administradores; nadie puede cambiar su propio estado o rol directamente.
- Servicios: escritura solo mediante `eh_save_service`, que valida el usuario de la sesión y su aprobación.
- Favoritos: privados y vinculados al usuario autenticado; requieren ser miembro aprobado de la iglesia del servicio.
- Invitaciones: solo administradores. Los códigos se guardan con SHA-256 y se muestran una sola vez al generarlos.
- Funciones de permisos con `SECURITY DEFINER`, `search_path` vacío y permisos de ejecución explícitos.

`eh_private` contiene canjes de invitaciones, límites de intentos, auditoría y bandeja de notificaciones. No se expone mediante PostgREST y no tiene acceso directo para visitantes ni miembros.

## Invitaciones

La web crea códigos individuales con 128 bits aleatorios, un uso y siete días de vigencia. Puede restringirse cada código al correo verificado del invitado. El administrador copia el código o un enlace; la app no lo envía automáticamente.

La función SQL admite códigos de campaña con usos limitados (máximo 100), pero la interfaz usa uno por persona. No se recomienda un código permanente para toda la iglesia: puede circular fuera de la comunidad y resulta más difícil revocarlo por persona.

El canje se ejecuta en una transacción con bloqueo de la invitación. Los códigos vencidos, usados o revocados no funcionan; los intentos fallidos quedan limitados a diez por usuario verificado por hora. Una persona rechazada o suspendida necesita revisión de un administrador y no puede reutilizar la inscripción para recuperar acceso.

## Correos y Edge Function

`membership-notify` valida el JWT con `auth.getUser()` y exige correo verificado. La verificación de gateway está desactivada para admitir los tokens actuales; esto NO deja la función abierta: la identidad se valida dentro de la función.

La solicitud o decisión guarda un trabajo en una bandeja transaccional. La función puede procesar trabajos propios del usuario o de miembros de la iglesia administrada. El correo enviado al administrador incluye nombre, correo verificado y teléfono de contacto declarado. Las decisiones se notifican al correo verificado del miembro.

Las notificaciones tienen clave de idempotencia, lease de dos minutos, reintento a partir de cinco minutos y máximo cinco intentos. Si falla el proveedor, la solicitud permanece guardada. El panel admin incluye un botón para reintentar trabajos elegibles, hasta cinco por invocación. No existe un cron automático configurado. Los trabajos agotados requieren intervención del servidor después de corregir el proveedor.

## Desplegar cambios

```sh
supabase db push --dry-run
supabase db push
supabase functions deploy membership-notify --use-api
npm run typecheck
npm test
npm run build
```

La prueba de RLS usa PostgreSQL temporal y roles simulados de Supabase. `tests/bootstrap.sql` se ejecuta solo en una base descartable, seguido de la migración y `tests/rls.sql`. Nunca ejecutar el bootstrap de pruebas en el proyecto real. La prueba se revierte al terminar y cubre aislamiento de perfiles y favoritos, aprobación, publicación, suspensión, invitaciones y acceso al worker.

El modo sin variables de Supabase sigue siendo una demostración local con números `0000000000`. En modo real no se muestran perfiles ficticios y los teléfonos de ceros se rechazan al publicar. Los perfiles locales no se suben automáticamente.

## Referencias oficiales

- [OTP por correo](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [SMTP para producción](https://supabase.com/docs/guides/auth/auth-smtp)
- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Seguridad de Edge Functions](https://supabase.com/docs/guides/functions/auth)
