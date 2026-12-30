-- Base de datos de la invitación (Supabase).
-- Uso: Supabase > SQL Editor > pegar todo este archivo > Run.
-- Se puede ejecutar otra vez, también sobre la versión anterior: actualiza las funciones y
-- permisos sin borrar invitados ni respuestas.
--
-- LINK SECRETO DEL PANEL (después de ejecutar este archivo):
--   1. En el PC:  python herramientas/enlace_panel.py
--      Crea privado/enlace.txt (el link completo) y privado/acceso.sql. No se suben a GitHub.
--   2. Pega privado/acceso.sql en el SQL Editor > Run. (Avisa que borra: quita los links viejos.)
--   3. Manda el link de privado/enlace.txt solo a quien maneja la lista. Quien tenga el link
--      puede ver y cambiar todo; no hay correo ni contraseña.
--   Si el link se filtra: python herramientas/enlace_panel.py --nuevo, y repite los pasos 2 y 3.
--   El link viejo deja de servir al ejecutar el paso 2.
--   Para cerrar el panel del todo:  delete from privado.acceso;
--
-- La lista de invitados se carga aparte con privado/semilla.sql (lo crea semilla_sql.py).
--
-- COMPROBAR EL FRENO (una vez, con el proyecto ya conectado): escribe en la página un celular
-- que no esté en la lista, primero con wifi y luego con datos móviles. Después:
--        select origen, count(*), max(creado) from privado.intentos group by origen;
--   Deben salir dos huellas distintas. Si sale 'sin-ip' o una sola, la IP no está llegando bien.

begin;

-- ------------------------------ quitar el panel anterior (correo y contraseña)
drop function if exists public.panel_lista();
drop function if exists public.panel_guardar(uuid, text, text, integer);
drop function if exists public.panel_borrar(uuid);

-- ---------------------------------------------------------------- tablas
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated, service_role;

create table if not exists privado.invitados (
  id            uuid        primary key default gen_random_uuid(),
  celular       text        not null constraint invitados_celular_key unique
                            constraint invitados_celular_forma check (celular ~ '^[0-9]{10}$'),
  nombre        text        not null
                            constraint invitados_nombre_largo check (char_length(btrim(nombre)) between 1 and 80),
  cupos         integer     not null default 1
                            constraint invitados_cupos_rango check (cupos between 1 and 20),
  va            boolean,
  respondido_en timestamptz,
  creado        timestamptz not null default now()
);

-- Aparte, para que también se agreguen a una tabla de la versión anterior.
-- foto: JPEG pequeño en base64 ('/9j/' es como empieza todo JPEG). foto_v sube con cada cambio.
alter table privado.invitados
  add column if not exists foto_v integer not null default 0,
  add column if not exists foto   text;
alter table privado.invitados drop constraint if exists invitados_foto_forma;
alter table privado.invitados add constraint invitados_foto_forma check (
  case when char_length(foto) > 60000 then false
       else foto ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$'
            and (char_length(foto) - 23) % 4 = 0 end);

-- Links del panel. Solo se guarda la huella (sha256) de la clave: con ella no se arma el link.
create table if not exists privado.acceso (
  id     uuid        primary key default gen_random_uuid(),
  huella text        not null constraint acceso_huella_key unique
                     constraint acceso_huella_forma check (huella ~ '^[0-9a-f]{64}$'),
  nombre text        not null default 'panel',
  creado timestamptz not null default now()
);

-- Solo celulares NO encontrados. Nunca se guarda la IP ni el celular escrito.
create table if not exists privado.intentos (
  id     bigint      generated always as identity primary key,
  origen text        not null,  -- huella de la IP, o 'sin-ip'
  creado timestamptz not null default now()
);
create index if not exists intentos_origen_creado on privado.intentos (origen, creado);
create index if not exists intentos_creado on privado.intentos (creado);

-- Sal secreta: sin ella, la huella de una IP se podría adivinar probando todas las IP.
create table if not exists privado.ajustes (
  unico  boolean primary key default true check (unico),
  sal_ip text    not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
insert into privado.ajustes default values on conflict do nothing;
-- Invitado al que los demás le avisan por WhatsApp después de responder. Se escoge a mano:
--   update privado.ajustes set avisa_a = (select id from privado.invitados where nombre = '...');
alter table privado.ajustes add column if not exists avisa_a uuid references privado.invitados (id) on delete set null;

-- RLS sin políticas: nadie entra directo; solo las funciones de abajo.
alter table privado.invitados enable row level security;
alter table privado.acceso    enable row level security;
alter table privado.intentos  enable row level security;
alter table privado.ajustes   enable row level security;
revoke all on all tables    in schema privado from public, anon, authenticated, service_role;
revoke all on all sequences in schema privado from public, anon, authenticated, service_role;

-- ------------------------------------------------------ funciones internas
-- Deja 10 dígitos (acepta +57, espacios y guiones) o devuelve null.
create or replace function privado.limpiar_celular(p text)
returns text language sql immutable set search_path = ''
as $$
  select case
    when char_length(p) > 40      then null
    when d ~ '^[0-9]{10}$'        then d
    when d ~ '^57[0-9]{10}$'      then substr(d, 3)
  end
  from (select regexp_replace(p, '[^0-9]', '', 'g') as d) t
$$;

create or replace function privado.limpiar_nombre(p text)
returns text language sql immutable set search_path = ''
as $$ select btrim(regexp_replace(p, '\s+', ' ', 'g')) $$;

-- Huella de la IP de quien llama, o 'sin-ip'.
-- x-forwarded-for puede empezar con valores inventados por el cliente: los proxys
-- agregan al final. Por eso se prefiere cf-connecting-ip (lo pone Cloudflare) y, si
-- falta, la ÚLTIMA IP pública de x-forwarded-for, nunca la primera.
create or replace function privado.origen()
returns text language plpgsql stable set search_path = ''
as $$
declare
  cab    json := nullif(current_setting('request.headers', true), '')::json;
  partes text[];
  ip     inet;
begin
  partes := string_to_array(coalesce(cab ->> 'x-forwarded-for', ''), ',')
            || (cab ->> 'cf-connecting-ip');
  for i in reverse coalesce(array_length(partes, 1), 0) .. 1 loop
    begin
      ip := host(btrim(partes[i])::inet)::inet;
    exception when others then
      continue;  -- no es una IP
    end;
    continue when ip is null
      or ip <<= any (array['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','127.0.0.0/8',
                           '169.254.0.0/16','::1/128','fc00::/7','fe80::/10']::inet[]);
    -- En IPv6 una sola persona puede conseguir gratis un /48 (65536 redes /64)
    if family(ip) = 6 then ip := network(set_masklen(ip, 48)); end if;
    return (select encode(sha256(convert_to(a.sal_ip || ip::text, 'UTF8')), 'hex')
            from privado.ajustes a);
  end loop;
  return 'sin-ip';
end
$$;

-- Freno: se llama ANTES de buscar. Si ya hubo demasiados fallos, error 'espera' (429).
-- El fallo se anota aparte (anotar_fallo) y la función pública termina con {ok:false},
-- sin error, para que la anotación no se deshaga.
create or replace function privado.frenar(p_origen text)
returns void language plpgsql volatile set search_path = ''
as $$
declare
  -- Generoso a propósito: muchos invitados pueden compartir wifi o red móvil.
  tope_origen integer := 30;   -- fallos por IP en 15 minutos
begin
  -- Por GET la transacción es de solo lectura y los fallos no quedarían anotados.
  if current_setting('transaction_read_only') = 'on' then
    raise sqlstate 'PT405' using message = 'usa POST';
  end if;

  if p_origen = 'sin-ip' then
    tope_origen := 1000;  -- aquí caen todos juntos: con 30 se bloquearían entre ellos
  elsif (select count(*) from (select 1 from privado.intentos
         where creado > now() - interval '1 hour' limit 1000) t) >= 1000 then
    -- Ataque desde muchas IP: se aprieta a cada IP, pero nunca se cierra la entrada a todos
    -- (un tope total dejaría que un tercero bloqueara a los invitados).
    tope_origen := 5;
  end if;

  -- En fila los de una misma IP: si no, muchas llamadas a la vez se saltan el tope.
  perform pg_advisory_xact_lock(hashtextextended(p_origen, 0));
  if (select count(*) from privado.intentos
      where origen = p_origen and creado > now() - interval '15 minutes') >= tope_origen then
    raise sqlstate 'PT429' using message = 'espera';
  end if;

  delete from privado.intentos where id in (
    select id from privado.intentos where creado < now() - interval '1 hour'
    order by id limit 500 for update skip locked);
end
$$;

create or replace function privado.anotar_fallo(p_origen text)
returns void language sql volatile set search_path = ''
as $$ insert into privado.intentos (origen) values (p_origen) $$;

-- Primera línea de todas las funciones del panel: sin la clave del link no se hace nada.
-- No lleva freno: la clave son 32 bytes al azar y no se puede adivinar probando.
create or replace function privado.exigir_clave(p_clave text)
returns void language plpgsql stable set search_path = ''
as $$
begin
  -- Por GET la clave iría en la dirección y quedaría escrita en los registros.
  if current_setting('transaction_read_only') = 'on' then
    raise sqlstate 'PT405' using message = 'usa POST';
  end if;
  if p_clave is null or char_length(p_clave) <> 43 or not exists (
       select 1 from privado.acceso
       where huella = encode(sha256(convert_to(p_clave, 'UTF8')), 'hex')) then
    raise sqlstate '42501' using message = 'link';
  end if;
end
$$;

-- Restos de la versión anterior
drop function if exists privado.exigir_admin();
drop table if exists privado.admins;

create or replace function privado.contacto(p_celular text)
returns json language sql stable set search_path = ''
as $$
  select json_build_object('nombre', split_part(i.nombre, ' ', 1), 'celular', i.celular)
  from privado.ajustes a join privado.invitados i on i.id = a.avisa_a
  where i.celular <> p_celular
$$;

revoke all on all functions in schema privado from public, anon, authenticated, service_role;

-- ------------------------------------------------- funciones de la invitación
create or replace function public.entrar(p_celular text)
returns json language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cel    text := privado.limpiar_celular(p_celular);
  v_origen text := privado.origen();
  r        record;
begin
  if v_cel is null then return json_build_object('ok', false); end if;
  perform privado.frenar(v_origen);
  select nombre, cupos, va into r from privado.invitados where celular = v_cel;
  if not found then
    perform privado.anotar_fallo(v_origen);
    return json_build_object('ok', false);
  end if;
  return json_build_object('ok', true, 'nombre', r.nombre, 'cupos', r.cupos, 'va', r.va, 'avisar', privado.contacto(v_cel));
end
$$;

create or replace function public.responder(p_celular text, p_va boolean)
returns json language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cel    text := privado.limpiar_celular(p_celular);
  v_origen text := privado.origen();
begin
  if v_cel is null or p_va is null then return json_build_object('ok', false); end if;
  perform privado.frenar(v_origen);
  update privado.invitados set va = p_va, respondido_en = now() where celular = v_cel;
  if not found then
    perform privado.anotar_fallo(v_origen);
    return json_build_object('ok', false);
  end if;
  return json_build_object('ok', true, 'va', p_va);
end
$$;

-- --------------------------------------------------------- funciones del panel
-- Todas son 'volatile' a propósito, aunque solo lean: así PostgREST abre una transacción
-- normal con POST y de solo lectura con GET, y exigir_clave puede rechazar el GET.
create or replace function public.panel_lista(p_clave text)
returns json language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform privado.exigir_clave(p_clave);
  return (
    select coalesce(json_agg(json_build_object(
             'id', id, 'nombre', nombre, 'celular', celular, 'cupos', cupos,
             'va', va, 'respondido_en', respondido_en,
             'foto_v', case when foto is not null then foto_v end)
             -- sin tildes, para que Á quede junto a A con cualquier idioma del servidor
             order by lower(translate(nombre, 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), nombre, id), '[]'::json)
    from privado.invitados);
end
$$;

-- Las fotos van aparte para que la lista cargue rápido. Quien no tiene foto no sale.
create or replace function public.panel_fotos(p_clave text, p_ids uuid[])
returns json language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform privado.exigir_clave(p_clave);
  if cardinality(p_ids) > 20 then
    raise sqlstate 'PT400' using message = 'maximo 20 fotos';
  end if;
  return (
    select coalesce(json_agg(json_build_object('id', id, 'foto_v', foto_v, 'foto', foto)), '[]'::json)
    from privado.invitados where id = any (p_ids) and foto is not null);
end
$$;

-- Editar cambia solo nombre, celular y cupos: la respuesta y la foto se quedan como estaban.
create or replace function public.panel_guardar(p_clave text, p_id uuid, p_nombre text, p_celular text, p_cupos integer)
returns json language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_nombre text;
  v_cel    text;
  v_id     uuid;
begin
  perform privado.exigir_clave(p_clave);
  v_nombre := privado.limpiar_nombre(p_nombre);
  v_cel    := privado.limpiar_celular(p_celular);
  if v_nombre is null or char_length(v_nombre) not between 1 and 80 then
    return json_build_object('ok', false, 'error', 'nombre');
  end if;
  if v_cel is null then return json_build_object('ok', false, 'error', 'celular'); end if;
  if p_cupos is null or p_cupos not between 1 and 20 then
    return json_build_object('ok', false, 'error', 'cupos');
  end if;

  begin
    if p_id is null then
      insert into privado.invitados (nombre, celular, cupos)
      values (v_nombre, v_cel, p_cupos) returning id into v_id;
    else
      update privado.invitados set nombre = v_nombre, celular = v_cel, cupos = p_cupos
      where id = p_id returning id into v_id;
    end if;
  exception when unique_violation then
    return json_build_object('ok', false, 'error', 'repetido');
  end;

  if v_id is null then  -- lo borraron mientras se editaba
    return json_build_object('ok', false, 'error', 'noesta');
  end if;
  return json_build_object('ok', true, 'id', v_id);
end
$$;

-- p_foto null quita la foto. La forma de la foto la revisa la propia tabla.
create or replace function public.panel_foto(p_clave text, p_id uuid, p_foto text)
returns json language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_v integer;
begin
  perform privado.exigir_clave(p_clave);
  begin
    update privado.invitados set foto = p_foto, foto_v = foto_v + 1
    where id = p_id returning foto_v into v_v;
  exception when check_violation then
    return json_build_object('ok', false, 'error', 'foto');
  end;
  if v_v is null then return json_build_object('ok', false, 'error', 'noesta'); end if;
  return json_build_object('ok', true, 'foto_v', v_v);
end
$$;

create or replace function public.panel_borrar(p_clave text, p_id uuid)
returns json language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform privado.exigir_clave(p_clave);
  delete from privado.invitados where id = p_id;
  return json_build_object('ok', true);
end
$$;

-- ---------------------------------------------------------------- permisos
-- Supabase da execute a todos los roles por defecto: se quita y se da lo justo.
revoke all on function
  public.entrar(text), public.responder(text, boolean),
  public.panel_lista(text), public.panel_fotos(text, uuid[]),
  public.panel_guardar(text, uuid, text, text, integer),
  public.panel_foto(text, uuid, text), public.panel_borrar(text, uuid)
  from public, anon, authenticated, service_role;
-- El panel también entra como 'anon': lo que lo protege es la clave del link.
grant execute on function
  public.entrar(text), public.responder(text, boolean),
  public.panel_lista(text), public.panel_fotos(text, uuid[]),
  public.panel_guardar(text, uuid, text, text, integer),
  public.panel_foto(text, uuid, text), public.panel_borrar(text, uuid)
  to anon;

commit;

-- Que la API vea las funciones nuevas enseguida
notify pgrst, 'reload schema';
