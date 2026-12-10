import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Request, Route } from '@playwright/test'
import {
  catalogoInicial,
  type Catalogo,
  type Especie,
  type FotoDeReferencia,
  type Planta,
} from './datos.ts'

// Supabase simulado en la capa de red de Playwright (#148).
//
// La app de las pruebas es la de producción con su cliente de Supabase real
// (postgrest-js y storage-js): sus peticiones salen hacia https://supabase.orki.invalid y
// este módulo las responde desde la memoria del proceso de la prueba, con la
// forma de PostgREST y de Storage. Así se ejercita todo el código de la app que
// arma las consultas, interpreta las respuestas y traduce los errores; lo único
// simulado es el servidor.
//
// Solo implementa lo que usa la app, con las reglas que importan para los
// flujos: las políticas RLS (cada persona ve y escribe sus plantas; el
// backoffice, solo catalog_admin) y los disparadores de plants (con especie, el
// género, el tipo y la validación son los suyos; sin ella, "pending"). La
// identidad sale del token que pone el Clerk simulado
// (apps/web/medicion/clerk-simulado.tsx).
//
// Varias fotos por planta (#219): plant_photos con las reglas de la migración
// 20261122090000_varias_fotos_por_planta.sql que importan a la app: cada
// persona solo sus fotos, el dueño de la foto es el de la planta, rutas dentro
// de <usuario>/<planta>/, position de 0 a 5 y única por planta (23505), solo
// se cambian las columnas permitidas, la cascada al borrar la planta y la
// sincronización en los dos sentidos con photo_path, thumbnail_path y
// photo_in_bloom de plants (la principal es la de position más baja; lo que
// escribiera una app antigua de una foto en plants se refleja en la
// principal). Si una prueba pone la foto de una planta directamente en
// `datos.plantas`, antes de la siguiente petición se crea su fila en la
// posición 0, como la copia de la migración.
//
// Desde el #186 la app no lee ni escribe esas tres columnas de plants: la
// principal le llega embebida de plant_photos (`plant_photos(...)` en el
// select, con plant_photos.order y plant_photos.limit). Pedirlas en el select
// de plants o enviarlas en un insert o un update queda en `sinSimular`, así
// que la prueba falla si la app vuelve a usarlas. La sincronización sigue
// porque la base desplegada la mantiene hasta retirarlas. La galería del detalle (#183) cambia la nota y la fecha (con sus
// restricciones) y reordena con reorder_plant_photos, la función propuesta en
// ese issue (aún sin migración).
//
// Catálogo público (#231, #232): las cuatro funciones que puede llamar anon
// (search_public_species, list_public_genera, list_public_genus_species y
// get_public_species) responden con o sin token, con sus topes y su
// paginación, y cada llamada queda en `llamadasPublicas` con si llevaba el
// token (la app no lo envía nunca). Como en la base desde el #231,
// search_species y search_genera exigen sesión.
//
// Fotos de referencia (#234): species_photos (`datos.fotosDeReferencia`) sale
// en las funciones públicas (reference_photo y reference_thumbnail), en la
// tabla con sesión (consulta por clave) y embebida en el detalle de una
// especie; retire_species_photo la retira (solo el administrador, con sus
// errores) y la anota en `fotosRetiradas`. El bucket público species-photos
// responde sin token con dos ilustraciones WebP locales (e2e/soporte), y
// cada descarga queda en `descargasDeReferencia`.
//
// Identificador y notas (#264): cada planta recibe su `code` como lo haría el
// disparador tag_code (asignarCodigos), no se puede cambiar, y `notes` se
// escribe con la restricción plants_notes_valid (23514 si está en blanco o
// pasa de 2000 caracteres).
//
// Bitácora (#267): plant_log_entries con las reglas de la migración
// 20261124120000 que importan a la app: add_plant_log_entry con su clave de
// reintento (la misma clave en la misma planta devuelve el registro que
// existía; en otra, 22023), list_plant_log_entries del más reciente al más
// antiguo con filtro por tipo y cursor (created_at con microsegundos, que se
// compara como texto), el borrado de lo propio y la cascada al borrar la
// planta. Las fotos van en <usuario>/<planta>/log/. `fallosDeBitacora` hace
// fallar la próxima llamada de una operación, antes o después de aplicarla
// (la respuesta perdida). El listado de Storage devuelve, como el real, solo
// el primer nivel de una carpeta y las subcarpetas sin id.
//
// Colecciones públicas (#371, #372, #373): las columnas públicas de profiles
// (`perfilesPublicos`) con las reglas de la migración 20261203100000 que
// importan a la app (limpieza del nombre y la dirección, la fecha que pone
// la base al activar, formato, palabras reservadas, unicidad 23505 y nombre
// válido 23514), check_collection_slug (solo con sesión) y las cuatro
// funciones de lectura, que responden con o sin token y quedan en
// `llamadasPublicas`. Sin sesión, Storage deja descargar las fotos (de la
// galería o de la bitácora) de las plantas activas de una colección pública,
// como la política plant_photos_select_public; `publicar()` hace pública la
// colección de cualquier persona para preparar una prueba.
//
// Moderación (#377, #378, #379): `moderacionDe()` da las columnas de bloqueo
// y de cambio pedido de cada perfil, que el dueño lee y no escribe (42501);
// con la colección retirada, activarla da 23514 en profiles_public_not_blocked
// y volver a activarla borra el cambio pedido. Una planta con public_hidden_at
// no se ve en lo público. `palabras` es la lista de palabras no permitidas
// (sin mayúsculas, tildes ni separadores; con whole_word, solo una palabra
// entera): un nombre o una dirección con una de ellas da 23514 en
// profiles_public_name_allowed o profiles_public_slug_allowed, y
// check_collection_slug y check_public_name dicen not_allowed. Las funciones
// de administrador (listar, retirar, liberar, pedir un cambio, ocultar y
// volver a mostrar una planta, el historial y la lista) devuelven el id del
// registro o null si ya estaba así, con los errores de la base, y dejan cada
// acción en `registroDeModeracion`. `retirar()` y `ocultar()` preparan una
// prueba como si lo hubiera hecho un administrador.
//
// Cualquier petición que no sepa responder queda en `sinSimular` y recibe un
// 501: la prueba falla al terminar (fixtures.ts), así un cambio de la app que
// pida algo nuevo no pasa desapercibido.

export const ORIGEN_SUPABASE = 'https://supabase.orki.invalid'

/** Funciones del catálogo público (#231): las puede llamar anon. */
const FUNCIONES_PUBLICAS = new Set([
  'search_public_species',
  'list_public_genera',
  'list_public_genus_species',
  'get_public_species',
])

/** Funciones de las colecciones públicas (#371): las puede llamar anon. */
const FUNCIONES_DE_COLECCIONES = new Set([
  'list_public_collectors',
  'get_public_collector',
  'list_public_collection',
  'get_public_plant',
])

/** Las palabras reservadas de collection_slug_problem() (#371). */
const DIRECCIONES_RESERVADAS = new Set([
  'acerca',
  'admin',
  'administracion',
  'administrador',
  'administradora',
  'api',
  'app',
  'ayuda',
  'buscar',
  'busqueda',
  'catalogo',
  'coleccion',
  'colecciones',
  'coleccionista',
  'coleccionistas',
  'configuracion',
  'contacto',
  'creditos',
  'cuenta',
  'diagnostico',
  'editar',
  'equipo',
  'inicio',
  'iniciar-sesion',
  'login',
  'logout',
  'moderacion',
  'moderador',
  'muestra',
  'nueva',
  'nuevo',
  'null',
  'oficial',
  'orki',
  'orqui',
  'orqui-app',
  'orquiapp',
  'pagina',
  'perfil',
  'privacidad',
  'registro',
  'root',
  'salir',
  'sistema',
  'soporte',
  'staff',
  'terminos',
  'undefined',
  'usuario',
  'usuarios',
  'www',
  'ya-la-tengo',
])

/** Qué falla de una dirección, como collection_slug_problem(); null si vale. */
function problemaDeDireccion(
  direccion: string | null,
): 'invalid' | 'reserved' | null {
  if (direccion === null) return null
  if (
    direccion.length < 3 ||
    direccion.length > 30 ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(direccion)
  ) {
    return 'invalid'
  }
  return DIRECCIONES_RESERVADAS.has(direccion) ? 'reserved' : null
}

/** Las columnas públicas de una fila de profiles (#371). */
export interface PerfilPublico {
  public_name: string | null
  public_slug: string | null
  public_since: string | null
}

const PERFIL_PRIVADO: PerfilPublico = {
  public_name: null,
  public_slug: null,
  public_since: null,
}

/** Columnas de moderación de un perfil (#377): solo las escribe el administrador. */
export interface ModeracionDePerfil {
  public_blocked_at: string | null
  public_blocked_reason: string | null
  public_rename_field: 'name' | 'slug' | 'both' | null
  public_rename_reason: string | null
  public_rename_requested_at: string | null
}

const SIN_MODERACION: ModeracionDePerfil = {
  public_blocked_at: null,
  public_blocked_reason: null,
  public_rename_field: null,
  public_rename_reason: null,
  public_rename_requested_at: null,
}

/** Una palabra de blocked_words (#377). */
export interface PalabraNoPermitida {
  word: string
  whole_word: boolean
  created_at: string
  created_by: string | null
}

/** Una fila de collection_moderation_log (#377). */
export interface RegistroDeModeracion {
  entry_id: number
  created_at: string
  actor: string
  action: string
  user_id: string | null
  collection_name: string | null
  collection_slug: string | null
  plant_id: string | null
  plant_code: string | null
  word: string | null
  reason: string
  details: Record<string, unknown>
}

/** Una palabra como la guarda la lista: sin tildes, en minúsculas, solo letras. */
function palabraNormalizada(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-zñ]/g, '')
}

/** Funciones de moderación de las colecciones públicas (#377): solo administradores. */
const MODERACION = new Set([
  'list_moderation_collections',
  'list_moderation_collectors',
  'list_moderation_plants',
  'list_moderation_log',
  'list_blocked_words',
  'retire_public_collection',
  'release_public_collection',
  'require_public_rename',
  'hide_public_plant',
  'release_public_plant',
  'add_blocked_word',
  'remove_blocked_word',
])

/** Columnas de profiles que authenticated puede cambiar (#371). */
const COLUMNAS_EDITABLES_DE_PERFIL = new Set([
  'preferred_language',
  'public_name',
  'public_slug',
  'public_since',
])

const FIXTURES = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../src/photos/fixtures',
)

const SOPORTE = path.dirname(fileURLToPath(import.meta.url))

/** Las dos imágenes de las fotos de referencia simuladas (#234). */
const REFERENCIA = {
  medium: readFileSync(path.join(SOPORTE, 'foto-de-referencia-media.webp')),
  thumb: readFileSync(path.join(SOPORTE, 'foto-de-referencia-miniatura.webp')),
}

/** Columnas de reference_thumbnail (search_public_species y list_public_genus_species). */
function miniaturaDeReferencia(foto: FotoDeReferencia | undefined) {
  if (!foto) return null
  return {
    thumbnail_path: foto.thumbnail_path,
    thumbnail_width: foto.thumbnail_width,
    thumbnail_height: foto.thumbnail_height,
    author_name: foto.author_name,
    license: foto.license,
    source: foto.source,
    source_url: foto.source_url,
    is_modified: foto.is_modified,
  }
}

/** Columnas de reference_photo (get_public_species). */
function fotoPublica(foto: FotoDeReferencia | undefined) {
  if (!foto) return null
  return {
    ...miniaturaDeReferencia(foto),
    medium_path: foto.medium_path,
    medium_width: foto.medium_width,
    medium_height: foto.medium_height,
    attribution: foto.attribution,
    source_observation_id: foto.source_observation_id,
    obtained_at: foto.obtained_at,
  }
}

/**
 * Detalle del género o características de la especie (#353), como
 * private.clean_catalog_note(): limpio, null si queda en blanco; más de 240
 * caracteres, el rechazo 22023 con su motivo.
 */
function notaDeCatalogo(
  valor: unknown,
  motivo: 'characteristics_too_long' | 'details_too_long',
): { texto: string | null } | { error: Respuesta } {
  const texto =
    typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : ''
  const largo = [...texto].length
  if (largo > 240) {
    return {
      error: json(
        {
          code: '22023',
          message: 'texto demasiado largo (simulado)',
          details: JSON.stringify({ reason: motivo, max: 240, length: largo }),
          hint: null,
        },
        400,
      ),
    }
  }
  return { texto: texto === '' ? null : texto }
}

/** Solo las columnas pedidas en `select` (sin embebidos ni alias). */
function columnas(fila: Record<string, unknown>, select: string | null) {
  if (!select || select.trim() === '*') return fila
  return Object.fromEntries(
    select
      .split(',')
      .map((columna) => columna.trim())
      .filter((columna) => columna in fila)
      .map((columna) => [columna, fila[columna]]),
  )
}

interface Identidad {
  usuario: string | null
  rol: string | null
}

interface Archivo {
  tipo: string
  bytes: Buffer
}

/** Una fila de plant_photos. */
export interface FotoDePlanta {
  id: string
  plant_id: string
  user_id: string
  photo_path: string
  thumbnail_path: string
  in_bloom: boolean
  taken_at: string | null
  note: string | null
  position: number
  created_at: string
}

/** Columnas de plant_photos que la API deja cambiar. */
const COLUMNAS_EDITABLES_DE_FOTO = new Set([
  'photo_path',
  'thumbnail_path',
  'in_bloom',
  'taken_at',
  'note',
  'position',
])

const MAXIMO_DE_FOTOS = 6

/**
 * Columnas de plants con la copia de la foto principal: la base las mantiene
 * para las versiones anteriores de la app, pero esta ya no las usa (#186).
 */
const COLUMNAS_DE_FOTO_DE_PLANTS = [
  'photo_path',
  'thumbnail_path',
  'photo_in_bloom',
] as const

const PATRONES_DE_FLOR = [
  'solid',
  'spotted',
  'striped',
  'veined',
  'tessellated',
  'picotee',
  'gradient',
]

/**
 * Las restricciones del color de la flor (#362) que incumple una escritura en
 * plants, o null: sin bicolor en el secundario ni en el labelo, el patrón de
 * la lista y el detalle limpio (sin espacios sobrantes) de hasta 120.
 */
function restriccionDelColor(cuerpo: Partial<Planta>): string | null {
  if (cuerpo.flower_secondary_color === 'bicolor') {
    return 'plants_flower_secondary_color_valid'
  }
  if (cuerpo.flower_lip_color === 'bicolor') {
    return 'plants_flower_lip_color_valid'
  }
  const patron = cuerpo.flower_pattern
  if (typeof patron === 'string' && !PATRONES_DE_FLOR.includes(patron)) {
    return 'plants_flower_pattern_valid'
  }
  const detalle = cuerpo.flower_color_detail
  if (typeof detalle === 'string') {
    if (detalle === '' || detalle !== detalle.trim().replace(/\s+/g, ' ')) {
      return 'plants_flower_color_detail_clean'
    }
    if ([...detalle].length > 120) {
      return 'plants_flower_color_detail_length'
    }
  }
  return null
}

/** ¿Está la ruta dentro de <usuario>/<planta>/ y con un solo nombre de archivo? */
function rutaDeLaPlanta(ruta: unknown, usuario: string, planta: string) {
  const carpeta = `${usuario}/${planta}/`
  return (
    typeof ruta === 'string' &&
    ruta.length <= 1024 &&
    ruta.startsWith(carpeta) &&
    ruta.length > carpeta.length &&
    !ruta.slice(carpeta.length).includes('/')
  )
}

/** Una fila de plant_log_entries. */
export interface RegistroDeBitacora {
  id: string
  plant_id: string
  user_id: string
  type: string
  title: string
  description: string | null
  photo_path: string | null
  thumbnail_path: string | null
  in_bloom: boolean | null
  idempotency_key: string | null
  created_at: string
}

/** Un fallo preparado de la bitácora: antes de aplicar o con la respuesta perdida. */
export interface FalloDeBitacora {
  operacion: 'alta' | 'lista' | 'borrado'
  cuando: 'antes' | 'despues'
  /** Estado HTTP de la respuesta; 503 si no se indica. */
  status?: number
}

/** ¿Está la ruta en <usuario>/<planta>/log/ con un solo nombre de archivo? */
function rutaDeBitacora(ruta: unknown, usuario: string, planta: string) {
  const carpeta = `${usuario}/${planta}/log/`
  return (
    typeof ruta === 'string' &&
    ruta.length <= 1024 &&
    ruta.startsWith(carpeta) &&
    ruta.length > carpeta.length &&
    !ruta.slice(carpeta.length).includes('/')
  )
}

export interface EventoDeProducto {
  name?: string
  [campo: string]: unknown
}

interface Respuesta {
  status: number
  body?: string | Buffer
  headers?: Record<string, string>
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, HEAD, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
}

function json(body: unknown, status = 200, headers = {}): Respuesta {
  return {
    status,
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...headers },
  }
}

const vacia = (status = 204): Respuesta => ({ status })

function errorPostgrest(status: number, code: string, message: string) {
  return json({ code, message, details: null, hint: null }, status)
}

const sinPermiso = () =>
  errorPostgrest(403, '42501', 'permission denied (simulado)')

/** Texto en minúsculas, sin tildes ni puntuación, para comparar nombres. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function identidadDe(cabeceras: Record<string, string>): Identidad {
  const token = /^Bearer (.+)$/i.exec(cabeceras.authorization ?? '')?.[1] ?? ''
  if (!token.startsWith('simulado.')) return { usuario: null, rol: null }
  try {
    const datos = JSON.parse(
      Buffer.from(token.slice('simulado.'.length), 'base64').toString('utf8'),
    ) as { sub?: unknown; app_role?: unknown }
    return {
      usuario: typeof datos.sub === 'string' ? datos.sub : null,
      rol: typeof datos.app_role === 'string' ? datos.app_role : null,
    }
  } catch {
    return { usuario: null, rol: null }
  }
}

/** Filtros de PostgREST de la dirección (columna=eq.valor, in.(…), gt.…). */
function filtrosDe(parametros: URLSearchParams) {
  const reservados = new Set([
    'select',
    'order',
    'limit',
    'offset',
    'on_conflict',
    'columns',
    // Orden y límite de la tabla embebida (la foto principal, #186).
    'plant_photos.order',
    'plant_photos.limit',
  ])
  const filtros: ((fila: Record<string, unknown>) => boolean)[] = []
  for (const [columna, expresion] of parametros) {
    if (reservados.has(columna)) continue
    const [, operador, valor] = /^(\w+)\.(.*)$/.exec(expresion) ?? []
    const texto = (fila: Record<string, unknown>) => String(fila[columna])
    switch (operador) {
      case 'eq':
        filtros.push((fila) => texto(fila) === valor)
        break
      case 'gt':
        filtros.push((fila) => texto(fila) > valor)
        break
      case 'in': {
        const lista = valor.replace(/^\(|\)$/g, '').split(',')
        filtros.push((fila) => lista.includes(texto(fila)))
        break
      }
      default:
        throw new Error(`Filtro sin simular: ${columna}=${expresion}`)
    }
  }
  return (fila: Record<string, unknown>) => filtros.every((f) => f(fila))
}

/** Respuesta de una lectura o escritura según lo que pide la cabecera Accept. */
function filas(
  lista: unknown[],
  cabeceras: Record<string, string>,
  status = 200,
): Respuesta {
  if ((cabeceras.accept ?? '').includes('application/vnd.pgrst.object+json')) {
    if (lista.length !== 1) {
      return errorPostgrest(
        406,
        'PGRST116',
        `JSON object requested, multiple (or no) rows returned (${lista.length})`,
      )
    }
    return json(lista[0], status)
  }
  return json(lista, status)
}

/** Las partes de un cuerpo multipart/form-data. */
function partesMultipart(cuerpo: Buffer, tipo: string) {
  const limite = /boundary=(?:"([^"]+)"|([^;]+))/.exec(tipo)
  const separador = limite?.[1] ?? limite?.[2]
  if (!separador) return []
  const partes: { cabeceras: string; contenido: Buffer }[] = []
  const marca = Buffer.from(`--${separador}`)
  let inicio = cuerpo.indexOf(marca)
  while (inicio !== -1) {
    const siguiente = cuerpo.indexOf(marca, inicio + marca.length)
    if (siguiente === -1) break
    const parte = cuerpo.subarray(inicio + marca.length + 2, siguiente - 2)
    const corte = parte.indexOf('\r\n\r\n')
    if (corte !== -1) {
      partes.push({
        cabeceras: parte.subarray(0, corte).toString('utf8'),
        contenido: parte.subarray(corte + 4),
      })
    }
    inicio = siguiente
  }
  return partes
}

export class SupabaseSimulado {
  readonly datos: Catalogo = catalogoInicial()
  readonly archivos = new Map<string, Archivo>()
  readonly perfiles = new Set<string>()
  /** Las columnas públicas de cada perfil (#371); sin entrada, privada. */
  readonly perfilesPublicos = new Map<string, PerfilPublico>()
  /** Las columnas de moderación de cada perfil (#377); sin entrada, ninguna. */
  readonly moderacionDePerfiles = new Map<string, ModeracionDePerfil>()
  /** La lista de palabras no permitidas (#377). */
  palabras: PalabraNoPermitida[] = [
    {
      word: 'idiota',
      whole_word: true,
      created_at: '2026-12-04T10:00:00.000Z',
      created_by: null,
    },
    {
      word: 'estupido',
      whole_word: false,
      created_at: '2026-12-04T10:00:00.000Z',
      created_by: null,
    },
  ]
  /** El registro de moderación (#377), en el orden en que se escribió. */
  readonly registroDeModeracion: RegistroDeModeracion[] = []
  readonly eventos: EventoDeProducto[] = []
  /** Filas de plant_photos. */
  fotos: FotoDePlanta[] = []
  /** Filas de plant_log_entries (#267). */
  registros: RegistroDeBitacora[] = []
  /** Fallos preparados de la bitácora; cada uno se usa una vez. */
  readonly fallosDeBitacora: FalloDeBitacora[] = []
  /** Peticiones que no se supo responder (la prueba falla si hay alguna). */
  readonly sinSimular: string[] = []
  /**
   * Llamadas a las funciones del catálogo público (#232), con si llevaban el
   * token de una sesión: la app las hace siempre sin él.
   */
  readonly llamadasPublicas: { funcion: string; conToken: boolean }[] = []
  /** Fotos de referencia retiradas con retire_species_photo (#234). */
  readonly fotosRetiradas: {
    species_id: string
    source_photo_id: string
    reason: string
  }[] = []
  /** Descargas de imágenes del bucket público species-photos (#234). */
  readonly descargasDeReferencia: string[] = []
  /** Subidas cuyo archivo no se pudo leer del cuerpo (se guardó uno de muestra). */
  subidasSinCuerpo = 0
  private reloj = Date.parse('2026-11-21T15:00:00.000Z')
  /** Último número de identificador por usuario y prefijo (#264). */
  private readonly contadoresDeCodigo = new Map<string, number>()

  /**
   * Hace pública la colección de `usuario` (crea su perfil si no lo tenía),
   * como si la hubiera activado desde su cuenta.
   */
  publicar(
    usuario: string,
    nombre: string,
    direccion: string,
    desde = '2026-12-01T15:00:00.000Z',
  ): void {
    this.perfiles.add(usuario)
    this.perfilesPublicos.set(usuario, {
      public_name: nombre,
      public_slug: direccion,
      public_since: desde,
    })
  }

  /** Las columnas públicas del perfil de `usuario`. */
  perfilPublicoDe(usuario: string): PerfilPublico {
    return this.perfilesPublicos.get(usuario) ?? PERFIL_PRIVADO
  }

  /** Las columnas de moderación del perfil de `usuario` (#377). */
  moderacionDe(usuario: string): ModeracionDePerfil {
    return this.moderacionDePerfiles.get(usuario) ?? SIN_MODERACION
  }

  /** Retira la colección de `usuario` como lo haría un administrador. */
  retirar(usuario: string, motivo: string): void {
    this.perfiles.add(usuario)
    this.perfilesPublicos.set(usuario, {
      ...this.perfilPublicoDe(usuario),
      public_since: null,
    })
    this.moderacionDePerfiles.set(usuario, {
      ...this.moderacionDe(usuario),
      public_blocked_at: '2026-12-04T12:00:00.000Z',
      public_blocked_reason: motivo,
    })
  }

  /** Pide a `usuario` que cambie su nombre o su dirección (los borra). */
  pedirCambio(
    usuario: string,
    campo: 'name' | 'slug' | 'both',
    motivo: string,
  ): void {
    const perfil = this.perfilPublicoDe(usuario)
    this.perfiles.add(usuario)
    this.perfilesPublicos.set(usuario, {
      public_name: campo === 'slug' ? perfil.public_name : null,
      public_slug: campo === 'name' ? perfil.public_slug : null,
      public_since: null,
    })
    this.moderacionDePerfiles.set(usuario, {
      ...this.moderacionDe(usuario),
      public_rename_field: campo,
      public_rename_reason: motivo,
      public_rename_requested_at: '2026-12-04T12:00:00.000Z',
    })
  }

  /** Oculta una planta de lo público como lo haría un administrador. */
  ocultar(plantaId: string, motivo: string): void {
    const planta = this.datos.plantas.find((p) => p.id === plantaId)
    if (!planta) throw new Error(`No existe la planta ${plantaId}`)
    planta.public_hidden_at = '2026-12-04T12:00:00.000Z'
    planta.public_hidden_reason = motivo
  }

  /** Si un texto tiene una palabra de la lista (private.has_blocked_word). */
  tienePalabraNoPermitida(texto: string | null): boolean {
    if (texto === null) return false
    const partes = texto.split(/[^\p{L}\p{N}]+/u).map(palabraNormalizada)
    const entero = palabraNormalizada(texto)
    return this.palabras.some((palabra) =>
      palabra.whole_word
        ? partes.includes(palabra.word) || entero === palabra.word
        : entero.includes(palabra.word),
    )
  }

  /** Plantas de una persona, para comprobar lo que guardó la app. */
  plantasDe(usuario: string): Planta[] {
    this.asignarCodigos()
    return this.datos.plantas.filter((planta) => planta.user_id === usuario)
  }

  /** Fotos de una planta en orden (la principal primero). */
  fotosDe(plantaId: string): FotoDePlanta[] {
    this.copiarFotosAntiguas()
    return this.fotos
      .filter((foto) => foto.plant_id === plantaId)
      .sort((a, b) => a.position - b.position)
  }

  /** Registros de una planta, del más reciente al más antiguo. */
  registrosDe(plantaId: string): RegistroDeBitacora[] {
    return this.registros
      .filter((registro) => registro.plant_id === plantaId)
      .sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
      )
  }

  async responder(route: Route): Promise<void> {
    const request = route.request()
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS })
      return
    }
    let respuesta: Respuesta
    try {
      respuesta = await this.atender(request)
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error)
      this.sinSimular.push(`${request.method()} ${request.url()} (${detalle})`)
      respuesta = json({ message: detalle }, 501)
    }
    await route.fulfill({
      status: respuesta.status,
      body: respuesta.body,
      headers: { ...CORS, ...respuesta.headers },
    })
  }

  private ahora(): string {
    this.reloj += 1000
    return new Date(this.reloj).toISOString()
  }

  private async atender(request: Request): Promise<Respuesta> {
    const url = new URL(request.url())
    const metodo = request.method()
    const cabeceras = await request.allHeaders()
    const yo = identidadDe(cabeceras)
    const ruta = url.pathname
    this.copiarFotosAntiguas()
    this.asignarCodigos()

    if (ruta.startsWith('/rest/v1/rpc/')) {
      const argumentos = (request.postDataJSON() ?? {}) as Record<
        string,
        unknown
      >
      return this.rpc(ruta.slice('/rest/v1/rpc/'.length), argumentos, yo)
    }
    if (ruta.startsWith('/rest/v1/')) {
      return this.tabla(
        ruta.slice('/rest/v1/'.length),
        metodo,
        url.searchParams,
        cabeceras,
        request,
        yo,
      )
    }
    if (ruta.startsWith('/storage/v1/')) {
      return this.storage(
        ruta.slice('/storage/v1/'.length),
        metodo,
        request,
        yo,
      )
    }
    throw new Error('ruta desconocida')
  }

  // Tablas ----------------------------------------------------------------------

  /**
   * La fila de plants como la devuelve PostgREST con el select de la app.
   * Las fotos van embebidas de plant_photos (#186), en el orden y con el
   * límite que pida la dirección (plant_photos.order=position.asc y
   * plant_photos.limit=1: la principal).
   */
  private filaDePlanta(planta: Planta, parametros: URLSearchParams) {
    const especie = this.datos.especies.find((e) => e.id === planta.species_id)
    const genero = this.datos.generos.find((g) => g.id === planta.genus_id)
    if (!genero) throw new Error(`planta sin género: ${planta.id}`)
    const select = parametros.get('select') ?? ''
    // Las columnas de primer nivel: lo que queda fuera de los paréntesis.
    const columnasPedidas = select
      .replace(/\([^)]*\)/g, '()')
      .split(',')
      .map((columna) => columna.trim())
    for (const antigua of COLUMNAS_DE_FOTO_DE_PLANTS) {
      if (columnasPedidas.includes(antigua)) {
        throw new Error(`la app ya no lee plants.${antigua} (#186)`)
      }
    }
    const orden = parametros.get('plant_photos.order')
    if (orden !== null && orden !== 'position.asc') {
      throw new Error(`orden de plant_photos sin simular: ${orden}`)
    }
    const limite = parametros.get('plant_photos.limit')
    const fotos = this.fotos
      .filter((foto) => foto.plant_id === planta.id)
      .sort((a, b) => a.position - b.position)
      .slice(0, limite === null ? undefined : Number(limite))
      .map(({ photo_path, thumbnail_path, in_bloom, position }) => ({
        photo_path,
        thumbnail_path,
        in_bloom,
        position,
      }))
    return {
      id: planta.id,
      entered_name: planta.entered_name,
      type: planta.type,
      validation: planta.validation,
      status: planta.status,
      acquired_on: planta.acquired_on,
      origin: planta.origin,
      location: planta.location,
      nickname: planta.nickname,
      flower_color: planta.flower_color,
      flower_secondary_color: planta.flower_secondary_color ?? null,
      flower_lip_color: planta.flower_lip_color ?? null,
      flower_pattern: planta.flower_pattern ?? null,
      flower_color_detail: planta.flower_color_detail ?? null,
      ...(/\bplant_photos\s*\(/.test(select) && { plant_photos: fotos }),
      // Campo calculado photo_count (#184): las filas de plant_photos.
      photo_count: this.fotos.filter((foto) => foto.plant_id === planta.id)
        .length,
      created_at: planta.created_at,
      updated_at: planta.updated_at,
      code: planta.code ?? null,
      notes: planta.notes ?? null,
      public_hidden_reason: planta.public_hidden_reason ?? null,
      species: especie
        ? {
            id: especie.id,
            scientific_name: especie.scientific_name,
            type: especie.type,
            status: especie.status,
            characteristics: especie.characteristics ?? null,
          }
        : null,
      genus: {
        id: genero.id,
        name: genero.name,
        details: genero.details ?? null,
      },
    }
  }

  /**
   * Como el disparador tag_code y el relleno de la migración (#264): cada
   * planta sin identificador recibe las tres letras de su género (sin tildes
   * ni «×», completadas con X) y el siguiente número de su dueño con ese
   * prefijo, por orden de alta. Los números no se reutilizan.
   */
  private asignarCodigos() {
    const sinCodigo = this.datos.plantas
      .filter((planta) => planta.code === undefined)
      .sort(
        (a, b) =>
          a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
      )
    for (const planta of sinCodigo) {
      const genero = this.datos.generos.find((g) => g.id === planta.genus_id)
      const prefijo = (genero?.name ?? '')
        .normalize('NFD')
        .toLowerCase()
        .replace(/[^a-z]/g, '')
        .slice(0, 3)
        .padEnd(3, 'x')
        .toUpperCase()
      const clave = `${planta.user_id}/${prefijo}`
      const numero = (this.contadoresDeCodigo.get(clave) ?? 0) + 1
      this.contadoresDeCodigo.set(clave, numero)
      planta.code = `${prefijo}-${String(numero).padStart(3, '0')}`
    }
  }

  /** Lo que hace el disparador de plants al insertar o cambiar la especie. */
  private aplicarEspecie(planta: Planta, cambioDeEspecie: boolean) {
    const especie = this.datos.especies.find((e) => e.id === planta.species_id)
    if (especie) {
      planta.genus_id = especie.genus_id
      planta.type = especie.type
      planta.validation = 'validated'
    } else if (cambioDeEspecie) {
      planta.species_id = null
      planta.validation = 'pending'
    }
  }

  private tabla(
    tabla: string,
    metodo: string,
    parametros: URLSearchParams,
    cabeceras: Record<string, string>,
    request: Request,
    yo: Identidad,
  ): Respuesta {
    const coincide = filtrosDe(parametros)
    switch (`${metodo} ${tabla}`) {
      case 'POST profiles': {
        if (yo.usuario === null) return sinPermiso()
        this.perfiles.add(yo.usuario)
        return vacia(201)
      }
      case 'GET profiles':
      case 'PATCH profiles':
        return this.perfilPropio(
          metodo,
          coincide,
          parametros,
          cabeceras,
          request,
          yo,
        )
      case 'GET genera': {
        const select = parametros.get('select') ?? ''
        return filas(
          this.datos.generos
            .filter((g) => coincide(g as unknown as Record<string, unknown>))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((g) =>
              select.includes('genus_abbreviations')
                ? {
                    id: g.id,
                    name: g.name,
                    is_quick_access: g.is_quick_access,
                    details: g.details ?? null,
                    genus_abbreviations: g.abreviaturas.map((a, i) => ({
                      id: `${g.id}-${i}`,
                      abbreviation: a,
                    })),
                  }
                : { id: g.id, name: g.name },
            ),
          cabeceras,
        )
      }
      case 'GET species_names':
        return filas(
          this.datos.nombres
            .filter((n) => coincide(n as unknown as Record<string, unknown>))
            .map(({ id, species_id, name, type }) => ({
              id,
              species_id,
              name,
              type,
            })),
          cabeceras,
        )
      case 'GET genus_abbreviations':
        return filas(
          this.datos.generos
            .flatMap((g) =>
              g.abreviaturas.map((abbreviation, i) => ({
                id: `${g.id}-${i}`,
                genus_id: g.id,
                abbreviation,
              })),
            )
            .filter((a) => coincide(a)),
          cabeceras,
        )
      case 'GET species':
        return filas(
          this.datos.especies
            .filter((e) => coincide(e as unknown as Record<string, unknown>))
            .map((e) => this.detalleDeEspecie(e)),
          cabeceras,
        )
      case 'HEAD species': {
        const total = this.datos.especies.filter((e) =>
          coincide(e as unknown as Record<string, unknown>),
        ).length
        return { status: 200, headers: { 'content-range': `*/${total}` } }
      }
      case 'GET species_photos':
        // Con sesión, lectura pública como el resto del catálogo; sin ella,
        // nada (anon solo llega por las funciones públicas).
        if (yo.usuario === null) return sinPermiso()
        return filas(
          this.datos.fotosDeReferencia
            .filter((f) => coincide(f as unknown as Record<string, unknown>))
            .map((f) =>
              columnas(
                f as unknown as Record<string, unknown>,
                parametros.get('select'),
              ),
            ),
          cabeceras,
        )
      case 'GET plants':
      case 'PATCH plants':
      case 'DELETE plants':
      case 'POST plants':
        return this.plantas(
          metodo,
          coincide,
          parametros,
          cabeceras,
          request,
          yo,
        )
      case 'GET plant_photos':
      case 'POST plant_photos':
      case 'PATCH plant_photos':
      case 'DELETE plant_photos':
        return this.fotosDePlantas(metodo, coincide, cabeceras, request, yo)
      case 'DELETE plant_log_entries':
        return this.borrarRegistros(coincide, cabeceras, yo)
      default:
        throw new Error('tabla sin simular')
    }
  }

  /** La foto de referencia de una especie, si tiene. */
  private fotoDe(especieId: string): FotoDeReferencia | undefined {
    return this.datos.fotosDeReferencia.find((f) => f.species_id === especieId)
  }

  private detalleDeEspecie(especie: Especie) {
    const genero = this.datos.generos.find((g) => g.id === especie.genus_id)
    const foto = this.fotoDe(especie.id)
    return {
      ...especie,
      characteristics: especie.characteristics ?? null,
      // Embebida en el detalle del backoffice: uno a uno, objeto o null.
      species_photos: foto ?? null,
      genera: { name: genero?.name ?? '' },
      species_names: this.datos.nombres
        .filter((n) => n.species_id === especie.id)
        .map(({ id, name, type, language }) => ({ id, name, type, language })),
    }
  }

  /**
   * El perfil propio (#371): leer las columnas públicas y cambiarlas, con
   * "Cada usuario lee/actualiza su perfil", los permisos por columna, el
   * disparador clean_public_profile y las restricciones de la tabla.
   */
  private perfilPropio(
    metodo: string,
    coincide: (fila: Record<string, unknown>) => boolean,
    parametros: URLSearchParams,
    cabeceras: Record<string, string>,
    request: Request,
    yo: Identidad,
  ): Respuesta {
    if (yo.usuario === null) return sinPermiso()
    const usuario = yo.usuario
    const fila = () => ({
      id: usuario,
      ...this.perfilPublicoDe(usuario),
      ...this.moderacionDe(usuario),
    })
    const mio = this.perfiles.has(usuario) && coincide(fila())
    const select = parametros.get('select')
    if (metodo === 'GET') {
      return filas(mio ? [columnas(fila(), select)] : [], cabeceras)
    }
    const cambios = (request.postDataJSON() ?? {}) as Record<string, unknown>
    if (
      Object.keys(cambios).some(
        (columna) => !COLUMNAS_EDITABLES_DE_PERFIL.has(columna),
      )
    ) {
      return errorPostgrest(
        403,
        '42501',
        'permission denied for table profiles (simulado)',
      )
    }
    if (!mio) return filas([], cabeceras)
    const antes = this.perfilPublicoDe(usuario)
    const texto = (valor: unknown) => (typeof valor === 'string' ? valor : null)
    const nombre =
      'public_name' in cambios
        ? texto(cambios.public_name)?.trim().replace(/\s+/g, ' ') || null
        : antes.public_name
    const direccion =
      'public_slug' in cambios
        ? texto(cambios.public_slug)?.trim().toLowerCase() || null
        : antes.public_slug
    const pedida =
      'public_since' in cambios ? cambios.public_since : antes.public_since
    const desde =
      pedida === null || pedida === undefined
        ? null
        : (antes.public_since ?? this.ahora())
    const rechazo = (status: number, codigo: string, restriccion: string) =>
      errorPostgrest(
        status,
        codigo,
        codigo === '23505'
          ? `duplicate key value violates unique constraint "${restriccion}"`
          : `new row for relation "profiles" violates check constraint "${restriccion}"`,
      )
    if (
      nombre !== null &&
      ([...nombre].length < 2 ||
        [...nombre].length > 40 ||
        !/[\p{L}\p{N}]/u.test(nombre))
    ) {
      return rechazo(400, '23514', 'profiles_public_name_valid')
    }
    const problema = problemaDeDireccion(direccion)
    if (problema === 'invalid') {
      return rechazo(400, '23514', 'profiles_public_slug_format')
    }
    if (problema === 'reserved') {
      return rechazo(400, '23514', 'profiles_public_slug_not_reserved')
    }
    if (
      direccion !== null &&
      [...this.perfilesPublicos].some(
        ([otro, perfil]) =>
          otro !== usuario && perfil.public_slug === direccion,
      )
    ) {
      return rechazo(409, '23505', 'profiles_public_slug_key')
    }
    if (desde !== null && (nombre === null || direccion === null)) {
      return rechazo(400, '23514', 'profiles_public_requires_name_and_slug')
    }
    const moderacion = this.moderacionDe(usuario)
    if (desde !== null && moderacion.public_blocked_at !== null) {
      return rechazo(400, '23514', 'profiles_public_not_blocked')
    }
    // moderate_public_profile (#377): al cambiarlos o al activar la colección.
    const activa = desde !== null && antes.public_since === null
    if (
      (nombre !== antes.public_name || activa) &&
      this.tienePalabraNoPermitida(nombre)
    ) {
      return rechazo(400, '23514', 'profiles_public_name_allowed')
    }
    if (
      (direccion !== antes.public_slug || activa) &&
      this.tienePalabraNoPermitida(direccion)
    ) {
      return rechazo(400, '23514', 'profiles_public_slug_allowed')
    }
    if (activa && moderacion.public_rename_field !== null) {
      this.moderacionDePerfiles.set(usuario, {
        ...moderacion,
        public_rename_field: null,
        public_rename_reason: null,
        public_rename_requested_at: null,
      })
    }
    this.perfilesPublicos.set(usuario, {
      public_name: nombre,
      public_slug: direccion,
      public_since: desde,
    })
    return filas([columnas(fila(), select)], cabeceras)
  }

  private plantas(
    metodo: string,
    coincide: (fila: Record<string, unknown>) => boolean,
    parametros: URLSearchParams,
    cabeceras: Record<string, string>,
    request: Request,
    yo: Identidad,
  ): Respuesta {
    // RLS: cada persona solo ve y toca sus plantas; sin sesión, nada.
    const mias = this.datos.plantas.filter(
      (p) =>
        yo.usuario !== null &&
        p.user_id === yo.usuario &&
        coincide(p as unknown as Record<string, unknown>),
    )
    if (metodo === 'GET') {
      return filas(
        mias
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((p) => this.filaDePlanta(p, parametros)),
        cabeceras,
      )
    }
    if (yo.usuario === null) {
      return errorPostgrest(401, 'PGRST301', 'JWT required (simulado)')
    }
    const cuerpo = (request.postDataJSON() ?? {}) as Partial<Planta>
    for (const antigua of COLUMNAS_DE_FOTO_DE_PLANTS) {
      if (antigua in cuerpo) {
        throw new Error(`la app ya no escribe plants.${antigua} (#186)`)
      }
    }
    const colorInvalido = restriccionDelColor(cuerpo)
    if ((metodo === 'POST' || metodo === 'PATCH') && colorInvalido) {
      return errorPostgrest(
        400,
        '23514',
        `violates check constraint "${colorInvalido}" (simulado)`,
      )
    }
    if (metodo === 'POST') {
      if (this.datos.plantas.some((p) => p.id === cuerpo.id)) {
        return errorPostgrest(
          409,
          '23505',
          'duplicate key value violates unique constraint "plants_pkey"',
        )
      }
      const momento = this.ahora()
      const nueva: Planta = {
        id: String(cuerpo.id),
        user_id: yo.usuario,
        entered_name: String(cuerpo.entered_name),
        species_id: cuerpo.species_id ?? null,
        genus_id: String(cuerpo.genus_id),
        type: cuerpo.type ?? 'unknown',
        validation: 'pending',
        status: 'active',
        acquired_on: String(cuerpo.acquired_on),
        origin: cuerpo.origin ?? null,
        location: cuerpo.location ?? null,
        nickname: cuerpo.nickname ?? null,
        flower_color: cuerpo.flower_color ?? null,
        flower_secondary_color: cuerpo.flower_secondary_color ?? null,
        flower_lip_color: cuerpo.flower_lip_color ?? null,
        flower_pattern: cuerpo.flower_pattern ?? null,
        flower_color_detail: cuerpo.flower_color_detail ?? null,
        photo_in_bloom: false,
        photo_path: null,
        thumbnail_path: null,
        created_at: momento,
        updated_at: momento,
        notes: cuerpo.notes ?? null,
      }
      this.aplicarEspecie(nueva, false)
      this.datos.plantas.push(nueva)
      this.asignarCodigos()
      return filas([this.filaDePlanta(nueva, parametros)], cabeceras, 201)
    }
    if (metodo === 'PATCH') {
      const cambios = cuerpo
      // El identificador no se escribe por la API (#264).
      if ('code' in cambios) {
        return errorPostgrest(
          403,
          '42501',
          'permission denied for table plants (simulado)',
        )
      }
      // plants_notes_valid: null, o con algo más que espacios y hasta 2000.
      if (
        typeof cambios.notes === 'string' &&
        (!/\S/.test(cambios.notes) || [...cambios.notes].length > 2000)
      ) {
        return errorPostgrest(
          400,
          '23514',
          'violates check constraint "plants_notes_valid" (simulado)',
        )
      }
      const cambiaRutas = 'photo_path' in cambios || 'thumbnail_path' in cambios
      for (const planta of mias) {
        const despues = { ...planta, ...cambios }
        const sinFoto = despues.photo_path === null
        const sinMiniatura = despues.thumbnail_path === null
        if (cambiaRutas && sinFoto !== sinMiniatura) {
          return errorPostgrest(
            400,
            '23514',
            'violates check constraint "plants_photo_paths_together" (simulado)',
          )
        }
      }
      for (const planta of mias) {
        const antes = { ...planta }
        Object.assign(planta, cambios, { updated_at: this.ahora() })
        this.aplicarEspecie(planta, 'species_id' in cambios)
        this.reflejarFotoEnLaGaleria(planta, antes)
      }
      return filas(
        mias.map((p) => this.filaDePlanta(p, parametros)),
        cabeceras,
      )
    }
    // DELETE: con la planta se van sus fotos (on delete cascade).
    this.datos.plantas = this.datos.plantas.filter((p) => !mias.includes(p))
    this.fotos = this.fotos.filter(
      (foto) => !mias.some((planta) => planta.id === foto.plant_id),
    )
    // Y sus registros de bitácora (#267).
    this.registros = this.registros.filter(
      (registro) => !mias.some((planta) => planta.id === registro.plant_id),
    )
    return filas(
      mias.map((p) => ({ id: p.id })),
      cabeceras,
    )
  }

  // Fotos de las plantas (plant_photos) ------------------------------------------

  /**
   * Como private.copy_legacy_plant_photos(): una planta con foto y sin filas
   * de fotos pasa a tener su principal en la posición 0. Cubre las pruebas que
   * ponen la foto directamente en `datos.plantas`.
   */
  private copiarFotosAntiguas() {
    for (const planta of this.datos.plantas) {
      if (
        rutaDeLaPlanta(planta.photo_path, planta.user_id, planta.id) &&
        rutaDeLaPlanta(planta.thumbnail_path, planta.user_id, planta.id) &&
        !this.fotos.some((foto) => foto.plant_id === planta.id)
      ) {
        this.fotos.push({
          id: crypto.randomUUID(),
          plant_id: planta.id,
          user_id: planta.user_id,
          photo_path: String(planta.photo_path),
          thumbnail_path: String(planta.thumbnail_path),
          in_bloom: planta.photo_in_bloom,
          taken_at: null,
          note: null,
          position: 0,
          created_at: planta.created_at,
        })
      }
    }
  }

  /** Disparador sync_plant: la principal (position más baja) pasa a plants. */
  private copiarPrincipal(plantaId: string) {
    const planta = this.datos.plantas.find((p) => p.id === plantaId)
    if (!planta) return
    const [principal] = this.fotos
      .filter((foto) => foto.plant_id === plantaId)
      .sort((a, b) => a.position - b.position)
    const foto = principal?.photo_path ?? null
    const miniatura = principal?.thumbnail_path ?? null
    const enFloracion = principal?.in_bloom ?? false
    if (
      planta.photo_path !== foto ||
      planta.thumbnail_path !== miniatura ||
      planta.photo_in_bloom !== enFloracion
    ) {
      planta.photo_path = foto
      planta.thumbnail_path = miniatura
      planta.photo_in_bloom = enFloracion
      planta.updated_at = this.ahora()
    }
  }

  /**
   * Lo que hace la base cuando la app de una foto escribe en plants: poner la
   * foto crea la principal; sustituirla cambia sus rutas (y su fecha y su nota
   * vuelven a null); cambiar photo_in_bloom lo cambia en la principal; quitarla
   * borra solo la principal y la siguiente pasa a la planta.
   */
  private reflejarFotoEnLaGaleria(planta: Planta, antes: Planta) {
    const mismas =
      planta.photo_path === antes.photo_path &&
      planta.thumbnail_path === antes.thumbnail_path
    if (mismas && planta.photo_in_bloom === antes.photo_in_bloom) return
    const deLaPlanta = () =>
      this.fotos
        .filter((foto) => foto.plant_id === planta.id)
        .sort((a, b) => a.position - b.position)
    const [principal] = deLaPlanta()

    if (planta.photo_path === null && planta.thumbnail_path === null) {
      if (antes.photo_path === null && antes.thumbnail_path === null) return
      if (principal) this.fotos = this.fotos.filter((f) => f !== principal)
      const [siguiente] = deLaPlanta()
      if (siguiente) {
        planta.photo_path = siguiente.photo_path
        planta.thumbnail_path = siguiente.thumbnail_path
        planta.photo_in_bloom = siguiente.in_bloom
      }
      return
    }
    if (planta.photo_path === null || planta.thumbnail_path === null) return
    if (!principal) {
      this.fotos.push({
        id: crypto.randomUUID(),
        plant_id: planta.id,
        user_id: planta.user_id,
        photo_path: planta.photo_path,
        thumbnail_path: planta.thumbnail_path,
        in_bloom: planta.photo_in_bloom,
        taken_at: null,
        note: null,
        position: 0,
        created_at: this.ahora(),
      })
    } else if (!mismas) {
      Object.assign(principal, {
        photo_path: planta.photo_path,
        thumbnail_path: planta.thumbnail_path,
        in_bloom: planta.photo_in_bloom,
        taken_at: null,
        note: null,
      })
    } else {
      principal.in_bloom = planta.photo_in_bloom
    }
  }

  /** Posiciones de 0 a 5 y sin repetir en ninguna planta. */
  private posicionesValidas(fotos: FotoDePlanta[]): Respuesta | null {
    const vistas = new Set<string>()
    for (const foto of fotos) {
      if (
        !Number.isInteger(foto.position) ||
        foto.position < 0 ||
        foto.position >= MAXIMO_DE_FOTOS
      ) {
        return errorPostgrest(
          400,
          '23514',
          'violates check constraint "plant_photos_position_range" (simulado)',
        )
      }
      const clave = `${foto.plant_id}:${foto.position}`
      if (vistas.has(clave)) {
        return errorPostgrest(
          409,
          '23505',
          'duplicate key value violates unique constraint "plant_photos_plant_id_position_key" (simulado)',
        )
      }
      vistas.add(clave)
    }
    return null
  }

  private fotosDePlantas(
    metodo: string,
    coincide: (fila: Record<string, unknown>) => boolean,
    cabeceras: Record<string, string>,
    request: Request,
    yo: Identidad,
  ): Respuesta {
    // RLS: cada persona solo sus fotos; sin sesión, nada.
    const mias = this.fotos
      .filter(
        (foto) =>
          yo.usuario !== null &&
          foto.user_id === yo.usuario &&
          coincide(foto as unknown as Record<string, unknown>),
      )
      .sort(
        (a, b) =>
          a.plant_id.localeCompare(b.plant_id) || a.position - b.position,
      )
    const conRepresentacion = (cabeceras.prefer ?? '').includes(
      'return=representation',
    )
    if (metodo === 'GET') return filas(mias, cabeceras)
    if (yo.usuario === null) {
      return errorPostgrest(401, 'PGRST301', 'JWT required (simulado)')
    }
    const usuario = yo.usuario

    if (metodo === 'POST') {
      const cuerpo = request.postDataJSON() as
        Partial<FotoDePlanta> | Partial<FotoDePlanta>[]
      const nuevas: FotoDePlanta[] = []
      for (const fila of Array.isArray(cuerpo) ? cuerpo : [cuerpo]) {
        const dueno = fila.user_id ?? usuario
        if (dueno !== usuario) {
          return errorPostgrest(
            403,
            '42501',
            'new row violates row-level security policy for table "plant_photos" (simulado)',
          )
        }
        const planta = this.datos.plantas.find((p) => p.id === fila.plant_id)
        if (!planta) {
          return errorPostgrest(
            409,
            '23503',
            'violates foreign key constraint "plant_photos_plant_id_fkey" (simulado)',
          )
        }
        if (planta.user_id !== dueno) {
          return errorPostgrest(
            400,
            '23514',
            'el dueño de la foto tiene que ser el de la planta (simulado)',
          )
        }
        if (
          !rutaDeLaPlanta(fila.photo_path, dueno, planta.id) ||
          !rutaDeLaPlanta(fila.thumbnail_path, dueno, planta.id)
        ) {
          return errorPostgrest(
            400,
            '23514',
            'violates check constraint "plant_photos_photo_path_valid" (simulado)',
          )
        }
        nuevas.push({
          id: fila.id ?? crypto.randomUUID(),
          plant_id: planta.id,
          user_id: dueno,
          photo_path: String(fila.photo_path),
          thumbnail_path: String(fila.thumbnail_path),
          in_bloom: fila.in_bloom ?? false,
          taken_at: fila.taken_at ?? null,
          note: fila.note ?? null,
          position: Number(fila.position),
          created_at: this.ahora(),
        })
      }
      const error = this.posicionesValidas([...this.fotos, ...nuevas])
      if (error) return error
      this.fotos.push(...nuevas)
      for (const plantaId of new Set(nuevas.map((foto) => foto.plant_id))) {
        this.copiarPrincipal(plantaId)
      }
      return conRepresentacion ? filas(nuevas, cabeceras, 201) : vacia(201)
    }

    if (metodo === 'PATCH') {
      const cambios = request.postDataJSON() as Record<string, unknown>
      const prohibida = Object.keys(cambios).find(
        (columna) => !COLUMNAS_EDITABLES_DE_FOTO.has(columna),
      )
      if (prohibida) {
        return errorPostgrest(
          403,
          '42501',
          `permission denied for column ${prohibida} of table plant_photos (simulado)`,
        )
      }
      const cambiadas = mias.map((foto) => ({ ...foto, ...cambios }))
      for (const foto of cambiadas) {
        // plant_photos_note_valid y plant_photos_taken_at_not_future.
        const notaMala =
          foto.note !== null &&
          (foto.note.trim() === '' || [...foto.note].length > 500)
        const manana = new Date(Date.now() + 2 * 86_400_000)
          .toISOString()
          .slice(0, 10)
        if (notaMala || (foto.taken_at !== null && foto.taken_at > manana)) {
          return errorPostgrest(
            400,
            '23514',
            'violates check constraint "plant_photos_note_valid" (simulado)',
          )
        }
        if (
          !rutaDeLaPlanta(foto.photo_path, foto.user_id, foto.plant_id) ||
          !rutaDeLaPlanta(foto.thumbnail_path, foto.user_id, foto.plant_id)
        ) {
          return errorPostgrest(
            400,
            '23514',
            'violates check constraint "plant_photos_photo_path_valid" (simulado)',
          )
        }
      }
      // La unicidad se comprueba al final de la sentencia (deferrable).
      const error = this.posicionesValidas([
        ...this.fotos.filter((foto) => !mias.includes(foto)),
        ...cambiadas,
      ])
      if (error) return error
      mias.forEach((foto, indice) => Object.assign(foto, cambiadas[indice]))
      for (const plantaId of new Set(mias.map((foto) => foto.plant_id))) {
        this.copiarPrincipal(plantaId)
      }
      return conRepresentacion ? filas(mias, cabeceras) : vacia()
    }

    // DELETE
    this.fotos = this.fotos.filter((foto) => !mias.includes(foto))
    for (const plantaId of new Set(mias.map((foto) => foto.plant_id))) {
      this.copiarPrincipal(plantaId)
    }
    return conRepresentacion ? filas(mias, cabeceras) : vacia()
  }

  /**
   * La función propuesta en el #183 (aún sin migración): pone las fotos de la
   * planta en el orden de photo_ids, en una sola sentencia (la unicidad de la
   * posición se comprueba al final). Si la lista no es exactamente la de las
   * fotos de la planta, 22023 y no cambia nada.
   */
  private reordenarFotos(argumentos: Record<string, unknown>, yo: Identidad) {
    if (yo.usuario === null) {
      return errorPostgrest(401, 'PGRST301', 'JWT required (simulado)')
    }
    const plantaId = String(argumentos.target_plant_id)
    const ids = Array.isArray(argumentos.photo_ids)
      ? argumentos.photo_ids.map(String)
      : []
    const deLaPlanta = this.fotosDe(plantaId).filter(
      (foto) => foto.user_id === yo.usuario,
    )
    if (
      new Set(ids).size !== ids.length ||
      ids.length !== deLaPlanta.length ||
      deLaPlanta.some((foto) => !ids.includes(foto.id))
    ) {
      return errorPostgrest(
        400,
        '22023',
        'las fotos no son las de la planta (simulado)',
      )
    }
    for (const foto of deLaPlanta) foto.position = ids.indexOf(foto.id)
    this.copiarPrincipal(plantaId)
    return json(this.fotosDe(plantaId))
  }

  // Funciones (RPC) ---------------------------------------------------------------

  private buscarEspecies(consulta: string) {
    const texto = normalizar(consulta)
    const resultados: {
      especie: Especie
      nombre: string
      tipo: 'scientific' | 'synonym' | 'common'
    }[] = []
    for (const especie of this.datos.especies) {
      const genero = this.datos.generos.find((g) => g.id === especie.genus_id)
      const epiteto = especie.scientific_name.split(' ').slice(1).join(' ')
      const candidatos: [string, 'scientific' | 'synonym' | 'common'][] = [
        [especie.scientific_name, 'scientific'],
        ...(genero?.abreviaturas ?? []).map((a): [string, 'scientific'] => [
          `${a} ${epiteto}`,
          'scientific',
        ]),
        ...this.datos.nombres
          .filter((n) => n.species_id === especie.id)
          .map((n): [string, 'synonym' | 'common'] => [n.name, n.type]),
      ]
      const encontrado = candidatos.find(([nombre]) =>
        normalizar(nombre).includes(texto),
      )
      if (encontrado) {
        const [nombre, tipo] = encontrado
        resultados.push({
          especie,
          nombre: tipo === 'scientific' ? especie.scientific_name : nombre,
          tipo,
        })
      }
    }
    return resultados.sort((a, b) =>
      a.especie.scientific_name.localeCompare(b.especie.scientific_name),
    )
  }

  private filaDeCatalogo(especie: Especie) {
    const genero = this.datos.generos.find((g) => g.id === especie.genus_id)
    const nombres = this.datos.nombres.filter(
      (n) => n.species_id === especie.id,
    )
    return {
      id: especie.id,
      scientific_name: especie.scientific_name,
      genus_id: especie.genus_id,
      genus_name: genero?.name ?? '',
      type: especie.type,
      status: especie.status,
      source: especie.source,
      source_ref: especie.source_ref,
      synonym_count: nombres.filter((n) => n.type === 'synonym').length,
      common_name_count: nombres.filter((n) => n.type === 'common').length,
      created_at: especie.created_at,
      updated_at: especie.updated_at,
    }
  }

  /** Grupos de la cola: plantas por validar con el mismo nombre y género. */
  private gruposDePropuestas() {
    const grupos = new Map<string, Planta[]>()
    for (const planta of this.datos.plantas) {
      if (planta.validation !== 'pending' || planta.species_id !== null) {
        continue
      }
      const clave = `${planta.genus_id}:${normalizar(planta.entered_name)}`
      grupos.set(clave, [...(grupos.get(clave) ?? []), planta])
    }
    return [...grupos.values()]
      .map((plantas) => {
        const primera = plantas[0]
        const genero = this.datos.generos.find((g) => g.id === primera.genus_id)
        return {
          genus_id: primera.genus_id,
          genus_name: genero?.name ?? '',
          name_key: normalizar(primera.entered_name),
          proposed_name: primera.entered_name,
          type: primera.type,
          plant_count: plantas.length,
          photos: this.fotosDeGrupo(plantas),
          plantas,
        }
      })
      .sort(
        (a, b) =>
          b.plant_count - a.plant_count ||
          a.proposed_name.localeCompare(b.proposed_name),
      )
  }

  /**
   * Como list_proposal_groups() desde el #184: hasta seis fotos de
   * plant_photos, por turnos (la principal de cada planta, de la más reciente
   * a la más antigua; después la segunda de cada una...). Una planta sin
   * filas aporta la foto de sus columnas.
   */
  private fotosDeGrupo(plantas: Planta[]) {
    const porPlanta = [...plantas]
      .sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id),
      )
      .map((planta) => {
        const filas = this.fotos
          .filter((foto) => foto.plant_id === planta.id)
          .sort((a, b) => a.position - b.position)
        if (filas.length > 0) return filas
        return planta.photo_path && planta.thumbnail_path
          ? [
              {
                photo_path: planta.photo_path,
                thumbnail_path: planta.thumbnail_path,
              },
            ]
          : []
      })
    const fotos: { photo_path: string; thumbnail_path: string }[] = []
    for (let turno = 0; turno < 6; turno++) {
      for (const filas of porPlanta) {
        const foto = filas[turno]
        if (foto && fotos.length < 6) {
          fotos.push({
            photo_path: foto.photo_path,
            thumbnail_path: foto.thumbnail_path,
          })
        }
      }
    }
    return fotos
  }

  private grupoPedido(argumentos: Record<string, unknown>) {
    return this.gruposDePropuestas().find(
      (g) =>
        g.genus_id === argumentos.group_genus_id &&
        g.name_key === argumentos.group_name_key,
    )
  }

  private crearEspecie(
    argumentos: Record<string, unknown>,
    source: Especie['source'],
  ): Especie {
    const momento = this.ahora()
    const especie: Especie = {
      id: crypto.randomUUID(),
      scientific_name: String(argumentos.new_scientific_name),
      genus_id: String(argumentos.new_genus_id),
      type: argumentos.new_type === 'hybrid' ? 'hybrid' : 'species',
      status:
        argumentos.new_status === 'imported' ||
        argumentos.new_status === 'observed'
          ? argumentos.new_status
          : 'validated',
      source,
      source_ref: null,
      characteristics:
        typeof argumentos.new_characteristics === 'string' &&
        argumentos.new_characteristics.trim() !== ''
          ? argumentos.new_characteristics.trim().replace(/\s+/g, ' ')
          : null,
      created_at: momento,
      updated_at: momento,
    }
    this.datos.especies.push(especie)
    return especie
  }

  /**
   * Catálogo público (#231, #232): las cuatro funciones que puede llamar
   * anon, con sus topes y su paginación (desde 1; más allá de la última, la
   * última), solo con las especies públicas (no las propuestas sin validar) y
   * ordenadas por el nombre normalizado, como la migración
   * 20261122150000_catalogo_publico.sql.
   */
  private catalogoPublico(
    nombre: string,
    argumentos: Record<string, unknown>,
  ): Respuesta {
    const publicas = this.datos.especies.filter(
      (e) => e.source !== 'user_proposal' || e.status === 'validated',
    )
    const genero = (id: string) => this.datos.generos.find((g) => g.id === id)
    const tope = (valor: unknown, porDefecto: number, maximo: number) => {
      const n = Math.trunc(Number(valor))
      return Number.isFinite(n) && n > 0 ? Math.min(n, maximo) : porDefecto
    }
    const pagina = (valor: unknown, paginas: number) => {
      const n = Math.trunc(Number(valor))
      return Math.min(Math.max(1, paginas), Number.isFinite(n) && n > 0 ? n : 1)
    }
    const porNombre = <T>(lista: T[], texto: (item: T) => string) =>
      [...lista].sort((a, b) => {
        const x = normalizar(texto(a))
        const y = normalizar(texto(b))
        return x < y ? -1 : x > y ? 1 : 0
      })
    switch (nombre) {
      case 'search_public_species': {
        const texto =
          typeof argumentos.query === 'string' ? argumentos.query : ''
        if (normalizar(texto).length < 2 || texto.length > 100) return json([])
        const ids = new Set(publicas.map((e) => e.id))
        return json(
          this.buscarEspecies(texto)
            .filter(({ especie }) => ids.has(especie.id))
            .slice(0, tope(argumentos.max_results, 10, 15))
            .map(({ especie, nombre: coincidencia, tipo }) => ({
              id: especie.id,
              scientific_name: especie.scientific_name,
              genus_id: especie.genus_id,
              genus_name: genero(especie.genus_id)?.name ?? '',
              type: especie.type,
              matched_name: coincidencia,
              matched_name_type: tipo,
              reference_thumbnail: miniaturaDeReferencia(
                this.fotoDe(especie.id),
              ),
            })),
        )
      }
      case 'list_public_genera': {
        const tamano = tope(argumentos.page_size, 100, 200)
        const generos = porNombre(
          this.datos.generos.filter((g) =>
            publicas.some((e) => e.genus_id === g.id),
          ),
          (g) => g.name,
        )
        const actual = pagina(
          argumentos.page_number,
          Math.ceil(generos.length / tamano),
        )
        return json(
          generos.slice((actual - 1) * tamano, actual * tamano).map((g) => ({
            id: g.id,
            name: g.name,
            species_count: publicas.filter((e) => e.genus_id === g.id).length,
            total_count: generos.length,
            current_page: actual,
          })),
        )
      }
      case 'list_public_genus_species': {
        const g = genero(String(argumentos.target_genus_id))
        const tamano = tope(argumentos.page_size, 50, 100)
        const especies = porNombre(
          publicas.filter((e) => e.genus_id === g?.id),
          (e) => e.scientific_name,
        )
        if (g === undefined || especies.length === 0) return json([])
        const actual = pagina(
          argumentos.page_number,
          Math.ceil(especies.length / tamano),
        )
        return json(
          especies.slice((actual - 1) * tamano, actual * tamano).map((e) => ({
            id: e.id,
            scientific_name: e.scientific_name,
            type: e.type,
            genus_id: g.id,
            genus_name: g.name,
            total_count: especies.length,
            current_page: actual,
            reference_thumbnail: miniaturaDeReferencia(this.fotoDe(e.id)),
          })),
        )
      }
      case 'get_public_species': {
        const especie = publicas.find(
          (e) => e.id === argumentos.target_species_id,
        )
        if (especie === undefined) return json([])
        const nombres = this.datos.nombres.filter(
          (n) => n.species_id === especie.id,
        )
        const sinonimos = nombres.filter((n) => n.type === 'synonym')
        const comunes = nombres.filter((n) => n.type === 'common')
        return json([
          {
            id: especie.id,
            scientific_name: especie.scientific_name,
            genus_id: especie.genus_id,
            genus_name: genero(especie.genus_id)?.name ?? '',
            type: especie.type,
            source: especie.source,
            source_ref:
              especie.source === 'col' || especie.source === 'gbif'
                ? especie.source_ref
                : null,
            synonyms: sinonimos.slice(0, 100).map((n) => n.name),
            synonym_count: sinonimos.length,
            common_names: comunes
              .slice(0, 100)
              .map((n) => ({ name: n.name, language: n.language })),
            common_name_count: comunes.length,
            reference_photo: fotoPublica(this.fotoDe(especie.id)),
          },
        ])
      }
      default:
        throw new Error(`función pública sin simular: ${nombre}`)
    }
  }

  /** La persona con la colección pública en esa dirección, o undefined. */
  private duenaPublica(direccion: unknown): string | undefined {
    const buscada =
      typeof direccion === 'string' ? direccion.trim().toLowerCase() : ''
    return [...this.perfilesPublicos].find(
      ([usuario, perfil]) =>
        this.perfiles.has(usuario) &&
        perfil.public_since !== null &&
        perfil.public_slug === buscada,
    )?.[0]
  }

  /** Plantas activas de una persona, de la más reciente a la más antigua. */
  private activasDe(usuario: string): Planta[] {
    return this.datos.plantas
      .filter(
        (p) =>
          p.user_id === usuario && p.status === 'active' && !p.public_hidden_at,
      )
      .sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id),
      )
  }

  /** Fotos de una planta en orden (la principal primero). */
  private fotosOrdenadas(plantaId: string): FotoDePlanta[] {
    return this.fotos
      .filter((foto) => foto.plant_id === plantaId)
      .sort((a, b) => a.position - b.position)
  }

  /**
   * ¿Puede anon leer esta ruta? Como is_public_plant_photo(): de una persona
   * con la colección pública, de una planta suya activa, y exactamente la
   * foto o la miniatura de una de sus fotos o de un registro de su bitácora.
   */
  private esFotoPublica(ruta: string): boolean {
    const [usuario, plantaId] = ruta.split('/')
    if (this.perfilPublicoDe(usuario).public_since === null) return false
    const planta = this.datos.plantas.find(
      (p) =>
        p.id === plantaId &&
        p.user_id === usuario &&
        p.status === 'active' &&
        !p.public_hidden_at,
    )
    if (!planta) return false
    return (
      this.fotos.some(
        (f) =>
          f.plant_id === planta.id &&
          (f.photo_path === ruta || f.thumbnail_path === ruta),
      ) ||
      this.registros.some(
        (r) =>
          r.plant_id === planta.id &&
          (r.photo_path === ruta || r.thumbnail_path === ruta),
      )
    )
  }

  /**
   * Colecciones públicas (#371): las cuatro funciones de lectura, con sus
   * topes y su paginación (desde 1; más allá de la última, la última), solo
   * de las colecciones públicas y sus plantas activas, sin user_id. Una
   * dirección que no existe y una privada dan lo mismo: ninguna fila.
   */
  private coleccionesPublicas(
    nombre: string,
    argumentos: Record<string, unknown>,
  ): Respuesta {
    const tope = (valor: unknown, porDefecto: number) => {
      const n = Math.trunc(Number(valor))
      return Number.isFinite(n) && n > 0 ? Math.min(n, 100) : porDefecto
    }
    const pagina = (valor: unknown, paginas: number) => {
      const n = Math.trunc(Number(valor))
      return Math.min(Math.max(1, paginas), Number.isFinite(n) && n > 0 ? n : 1)
    }
    const especie = (id: string | null) =>
      this.datos.especies.find((e) => e.id === id)
    const genero = (id: string) => this.datos.generos.find((g) => g.id === id)
    const datosDePlanta = (p: Planta) => {
      const e = especie(p.species_id)
      return {
        id: p.id,
        code: p.code ?? null,
        display_name: e?.scientific_name ?? p.entered_name,
        entered_name: p.entered_name,
        species_id: e?.id ?? null,
        scientific_name: e?.scientific_name ?? null,
        genus_id: p.genus_id,
        genus_name: genero(p.genus_id)?.name ?? '',
        type: p.type,
        validation: p.validation,
        acquired_on: p.acquired_on,
        origin: p.origin,
        location: p.location,
        nickname: p.nickname,
        notes: p.notes ?? null,
        flower_color: p.flower_color,
        flower_secondary_color: p.flower_secondary_color ?? null,
        flower_lip_color: p.flower_lip_color ?? null,
        flower_pattern: p.flower_pattern ?? null,
        flower_color_detail: p.flower_color_detail ?? null,
        created_at: p.created_at,
        updated_at: p.updated_at,
      }
    }
    switch (nombre) {
      case 'list_public_collectors': {
        const tamano = tope(argumentos.page_size, 24)
        const lista = [...this.perfilesPublicos]
          .filter(
            ([usuario, perfil]) =>
              this.perfiles.has(usuario) &&
              perfil.public_since !== null &&
              this.activasDe(usuario).length > 0,
          )
          .sort(([, a], [, b]) => {
            const x = normalizar(a.public_name ?? '')
            const y = normalizar(b.public_name ?? '')
            return x < y
              ? -1
              : x > y
                ? 1
                : (a.public_slug ?? '').localeCompare(b.public_slug ?? '')
          })
        const actual = pagina(
          argumentos.page_number,
          Math.ceil(lista.length / tamano),
        )
        return json(
          lista
            .slice((actual - 1) * tamano, actual * tamano)
            .map(([usuario, perfil]) => {
              const activas = this.activasDe(usuario)
              const muestra = activas
                .map((p) => this.fotosOrdenadas(p.id)[0])
                .find((foto) => foto !== undefined)
              return {
                display_name: perfil.public_name,
                slug: perfil.public_slug,
                plant_count: activas.length,
                sample_thumbnail_path: muestra?.thumbnail_path ?? null,
                total_count: lista.length,
                current_page: actual,
              }
            }),
        )
      }
      case 'get_public_collector': {
        const usuario = this.duenaPublica(argumentos.target_slug)
        if (usuario === undefined) return json([])
        const perfil = this.perfilPublicoDe(usuario)
        return json([
          {
            display_name: perfil.public_name,
            slug: perfil.public_slug,
            plant_count: this.activasDe(usuario).length,
          },
        ])
      }
      case 'list_public_collection': {
        const usuario = this.duenaPublica(argumentos.target_slug)
        if (usuario === undefined) return json([])
        const activas = this.activasDe(usuario)
        const tamano = tope(argumentos.page_size, 48)
        const actual = pagina(
          argumentos.page_number,
          Math.ceil(activas.length / tamano),
        )
        return json(
          activas.slice((actual - 1) * tamano, actual * tamano).map((p) => {
            const fotos = this.fotosOrdenadas(p.id)
            return {
              ...datosDePlanta(p),
              photo_path: fotos[0]?.photo_path ?? null,
              thumbnail_path: fotos[0]?.thumbnail_path ?? null,
              main_photo_in_bloom: fotos[0]?.in_bloom ?? null,
              photo_count: fotos.length,
              total_count: activas.length,
              current_page: actual,
            }
          }),
        )
      }
      case 'get_public_plant': {
        const usuario = this.duenaPublica(argumentos.target_slug)
        const planta =
          usuario === undefined
            ? undefined
            : this.activasDe(usuario).find(
                (p) => p.id === argumentos.target_plant_id,
              )
        if (usuario === undefined || planta === undefined) return json([])
        const perfil = this.perfilPublicoDe(usuario)
        const e = especie(planta.species_id)
        const registros = this.registrosDe(planta.id)
        return json([
          {
            ...datosDePlanta(planta),
            species_characteristics: e?.characteristics ?? null,
            genus_details: genero(planta.genus_id)?.details ?? null,
            photos: this.fotosOrdenadas(planta.id).map((f) => ({
              photo_path: f.photo_path,
              thumbnail_path: f.thumbnail_path,
              in_bloom: f.in_bloom,
              taken_at: f.taken_at,
              note: f.note,
              position: f.position,
            })),
            log_entries: registros.slice(0, 100).map((r) => ({
              id: r.id,
              type: r.type,
              title: r.title,
              description: r.description,
              photo_path: r.photo_path,
              thumbnail_path: r.thumbnail_path,
              in_bloom: r.in_bloom,
              created_at: r.created_at,
            })),
            log_entry_count: registros.length,
            collector_name: perfil.public_name,
            collector_slug: perfil.public_slug,
          },
        ])
      }
      default:
        throw new Error(`función de colecciones sin simular: ${nombre}`)
    }
  }

  private rpc(
    nombre: string,
    argumentos: Record<string, unknown>,
    yo: Identidad,
  ): Respuesta {
    const esAdmin = yo.rol === 'catalog_admin'
    if (FUNCIONES_PUBLICAS.has(nombre)) {
      this.llamadasPublicas.push({
        funcion: nombre,
        conToken: yo.usuario !== null,
      })
      return this.catalogoPublico(nombre, argumentos)
    }
    if (FUNCIONES_DE_COLECCIONES.has(nombre)) {
      this.llamadasPublicas.push({
        funcion: nombre,
        conToken: yo.usuario !== null,
      })
      return this.coleccionesPublicas(nombre, argumentos)
    }
    switch (nombre) {
      case 'check_collection_slug': {
        if (yo.usuario === null) return sinPermiso()
        const direccion =
          typeof argumentos.candidate === 'string'
            ? argumentos.candidate.trim().toLowerCase() || null
            : null
        const problema =
          direccion === null ? 'invalid' : problemaDeDireccion(direccion)
        if (problema !== null) return json(problema)
        if (this.tienePalabraNoPermitida(direccion)) return json('not_allowed')
        const duena = [...this.perfilesPublicos].find(
          ([, perfil]) => perfil.public_slug === direccion,
        )?.[0]
        return json(
          duena === undefined
            ? 'available'
            : duena === yo.usuario
              ? 'own'
              : 'taken',
        )
      }
      case 'search_species': {
        // Desde el #231, solo con sesión: sin ella, search_public_species.
        if (yo.usuario === null) return sinPermiso()
        const maximo = Number(argumentos.max_results ?? 10)
        return json(
          this.buscarEspecies(String(argumentos.query))
            .slice(0, maximo)
            .map(({ especie, nombre: coincidencia, tipo }) => {
              const genero = this.datos.generos.find(
                (g) => g.id === especie.genus_id,
              )
              return {
                id: especie.id,
                scientific_name: especie.scientific_name,
                genus_id: especie.genus_id,
                genus_name: genero?.name ?? '',
                type: especie.type,
                status: especie.status,
                matched_name: coincidencia,
                matched_name_type: tipo,
              }
            }),
        )
      }
      case 'search_genera': {
        if (yo.usuario === null) return sinPermiso()
        const texto = normalizar(String(argumentos.query))
        return json(
          this.datos.generos
            .map((g) => ({
              genero: g,
              // La consulta entera es una abreviatura: coincide por ella,
              // aunque también sea el comienzo del nombre (como la base).
              exacta: g.abreviaturas.find((a) => normalizar(a) === texto),
              abreviatura:
                g.abreviaturas.find((a) => normalizar(a).startsWith(texto)) ??
                null,
            }))
            .filter(
              ({ genero, abreviatura }) =>
                normalizar(genero.name).includes(texto) || abreviatura !== null,
            )
            .map(({ genero, exacta, abreviatura }) => ({
              id: genero.id,
              name: genero.name,
              is_quick_access: genero.is_quick_access,
              matched_abbreviation:
                exacta ??
                (normalizar(genero.name).includes(texto) ? null : abreviatura),
            })),
        )
      }
      case 'record_product_events': {
        if (yo.usuario === null) return sinPermiso()
        const lote = Array.isArray(argumentos.events) ? argumentos.events : []
        this.eventos.push(...(lote as EventoDeProducto[]))
        return vacia()
      }
      case 'reorder_plant_photos':
        return this.reordenarFotos(argumentos, yo)
      case 'add_plant_log_entry':
        return this.anadirRegistro(argumentos, yo)
      case 'list_plant_log_entries':
        return this.listarRegistros(argumentos, yo)
      case 'check_public_name': {
        if (yo.usuario === null) return sinPermiso()
        const candidato =
          typeof argumentos.candidate === 'string' ? argumentos.candidate : null
        return json(
          this.tienePalabraNoPermitida(candidato) ? 'not_allowed' : 'allowed',
        )
      }
      default:
        break
    }

    // Backoffice: solo administradores del catálogo (como las políticas).
    if (!esAdmin) return sinPermiso()
    if (MODERACION.has(nombre)) {
      return this.moderar(nombre, argumentos, yo.usuario ?? '')
    }
    switch (nombre) {
      case 'catalog_summary': {
        const especies = this.datos.especies
        const cuenta = (filtro: (e: Especie) => boolean) =>
          especies.filter(filtro).length
        return json([
          {
            genus_count: this.datos.generos.length,
            species_count: cuenta((e) => e.type === 'species'),
            hybrid_count: cuenta((e) => e.type === 'hybrid'),
            synonym_count: this.datos.nombres.filter(
              (n) => n.type === 'synonym',
            ).length,
            common_name_count: this.datos.nombres.filter(
              (n) => n.type === 'common',
            ).length,
            imported_count: cuenta((e) => e.status === 'imported'),
            validated_count: cuenta((e) => e.status === 'validated'),
            observed_count: cuenta((e) => e.status === 'observed'),
            col_source_count: cuenta((e) => e.source === 'col'),
            curated_source_count: cuenta((e) => e.source === 'curated'),
            user_proposal_source_count: cuenta(
              (e) => e.source === 'user_proposal',
            ),
            gbif_source_count: cuenta((e) => e.source === 'gbif'),
          },
        ])
      }
      case 'list_catalog_species': {
        const lista = [...this.datos.especies]
          .filter(
            (e) =>
              (argumentos.filter_genus_id === undefined ||
                e.genus_id === argumentos.filter_genus_id) &&
              (argumentos.filter_status === undefined ||
                e.status === argumentos.filter_status) &&
              (argumentos.filter_type === undefined ||
                e.type === argumentos.filter_type) &&
              (argumentos.filter_source === undefined ||
                e.source === argumentos.filter_source),
          )
          .sort((a, b) => a.scientific_name.localeCompare(b.scientific_name))
        return json(
          lista.map((e) => ({
            ...this.filaDeCatalogo(e),
            total_count: lista.length,
            has_previous: false,
            has_next: false,
          })),
        )
      }
      case 'search_catalog_species': {
        const lista = this.buscarEspecies(String(argumentos.query))
        return json(
          lista.map(({ especie, nombre: coincidencia, tipo }) => ({
            ...this.filaDeCatalogo(especie),
            matched_name: coincidencia,
            matched_name_type: tipo,
            total_count: lista.length,
            current_page: 1,
          })),
        )
      }
      case 'list_catalog_genera': {
        const texto =
          typeof argumentos.query === 'string'
            ? normalizar(argumentos.query)
            : ''
        const lista = this.datos.generos
          .filter(
            (g) =>
              (texto === '' || normalizar(g.name).includes(texto)) &&
              (argumentos.quick_access_only !== true || g.is_quick_access),
          )
          .sort((a, b) => a.name.localeCompare(b.name))
        return json(
          lista.map((g) => ({
            id: g.id,
            name: g.name,
            is_quick_access: g.is_quick_access,
            abbreviations: g.abreviaturas,
            species_count: this.datos.especies.filter(
              (e) => e.genus_id === g.id,
            ).length,
            total_count: lista.length,
            current_page: 1,
          })),
        )
      }
      case 'count_species_plants':
        return json(
          this.datos.plantas.filter(
            (p) => p.species_id === argumentos.target_species_id,
          ).length,
        )
      case 'species_history':
        return json([])
      case 'count_proposal_groups':
        return json(this.gruposDePropuestas().length)
      case 'list_proposal_groups': {
        const grupos = this.gruposDePropuestas()
        const desde = Number(argumentos.page_offset ?? 0)
        const tamano = Number(argumentos.page_size ?? 20)
        return json(
          grupos.slice(desde, desde + tamano).map((grupo) => ({
            genus_id: grupo.genus_id,
            genus_name: grupo.genus_name,
            name_key: grupo.name_key,
            proposed_name: grupo.proposed_name,
            type: grupo.type,
            plant_count: grupo.plant_count,
            photos: grupo.photos,
            total_count: grupos.length,
          })),
        )
      }
      case 'link_proposal_group': {
        const grupo = this.grupoPedido(argumentos)
        const especie = this.datos.especies.find(
          (e) => e.id === argumentos.target_species_id,
        )
        if (!grupo || !especie) {
          return errorPostgrest(400, 'P0002', 'grupo o especie inexistente')
        }
        for (const planta of grupo.plantas) {
          planta.species_id = especie.id
          this.aplicarEspecie(planta, true)
        }
        return json([
          { action_id: crypto.randomUUID(), plant_count: grupo.plant_count },
        ])
      }
      case 'mark_proposal_unidentifiable': {
        const grupo = this.grupoPedido(argumentos)
        if (!grupo) return errorPostgrest(400, 'P0002', 'grupo inexistente')
        for (const planta of grupo.plantas) planta.validation = 'unidentifiable'
        return json([
          { action_id: crypto.randomUUID(), plant_count: grupo.plant_count },
        ])
      }
      case 'create_catalog_species':
        return json(this.crearEspecie(argumentos, 'curated'))
      case 'update_catalog_species': {
        // Edición del formulario entero (#353: con las características). Como
        // el disparador de la base, una importada con el nombre, el género o
        // el tipo cambiados pasa a validada.
        const especie = this.datos.especies.find(
          (e) => e.id === argumentos.target_species_id,
        )
        if (!especie) return errorPostgrest(400, 'P0002', 'especie inexistente')
        const nota = notaDeCatalogo(
          argumentos.new_characteristics,
          'characteristics_too_long',
        )
        if ('error' in nota) return nota.error
        const nombre = String(argumentos.new_scientific_name)
        const genero = String(argumentos.new_genus_id)
        const tipo = argumentos.new_type === 'hybrid' ? 'hybrid' : 'species'
        const cambian =
          nombre !== especie.scientific_name ||
          genero !== especie.genus_id ||
          tipo !== especie.type
        const estado = argumentos.new_status as Especie['status']
        Object.assign(especie, {
          scientific_name: nombre,
          genus_id: genero,
          type: tipo,
          status: cambian && estado === 'imported' ? 'validated' : estado,
          characteristics: nota.texto,
          updated_at: this.ahora(),
        })
        return json(especie)
      }
      case 'update_catalog_genus': {
        // Nombre, acceso rápido y detalle (#353) a la vez.
        const genero = this.datos.generos.find(
          (g) => g.id === argumentos.target_genus_id,
        )
        if (!genero) return errorPostgrest(400, 'P0002', 'género inexistente')
        const nota = notaDeCatalogo(argumentos.new_details, 'details_too_long')
        if ('error' in nota) return nota.error
        genero.name = String(argumentos.new_name)
        genero.is_quick_access = argumentos.new_is_quick_access === true
        genero.details = nota.texto
        return json({
          id: genero.id,
          name: genero.name,
          is_quick_access: genero.is_quick_access,
          details: genero.details,
        })
      }
      case 'set_catalog_species_status': {
        // Cambio de estado por lote: cuántas cambiaron (las que ya lo tenían
        // no cuentan).
        const ids = (argumentos.target_species_ids as string[]) ?? []
        const estado = argumentos.new_status as Especie['status']
        let cambiadas = 0
        for (const especie of this.datos.especies) {
          if (!ids.includes(especie.id) || especie.status === estado) continue
          especie.status = estado
          especie.updated_at = this.ahora()
          cambiadas += 1
        }
        return json(cambiadas)
      }
      case 'retire_species_photo':
        return this.retirarFoto(argumentos)
      case 'create_species_from_proposal': {
        const grupo = this.grupoPedido(argumentos)
        if (!grupo) {
          return json([
            {
              action_id: crypto.randomUUID(),
              plant_count: 0,
              species_id: null,
            },
          ])
        }
        const especie = this.crearEspecie(argumentos, 'user_proposal')
        for (const planta of grupo.plantas) {
          planta.species_id = especie.id
          this.aplicarEspecie(planta, true)
        }
        return json([
          {
            action_id: crypto.randomUUID(),
            plant_count: grupo.plant_count,
            species_id: especie.id,
          },
        ])
      }
      default:
        throw new Error('función sin simular')
    }
  }

  /**
   * Funciones de moderación (#377), con las reglas de la migración
   * 20261204100000 que importan a la app: motivo obligatorio y con tope, el
   * registro antes de escribir y null si ya estaba así.
   */
  private moderar(
    nombre: string,
    argumentos: Record<string, unknown>,
    actor: string,
  ): Respuesta {
    const texto = (valor: unknown) => (typeof valor === 'string' ? valor : '')
    const error = (codigo: string, motivo: string, datos = {}) =>
      json(
        {
          code: codigo,
          message: `${motivo} (simulado)`,
          details: JSON.stringify({ reason: motivo, ...datos }),
          hint: null,
        },
        codigo === 'P0002' ? 404 : codigo === '23505' ? 409 : 400,
      )
    const motivo =
      typeof argumentos.reason === 'string'
        ? argumentos.reason.trim().replace(/\s+/g, ' ')
        : ''
    const usuario = texto(argumentos.target_user_id)
    const plantas = (u: string) =>
      this.datos.plantas.filter((p) => p.user_id === u)
    const estado = (u: string) => {
      const m = this.moderacionDe(u)
      return m.public_blocked_at !== null
        ? 'retired'
        : m.public_rename_field !== null
          ? 'rename_required'
          : this.perfilPublicoDe(u).public_since !== null
            ? 'public'
            : 'private'
    }
    const registrar = (
      accion: string,
      extra: Partial<RegistroDeModeracion>,
    ) => {
      const duena = extra.user_id ?? null
      const entrada: RegistroDeModeracion = {
        entry_id: this.registroDeModeracion.length + 1,
        created_at: this.ahora(),
        actor,
        action: accion,
        user_id: duena,
        collection_name:
          duena === null ? null : this.perfilPublicoDe(duena).public_name,
        collection_slug:
          duena === null ? null : this.perfilPublicoDe(duena).public_slug,
        plant_id: null,
        plant_code: null,
        word: null,
        reason: motivo,
        details: {},
        ...extra,
      }
      this.registroDeModeracion.push(entrada)
      return json(entrada.entry_id)
    }
    const fila = (u: string, total: number, actual: number) => {
      const p = this.perfilPublicoDe(u)
      const m = this.moderacionDe(u)
      return {
        user_id: u,
        public_name: p.public_name,
        public_slug: p.public_slug,
        public_since: p.public_since,
        status: estado(u),
        active_plant_count: plantas(u).filter(
          (x) => x.status === 'active' && !x.public_hidden_at,
        ).length,
        hidden_plant_count: plantas(u).filter((x) => x.public_hidden_at).length,
        blocked_at: m.public_blocked_at,
        blocked_reason: m.public_blocked_reason,
        rename_field: m.public_rename_field,
        rename_reason: m.public_rename_reason,
        rename_requested_at: m.public_rename_requested_at,
        name_not_allowed: this.tienePalabraNoPermitida(p.public_name),
        slug_not_allowed: this.tienePalabraNoPermitida(p.public_slug),
        total_count: total,
        current_page: actual,
      }
    }

    if (!nombre.startsWith('list_')) {
      if (motivo === '') return error('22023', 'reason_required')
      if ([...motivo].length > 500) {
        return error('22023', 'reason_too_long', {
          max: 500,
          length: [...motivo].length,
        })
      }
    }
    if (
      [
        'retire_public_collection',
        'release_public_collection',
        'require_public_rename',
      ].includes(nombre) &&
      !this.perfiles.has(usuario)
    ) {
      return error('P0002', 'collection_not_found')
    }
    const planta = this.datos.plantas.find(
      (p) => p.id === argumentos.target_plant_id,
    )

    switch (nombre) {
      case 'list_moderation_collections': {
        if (typeof argumentos.target_user_id === 'string') {
          return json(this.perfiles.has(usuario) ? [fila(usuario, 1, 1)] : [])
        }
        const pedido = texto(argumentos.search_text)
        const buscado = normalizar(pedido)
        const lista = [...this.perfiles]
          .filter(
            (u) =>
              estado(u) !== 'private' ||
              plantas(u).some((x) => x.public_hidden_at),
          )
          .filter(
            (u) =>
              argumentos.status_filter === undefined ||
              estado(u) === argumentos.status_filter,
          )
          .filter((u) => {
            if (buscado === '') return true
            const p = this.perfilPublicoDe(u)
            return (
              normalizar(p.public_name ?? '').includes(buscado) ||
              (p.public_slug ?? '').includes(buscado) ||
              u === pedido
            )
          })
          .sort((a, b) =>
            normalizar(
              this.perfilPublicoDe(a).public_name ?? '~',
            ).localeCompare(
              normalizar(this.perfilPublicoDe(b).public_name ?? '~'),
            ),
          )
        const tamano = Number(argumentos.page_size ?? 20)
        const paginas = Math.max(1, Math.ceil(lista.length / tamano))
        const actual = Math.min(Number(argumentos.page_number ?? 1), paginas)
        return json(
          lista
            .slice((actual - 1) * tamano, actual * tamano)
            .map((u) => fila(u, lista.length, actual)),
        )
      }
      case 'list_moderation_collectors': {
        // Listado completo (#385, migración 20261210100000): cada perfil y
        // cada dueño de plantas sin perfil (sin estado: solo sin filtro), por
        // id con comparación binaria; búsqueda y páginas como el anterior.
        const pedido = texto(argumentos.search_text).trim()
        const buscado = normalizar(pedido)
        const sinPerfil = [
          ...new Set(this.datos.plantas.map((p) => p.user_id)),
        ].filter((u) => !this.perfiles.has(u))
        const filtro = argumentos.status_filter
        const lista = [
          ...[...this.perfiles].filter(
            (u) => filtro === undefined || estado(u) === filtro,
          ),
          ...(filtro === undefined ? sinPerfil : []),
        ]
          .filter((u) => {
            if (buscado === '') return true
            const p = this.perfilPublicoDe(u)
            return (
              normalizar(p.public_name ?? '').includes(buscado) ||
              (p.public_slug ?? '').includes(pedido.toLowerCase()) ||
              u === pedido
            )
          })
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
        const tamano = Number(argumentos.page_size ?? 20)
        const paginas = Math.max(1, Math.ceil(lista.length / tamano))
        const actual = Math.min(
          Math.max(Number(argumentos.page_number ?? 1), 1),
          paginas,
        )
        return json(
          lista.slice((actual - 1) * tamano, actual * tamano).map((u) =>
            this.perfiles.has(u)
              ? { ...fila(u, lista.length, actual), has_profile: true }
              : {
                  ...fila(u, lista.length, actual),
                  has_profile: false,
                  public_name: null,
                  public_slug: null,
                  public_since: null,
                  status: null,
                  blocked_at: null,
                  blocked_reason: null,
                  rename_field: null,
                  rename_reason: null,
                  rename_requested_at: null,
                  name_not_allowed: false,
                  slug_not_allowed: false,
                },
          ),
        )
      }
      case 'list_moderation_plants': {
        const lista = plantas(usuario)
          .filter((p) => p.status === 'active' || p.public_hidden_at)
          .sort(
            (a, b) =>
              b.created_at.localeCompare(a.created_at) ||
              b.id.localeCompare(a.id),
          )
        return json(
          lista.map((p) => {
            const fotos = this.fotosOrdenadas(p.id)
            return {
              id: p.id,
              code: p.code ?? null,
              display_name:
                this.datos.especies.find((e) => e.id === p.species_id)
                  ?.scientific_name ?? p.entered_name,
              entered_name: p.entered_name,
              genus_name:
                this.datos.generos.find((g) => g.id === p.genus_id)?.name ??
                null,
              status: p.status,
              nickname: p.nickname,
              notes: p.notes ?? null,
              location: p.location,
              origin: p.origin,
              photo_path: fotos[0]?.photo_path ?? null,
              thumbnail_path: fotos[0]?.thumbnail_path ?? null,
              photo_count: fotos.length,
              log_entry_count: this.registrosDe(p.id).length,
              hidden_at: p.public_hidden_at ?? null,
              hidden_reason: p.public_hidden_reason ?? null,
              created_at: p.created_at,
              total_count: lista.length,
              current_page: 1,
            }
          }),
        )
      }
      case 'list_moderation_log': {
        const antes = argumentos.before_entry_id
        const tamano = Number(argumentos.page_size ?? 50)
        const lista = [...this.registroDeModeracion]
          .reverse()
          .filter(
            (r) =>
              (typeof argumentos.target_user_id !== 'string' ||
                r.user_id === argumentos.target_user_id) &&
              (typeof antes !== 'number' || r.entry_id < antes),
          )
        return json(
          lista
            .slice(0, tamano)
            .map((r) => ({ ...r, has_more: lista.length > tamano })),
        )
      }
      case 'list_blocked_words':
        return json(
          [...this.palabras].sort((a, b) => a.word.localeCompare(b.word)),
        )
      case 'retire_public_collection': {
        if (this.moderacionDe(usuario).public_blocked_at !== null) {
          return json(null)
        }
        const respuesta = registrar('retire_collection', { user_id: usuario })
        this.perfilesPublicos.set(usuario, {
          ...this.perfilPublicoDe(usuario),
          public_since: null,
        })
        this.moderacionDePerfiles.set(usuario, {
          ...this.moderacionDe(usuario),
          public_blocked_at: this.ahora(),
          public_blocked_reason: motivo,
        })
        return respuesta
      }
      case 'release_public_collection': {
        if (this.moderacionDe(usuario).public_blocked_at === null) {
          return json(null)
        }
        const respuesta = registrar('release_collection', { user_id: usuario })
        this.moderacionDePerfiles.set(usuario, {
          ...this.moderacionDe(usuario),
          public_blocked_at: null,
          public_blocked_reason: null,
        })
        return respuesta
      }
      case 'require_public_rename': {
        const campo = argumentos.rename_field
        if (campo !== 'name' && campo !== 'slug' && campo !== 'both') {
          return error('22023', 'invalid_rename_field')
        }
        const respuesta = registrar('require_rename', {
          user_id: usuario,
          details: { field: campo },
        })
        this.pedirCambio(usuario, campo, motivo)
        return respuesta
      }
      case 'hide_public_plant':
      case 'release_public_plant': {
        if (!planta) return error('P0002', 'plant_not_found')
        const ocultar = nombre === 'hide_public_plant'
        if (Boolean(planta.public_hidden_at) === ocultar) return json(null)
        const respuesta = registrar(ocultar ? 'hide_plant' : 'release_plant', {
          user_id: planta.user_id,
          plant_id: planta.id,
          plant_code: planta.code ?? null,
        })
        planta.public_hidden_at = ocultar ? this.ahora() : null
        planta.public_hidden_reason = ocultar ? motivo : null
        return respuesta
      }
      case 'add_blocked_word': {
        const palabra = palabraNormalizada(texto(argumentos.new_word))
        if (palabra.length < 3 || palabra.length > 40) {
          return error('22023', 'invalid_word', { min: 3, max: 40 })
        }
        if (typeof argumentos.match_whole_word !== 'boolean') {
          return error('22023', 'whole_word_required')
        }
        const existente = this.palabras.find((p) => p.word === palabra)
        if (existente) {
          return error('23505', 'duplicate_word', {
            word: palabra,
            whole_word: existente.whole_word,
          })
        }
        const respuesta = registrar('add_blocked_word', { word: palabra })
        this.palabras.push({
          word: palabra,
          whole_word: argumentos.match_whole_word,
          created_at: this.ahora(),
          created_by: actor,
        })
        return respuesta
      }
      case 'remove_blocked_word': {
        const palabra = palabraNormalizada(texto(argumentos.target_word))
        if (!this.palabras.some((p) => p.word === palabra)) {
          return error('P0002', 'word_not_found')
        }
        const respuesta = registrar('remove_blocked_word', { word: palabra })
        this.palabras = this.palabras.filter((p) => p.word !== palabra)
        return respuesta
      }
      default:
        throw new Error('función de moderación sin simular')
    }
  }

  /**
   * retire_species_photo (#234): con un motivo válido y la foto que tiene la
   * especie, la borra y la anota; si no, los errores de la base.
   */
  private retirarFoto(argumentos: Record<string, unknown>): Respuesta {
    const motivos = [
      'misidentified',
      'inappropriate',
      'author_request',
      'other',
    ]
    const motivo = String(argumentos.retire_reason)
    if (!motivos.includes(motivo)) {
      return json(
        {
          code: '22023',
          message: 'Elige por qué se retira la foto (simulado)',
          details: JSON.stringify({ reason: 'reason_required' }),
          hint: null,
        },
        400,
      )
    }
    const especieId = String(argumentos.target_species_id)
    const foto = this.fotoDe(especieId)
    if (
      !foto ||
      foto.source_photo_id !== String(argumentos.target_source_photo_id)
    ) {
      return json(
        {
          code: 'P0002',
          message:
            'La foto de referencia de esta especie ya no es la que se quería retirar. (simulado)',
          details: JSON.stringify({
            reason: 'species_photo_not_found',
            species_id: especieId,
            source_photo_id: argumentos.target_source_photo_id,
            current_source_photo_id: foto?.source_photo_id ?? null,
          }),
          hint: null,
        },
        404,
      )
    }
    this.datos.fotosDeReferencia = this.datos.fotosDeReferencia.filter(
      (f) => f !== foto,
    )
    this.fotosRetiradas.push({
      species_id: especieId,
      source_photo_id: foto.source_photo_id,
      reason: motivo,
    })
    return json([
      {
        action_id: crypto.randomUUID(),
        medium_path: foto.medium_path,
        thumbnail_path: foto.thumbnail_path,
      },
    ])
  }

  // Bitácora (plant_log_entries, #267) -----------------------------------------

  /** El próximo fallo preparado de esa operación, si lo hay (se consume). */
  private falloDeBitacora(operacion: FalloDeBitacora['operacion']) {
    const indice = this.fallosDeBitacora.findIndex(
      (fallo) => fallo.operacion === operacion,
    )
    if (indice === -1) return null
    const [fallo] = this.fallosDeBitacora.splice(indice, 1)
    return fallo ?? null
  }

  private respuestaDeFallo(fallo: FalloDeBitacora) {
    return errorPostgrest(fallo.status ?? 503, 'XX000', 'fallo simulado')
  }

  private anadirRegistro(
    argumentos: Record<string, unknown>,
    yo: Identidad,
  ): Respuesta {
    if (yo.usuario === null) return sinPermiso()
    const fallo = this.falloDeBitacora('alta')
    if (fallo?.cuando === 'antes') return this.respuestaDeFallo(fallo)
    const planta = String(argumentos.target_plant_id)
    const clave =
      typeof argumentos.idempotency_key === 'string'
        ? argumentos.idempotency_key
        : null
    const existente =
      clave === null
        ? undefined
        : this.registros.find(
            (r) => r.user_id === yo.usuario && r.idempotency_key === clave,
          )
    let registro: RegistroDeBitacora
    if (existente) {
      if (existente.plant_id !== planta) {
        return errorPostgrest(400, '22023', 'clave usada en otra planta')
      }
      registro = existente
    } else {
      const propia = this.datos.plantas.some(
        (p) => p.id === planta && p.user_id === yo.usuario,
      )
      if (!propia) {
        return errorPostgrest(403, '42501', 'row-level security (simulado)')
      }
      const titulo = argumentos.title
      const descripcion = argumentos.description ?? null
      const foto = argumentos.photo_path ?? null
      const miniatura = argumentos.thumbnail_path ?? null
      const valido =
        typeof titulo === 'string' &&
        /\S/.test(titulo) &&
        [...titulo].length <= 120 &&
        (descripcion === null ||
          (typeof descripcion === 'string' &&
            /\S/.test(descripcion) &&
            [...descripcion].length <= 2000)) &&
        (foto === null) === (miniatura === null) &&
        (foto === null || rutaDeBitacora(foto, yo.usuario, planta)) &&
        (miniatura === null || rutaDeBitacora(miniatura, yo.usuario, planta))
      if (!valido || typeof titulo !== 'string') {
        return errorPostgrest(
          400,
          '23514',
          'violates check constraint (simulado)',
        )
      }
      registro = {
        id: crypto.randomUUID(),
        plant_id: planta,
        user_id: yo.usuario,
        type: String(argumentos.entry_type),
        title: titulo,
        description: descripcion,
        photo_path: foto as string | null,
        thumbnail_path: miniatura as string | null,
        in_bloom: (argumentos.in_bloom ?? null) as boolean | null,
        idempotency_key: clave,
        // Como la base: con microsegundos.
        created_at: this.ahora().replace('Z', '456+00:00'),
      }
      this.registros.push(registro)
    }
    if (fallo?.cuando === 'despues') return this.respuestaDeFallo(fallo)
    return json(registro)
  }

  private listarRegistros(
    argumentos: Record<string, unknown>,
    yo: Identidad,
  ): Respuesta {
    if (yo.usuario === null) return sinPermiso()
    const fallo = this.falloDeBitacora('lista')
    if (fallo) return this.respuestaDeFallo(fallo)
    const tipo = argumentos.entry_type ?? null
    const texto = (valor: unknown) => (typeof valor === 'string' ? valor : null)
    const antesDe = texto(argumentos.before_created_at)
    const antesId = texto(argumentos.before_id)
    if ((antesDe === null) !== (antesId === null)) {
      return errorPostgrest(400, '22023', 'cursor incompleto')
    }
    const tamano = Math.min(
      Math.max(Number(argumentos.page_size ?? 20), 1),
      100,
    )
    return json(
      this.registrosDe(String(argumentos.target_plant_id))
        .filter((r) => r.user_id === yo.usuario)
        .filter((r) => tipo === null || r.type === tipo)
        .filter(
          (r) =>
            antesDe === null ||
            antesId === null ||
            r.created_at < antesDe ||
            (r.created_at === antesDe && r.id < antesId),
        )
        .slice(0, tamano),
    )
  }

  private borrarRegistros(
    coincide: (fila: Record<string, unknown>) => boolean,
    cabeceras: Record<string, string>,
    yo: Identidad,
  ): Respuesta {
    if (yo.usuario === null) {
      return errorPostgrest(401, 'PGRST301', 'JWT required (simulado)')
    }
    const fallo = this.falloDeBitacora('borrado')
    if (fallo?.cuando === 'antes') return this.respuestaDeFallo(fallo)
    const borrados = this.registros.filter(
      (r) =>
        r.user_id === yo.usuario &&
        coincide(r as unknown as Record<string, unknown>),
    )
    this.registros = this.registros.filter((r) => !borrados.includes(r))
    if (fallo?.cuando === 'despues') return this.respuestaDeFallo(fallo)
    return filas(borrados, cabeceras)
  }

  // Storage ---------------------------------------------------------------------

  private storage(
    ruta: string,
    metodo: string,
    request: Request,
    yo: Identidad,
  ): Respuesta {
    const errorDeStorage = (status: number, error: string) =>
      json({ statusCode: String(status), error, message: error }, status)

    // Bucket público de las fotos de referencia (#234): sin token, cualquier
    // ruta <especie>/(medium|thumb)-<id>.webp; los archivos siguen ahí tras
    // retirar la foto, como en el bucket real.
    const publica =
      /^object\/public\/species-photos\/[0-9a-f-]{36}\/(medium|thumb)-[0-9]+\.webp$/.exec(
        ruta,
      )
    if (metodo === 'GET' && publica) {
      this.descargasDeReferencia.push(ruta)
      return {
        status: 200,
        body: publica[1] === 'medium' ? REFERENCIA.medium : REFERENCIA.thumb,
        headers: {
          'content-type': 'image/webp',
          'cache-control': 'public, max-age=31536000',
        },
      }
    }
    // storage-js descarga con object/<bucket>/<ruta> (con la sesión) o, en
    // otras versiones, con object/authenticated/<bucket>/<ruta>.
    const descarga = /^object\/(?:authenticated\/)?plant-photos\/(.+)$/.exec(
      ruta,
    )
    // Colecciones públicas (#371): con o sin sesión, las fotos de las
    // plantas activas de una colección pública.
    if (metodo === 'GET' && descarga) {
      const archivo = decodeURIComponent(descarga[1])
      const guardado = this.archivos.get(archivo)
      if (guardado && this.esFotoPublica(archivo)) {
        return {
          status: 200,
          body: guardado.bytes,
          headers: { 'content-type': guardado.tipo },
        }
      }
    }
    if (yo.usuario === null) {
      // anon sin política que le deje leer: Storage responde como si no
      // existiera.
      if (metodo === 'GET' && descarga) {
        return errorDeStorage(400, 'NoSuchKey')
      }
      return errorDeStorage(401, 'InvalidJWT')
    }
    const propia = (archivo: string) => archivo.startsWith(`${yo.usuario}/`)
    const esAdmin = yo.rol === 'catalog_admin'

    const subida = /^object\/plant-photos\/(.+)$/.exec(ruta)
    if (metodo === 'POST' && subida) {
      const archivo = decodeURIComponent(subida[1])
      if (!propia(archivo)) return errorDeStorage(403, 'AccessDenied')
      if (this.archivos.has(archivo)) return errorDeStorage(409, 'Duplicate')
      this.archivos.set(archivo, this.archivoSubido(request, archivo))
      return json({ Id: archivo, Key: `plant-photos/${archivo}` })
    }

    if (metodo === 'GET' && descarga) {
      const archivo = decodeURIComponent(descarga[1])
      if (!propia(archivo) && !esAdmin) {
        return errorDeStorage(400, 'AccessDenied')
      }
      const guardado = this.archivos.get(archivo)
      if (!guardado) return errorDeStorage(404, 'NoSuchKey')
      return {
        status: 200,
        body: guardado.bytes,
        headers: { 'content-type': guardado.tipo },
      }
    }

    if (metodo === 'POST' && ruta === 'object/list/plant-photos') {
      const { prefix = '' } = (request.postDataJSON() ?? {}) as {
        prefix?: string
      }
      const carpeta = prefix.endsWith('/') ? prefix : `${prefix}/`
      if (!propia(carpeta)) return json([])
      // Como Storage: el primer nivel; una subcarpeta sale una vez, sin id.
      const entradas = new Map<string, string | null>()
      for (const archivo of this.archivos.keys()) {
        if (!archivo.startsWith(carpeta)) continue
        const [nombre, ...resto] = archivo.slice(carpeta.length).split('/')
        entradas.set(nombre, resto.length > 0 ? null : archivo)
      }
      return json(
        [...entradas]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, id]) => ({ name, id })),
      )
    }

    if (metodo === 'DELETE' && ruta === 'object/plant-photos') {
      const { prefixes = [] } = (request.postDataJSON() ?? {}) as {
        prefixes?: string[]
      }
      const borrados = prefixes.filter(
        (archivo) => propia(archivo) && this.archivos.delete(archivo),
      )
      return json(borrados.map((name) => ({ name })))
    }
    throw new Error('ruta de Storage sin simular')
  }

  /**
   * El archivo de una subida (multipart/form-data de storage-js). Si el
   * navegador no deja leer el cuerpo, se guarda una imagen de muestra del
   * mismo tipo para que la app pueda descargarla después.
   */
  private archivoSubido(request: Request, archivo: string): Archivo {
    const tipoPorExtension = archivo.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg'
    const cuerpo = request.postDataBuffer()
    const parte = cuerpo
      ? partesMultipart(cuerpo, request.headers()['content-type'] ?? '').find(
          (p) => /content-type:/i.test(p.cabeceras),
        )
      : undefined
    if (parte && parte.contenido.length > 0) {
      const tipo =
        /content-type:\s*([^\r\n;]+)/i.exec(parte.cabeceras)?.[1] ??
        tipoPorExtension
      return { tipo, bytes: Buffer.from(parte.contenido) }
    }
    this.subidasSinCuerpo += 1
    return {
      tipo: tipoPorExtension,
      bytes: readFileSync(
        path.join(
          FIXTURES,
          tipoPorExtension === 'image/webp'
            ? 'sin-metadatos.webp'
            : 'sin-metadatos.jpg',
        ),
      ),
    }
  }
}
