import {
  DELETION_STEPS,
  stepsBefore,
  type DeletionFailureReason,
  type DeletionStep,
} from './deletion.ts'

// Textos de la pantalla de cuenta y de la eliminación (#110).

/** Palabra que hay que escribir para habilitar la eliminación. */
export const CONFIRMATION_WORD = 'ELIMINAR'

/** ¿Lo escrito es la palabra de confirmación? Sin distinguir mayúsculas. */
export function isConfirmationWord(value: string): boolean {
  return value.trim().toLocaleUpperCase('es') === CONFIRMATION_WORD
}

export const ACCOUNT_TEXT = {
  title: 'Tu cuenta',
  back: 'Volver a Mi colección',
  profileHeading: 'Perfil',
  editProfile: 'Editar perfil',
  profileLoading: 'Cargando tu perfil…',
  profileOffline:
    'Sin conexión: para editar tu perfil hace falta conexión. Vuelve cuando la tengas.',
  profileUnavailable: {
    offline:
      'Sin conexión: tus datos de perfil se verán, y podrás editarlos, cuando vuelva la conexión.',
    unverified:
      'No se pudo confirmar tu sesión: el servicio de acceso no responde. Tus datos de perfil se verán, y podrás editarlos, cuando se confirme.',
  },
  dataHeading: 'Datos y privacidad',
  exportTitle: 'Exportar tu colección a CSV',
  exportDescription: 'El archivo CSV no incluye las fotos.',
  exportLoading: 'Cargando tu colección para exportarla…',
  exportRetry: 'Volver a cargar la colección',
  privacyTitle: 'Aviso de privacidad',
  privacyDescription: 'Consulta qué datos guardamos y quién puede verlos.',
  deleteHeading: 'Eliminar cuenta',
  deleteSummary:
    'Se eliminarán tu cuenta, tus plantas y sus fotos. Esta acción es irreversible.',
  deleteButton: 'Eliminar mi cuenta',
  signOut: 'Cerrar sesión',
  loadingAccount: 'Cargando tu cuenta…',
  offline:
    'Sin conexión: para eliminar la cuenta hace falta conexión. Vuelve cuando la tengas.',
  unverified:
    'No se pudo confirmar tu sesión: el servicio de acceso no responde. Para eliminar la cuenta hace falta conexión y la sesión confirmada. Vuelve cuando la tengas.',
  notAllowed:
    'Todavía no se puede eliminar la cuenta desde orqui.app. No se ha borrado nada. Para eliminarla, escribe al contacto de la página de privacidad.',
  pendingHeading: 'La eliminación de tu cuenta quedó a medias',
  pendingText:
    'Empezaste a eliminar tu cuenta y no terminó. Puede que parte de tus datos ya se haya borrado. Continúa para terminar, o sigue usando orqui.app con lo que quede.',
  pendingContinue: 'Continuar la eliminación',
  pendingKeep: 'Seguir usando orqui.app',
} as const

/** Textos del bloque «Colección pública» de la cuenta (#372). */
export const PUBLIC_TEXT = {
  heading: 'Colección pública',
  switchLabel: 'Mostrar mi colección a cualquiera',
  privateText: 'Tu colección es privada: solo la ves tú.',
  publicText: (since: string) =>
    `Tu colección es pública desde el ${since}. Cualquiera puede verla, sin cuenta, en esta dirección:`,
  disclosureTitle: 'Qué podrá ver cualquiera, sin cuenta',
  disclosure:
    'Tu nombre público y todas tus plantas activas con todos sus datos: identificador, nombre, especie, género, tipo, color de la flor, apodo, fecha de adquisición, todas sus fotos (con su fecha, su nota y si estaba en flor), notas, ubicación, origen y bitácora, con sus fotos. Nadie podrá cambiar nada.',
  notShown:
    'No se muestran tu correo, tu cuenta de acceso ni las plantas perdidas o regaladas.',
  name: 'Nombre público',
  nameHint: 'Así te verán los demás. De 2 a 40 caracteres.',
  nameInvalid:
    'Escribe un nombre de 2 a 40 caracteres, con alguna letra o número.',
  slug: 'Dirección de tu colección',
  slugHint: (slug: string) => `Tu enlace: orqui.app/coleccionistas/${slug}`,
  slugRules:
    'Solo letras minúsculas sin tildes, números y guiones, de 3 a 30 caracteres.',
  slugChecking: 'Comprobando si la dirección está libre…',
  slugAvailable: 'La dirección está libre.',
  slugOwn: 'Es tu dirección.',
  slugTaken: 'Esa dirección ya la usa otra persona. Prueba con otra.',
  slugReserved: 'Esa dirección está reservada. Prueba con otra.',
  slugInvalid:
    'Esa dirección no vale: solo letras minúsculas sin tildes, números y guiones, de 3 a 30 caracteres.',
  slugChangeWarning:
    'Si cambias la dirección, el enlace anterior dejará de funcionar.',
  publish: 'Hacer pública mi colección',
  publishing: 'Publicando…',
  cancel: 'Cancelar',
  editDetails: 'Cambiar nombre o dirección',
  saveChanges: 'Guardar cambios',
  saving: 'Guardando…',
  published: 'Tu colección ya es pública.',
  saved: 'Cambios guardados.',
  view: 'Ver mi colección pública',
  copy: 'Copiar enlace',
  copied: 'Enlace copiado.',
  copyFailed: 'No se pudo copiar. Puedes copiar la dirección de arriba.',
  unpublishTitle: '¿Dejar de mostrar tu colección?',
  unpublishDescription:
    'Tu colección volverá a ser privada. Los enlaces a ella y a sus plantas dejarán de funcionar y sus fotos ya no se podrán ver. Se guardan tu nombre público y tu dirección para cuando quieras volver a mostrarla.',
  unpublishConfirm: 'Dejar de mostrarla',
  unpublishBusy: 'Retirando…',
  unpublished: 'Tu colección vuelve a ser privada.',
  loading: 'Cargando tu colección pública…',
  loadFailed: 'No se pudo cargar si tu colección es pública.',
  retry: 'Volver a intentarlo',
  // Moderación (#379).
  retiredTitle: 'El equipo de orqui.app retiró tu colección pública',
  retiredText:
    'No se ve en público y no puedes volver a mostrarla mientras siga retirada. Tus plantas siguen igual en Mi colección.',
  renameTitle: (what: string) =>
    `El equipo de orqui.app te pide cambiar ${what}`,
  renameText:
    'Tu colección quedó privada. Cambia lo que se pide y vuelve a hacerla pública.',
  renameWhat: {
    name: 'el nombre público',
    slug: 'la dirección',
    both: 'el nombre público y la dirección',
  },
  reason: (reason: string) => `Motivo: ${reason}`,
  doubts: 'Si crees que es un error, escríbenos: el contacto está en',
  nameNotAllowed:
    'Ese nombre tiene una palabra que no se permite en orqui.app. Prueba con otro.',
  slugNotAllowed:
    'Esa dirección tiene una palabra que no se permite en orqui.app. Prueba con otra.',
  readOnly: {
    offline:
      'Sin conexión: para ver o cambiar tu colección pública hace falta conexión.',
    unverified:
      'No se pudo confirmar tu sesión: para ver o cambiar tu colección pública hace falta conexión y la sesión confirmada.',
  },
  failure: {
    retired:
      'El equipo de orqui.app acaba de retirar tu colección: no se puede hacer pública.',
    offline: 'Sin conexión: no se guardó nada. Lo que escribiste sigue aquí.',
    'session-ended':
      'Tu sesión terminó: no se guardó nada. Vuelve a iniciar sesión.',
    failed:
      'Hubo un fallo al guardar: no se guardó nada. Lo que escribiste sigue aquí; vuelve a intentarlo.',
  },
} as const

export const DIALOG_TEXT = {
  title: '¿Eliminar tu cuenta?',
  intro: 'Se borrará todo lo tuyo en orqui.app:',
  items: [
    'Tu colección pública, si la tienes: deja de verse en cuanto empieza la eliminación, y su nombre y su dirección se borran con tu perfil.',
    'Tus plantas, con todos sus detalles (identificador, nombre, género, tipo, fecha de adquisición, origen, ubicación, apodo, color de la flor, estado y notas).',
    'Las fotos de tus plantas y sus miniaturas, con su orden, la fecha de la foto, su nota y si la planta estaba en floración.',
    'La bitácora de tus plantas: todos sus registros, con su tipo de actividad, su título, su descripción, su foto y si observaste floración.',
    'Tu perfil y tus eventos de uso (cuándo registraste una planta y cuándo buscaste si ya la tenías).',
    'Tu cuenta de acceso: no podrás volver a entrar con ella.',
    'Lo que orqui.app guarda en este dispositivo: la copia de tu inventario para usarlo sin conexión, las miniaturas, los eventos de uso pendientes de enviar, el borrador del registro y tus preferencias del inventario.',
  ],
  irreversible: 'No se puede deshacer. Nadie podrá recuperar tus datos.',
  confirmLabel: `Para confirmar, escribe ${CONFIRMATION_WORD}`,
  confirmHint: 'Así no se elimina por accidente.',
  confirm: 'Eliminar mi cuenta para siempre',
  cancel: 'Cancelar',
  retry: 'Volver a intentarlo',
  close: 'Cerrar',
  progressHeading: 'Progreso',
  leaveWarning:
    'Se está eliminando tu cuenta. Si sales ahora quedará a medias.',
} as const

export const STEP_LABEL: Record<DeletionStep, string> = {
  publication: 'Retirar tu colección pública',
  photos: 'Borrar tus fotos',
  plants: 'Borrar tus plantas',
  profile: 'Borrar tu perfil',
  account: 'Eliminar tu cuenta de acceso',
}

const STEP_RUNNING: Record<DeletionStep, string> = {
  publication: 'retirando tu colección pública…',
  photos: 'borrando tus fotos…',
  plants: 'borrando tus plantas…',
  profile: 'borrando tu perfil…',
  account: 'eliminando tu cuenta de acceso…',
}

export type StepState = 'pending' | 'running' | 'done' | 'failed'

export const STEP_STATE_TEXT: Record<StepState, string> = {
  pending: 'pendiente',
  running: 'en curso',
  done: 'hecho',
  failed: 'no se pudo',
}

/** "Paso 3 de 5: borrando tus plantas…" */
export function runningText(step: DeletionStep): string {
  const index = DELETION_STEPS.indexOf(step) + 1
  return `Paso ${index} de ${DELETION_STEPS.length}: ${STEP_RUNNING[step]}`
}

const STEP_FAILED: Record<DeletionStep, string> = {
  publication: 'No se pudo retirar tu colección pública.',
  photos: 'No se pudieron borrar tus fotos.',
  plants: 'No se pudieron borrar tus plantas.',
  profile: 'No se pudo borrar tu perfil.',
  account: 'No se pudo eliminar tu cuenta de acceso.',
}

const REASON_TEXT: Record<DeletionFailureReason, string> = {
  offline: 'No hay conexión.',
  'session-ended':
    'Tu sesión terminó. Vuelve a iniciar sesión y entra en «Tu cuenta» para terminar.',
  'not-allowed': 'Todavía no se puede eliminar la cuenta desde orqui.app.',
  'reverification-cancelled':
    'Para eliminar la cuenta hay que confirmar que eres tú, y esa confirmación se cerró sin terminar.',
  failed: 'Hubo un fallo al comunicarse con el servidor.',
}

const DONE_TEXT: Record<number, string> = {
  0: 'No se borró nada: tus fotos, tus plantas, tu perfil y tu cuenta siguen igual.',
  1: 'Nada de tu colección se ve ya en público. Tus fotos, tus plantas, tu perfil y tu cuenta siguen.',
  2: 'Nada de tu colección se ve ya en público y tus fotos ya se borraron; tus plantas, tu perfil y tu cuenta siguen.',
  3: 'Nada de tu colección se ve ya en público y tus fotos y tus plantas ya se borraron; tu perfil y tu cuenta siguen.',
  4: 'Tus fotos, tus plantas y tu perfil ya se borraron; solo queda tu cuenta de acceso, vacía.',
}

/** Contacto para pedir la eliminación de la cuenta a mano. */
export const CONTACT_TEXT =
  'Para eliminarla, escribe al contacto de la página de privacidad.'

/** Explicación de un fallo: qué falló, por qué, qué quedó y qué hacer. */
export function failureText(
  step: DeletionStep,
  reason: DeletionFailureReason,
): string {
  const done = DONE_TEXT[stepsBefore(step).length]
  const next =
    reason === 'session-ended'
      ? ''
      : reason === 'not-allowed'
        ? CONTACT_TEXT
        : 'Vuelve a intentarlo: se continuará donde se quedó.'
  return [STEP_FAILED[step], REASON_TEXT[reason], done, next]
    .filter(Boolean)
    .join(' ')
}

export const DELETED_NOTICE =
  'Tu cuenta se eliminó. Se borraron tus plantas, sus fotos, tu perfil y tus eventos de uso, y se cerró la sesión.'
